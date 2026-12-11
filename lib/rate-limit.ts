import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { config } from "@/lib/config";

type Limiter = { limit(key: string): Promise<{ success: boolean; reset: number }> };
export type Limiters = { ip: Limiter; global: Limiter };
export type RateLimitResult = { ok: true } | { ok: false; retryAfterSec: number; scope: "ip" | "global" };

let cached: Limiters | null | undefined;
let warned = false;

/** Upstash-backed limiters (spec §8), or null when Upstash isn't configured (local dev). */
export function getLimiters(): Limiters | null {
  if (cached !== undefined) return cached;
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) return (cached = null);
  const redis = new Redis({ url, token });
  cached = {
    ip: new Ratelimit({
      redis,
      prefix: "ai-data-chat:ip",
      limiter: Ratelimit.slidingWindow(config.RATE_PER_IP_PER_HOUR, "1 h"),
    }),
    global: new Ratelimit({
      redis,
      prefix: "ai-data-chat:global",
      limiter: Ratelimit.fixedWindow(config.RATE_GLOBAL_PER_DAY, "1 d"),
    }),
  };
  return cached;
}

const secondsUntil = (reset: number) => Math.max(1, Math.ceil((reset - Date.now()) / 1000));

/** Per-visitor limit first, then the global daily backstop. */
export async function checkRateLimit(ip: string, limiters: Limiters | null = getLimiters()): Promise<RateLimitResult> {
  if (!limiters) {
    if (!warned) {
      console.warn("[rate-limit] Upstash not configured: rate limiting is OFF");
      warned = true;
    }
    return { ok: true };
  }
  const perIp = await limiters.ip.limit(ip);
  if (!perIp.success) return { ok: false, retryAfterSec: secondsUntil(perIp.reset), scope: "ip" };
  const all = await limiters.global.limit("all");
  if (!all.success) return { ok: false, retryAfterSec: secondsUntil(all.reset), scope: "global" };
  return { ok: true };
}
