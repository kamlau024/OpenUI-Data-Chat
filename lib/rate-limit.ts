import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { config } from "@/lib/config";

type Limiter = { limit(key: string): Promise<{ success: boolean; reset: number }> };
export type Limiters = { ip: Limiter; global: Limiter };
export type RateLimitResult = { ok: true } | { ok: false; retryAfterSec: number; scope: "ip" | "global" };

export type LimiterKind = "chat" | "suggest" | "feedback";

const LIMITS: Record<LimiterKind, { prefix: string; perIpPerHour: number; globalPerDay: number }> = {
  chat: { prefix: "ai-data-chat", perIpPerHour: config.RATE_PER_IP_PER_HOUR, globalPerDay: config.RATE_GLOBAL_PER_DAY },
  suggest: { prefix: "ai-data-chat:suggest", perIpPerHour: config.SUGGEST_PER_IP_PER_HOUR, globalPerDay: config.SUGGEST_GLOBAL_PER_DAY },
  feedback: { prefix: "ai-data-chat:feedback", perIpPerHour: config.FEEDBACK_PER_IP_PER_HOUR, globalPerDay: config.FEEDBACK_GLOBAL_PER_DAY },
};

const cached = new Map<LimiterKind, Limiters | null>();
let warned = false;

/**
 * Upstash-backed limiters (spec §8), or null when Upstash isn't configured
 * (local dev). Questions, follow-up suggestions and ratings are counted separately.
 */
export function getLimiters(kind: LimiterKind = "chat"): Limiters | null {
  if (cached.has(kind)) return cached.get(kind)!;
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    cached.set(kind, null);
    return null;
  }
  const redis = new Redis({ url, token });
  const { prefix, perIpPerHour, globalPerDay } = LIMITS[kind];
  const limiters = {
    ip: new Ratelimit({ redis, prefix: `${prefix}:ip`, limiter: Ratelimit.slidingWindow(perIpPerHour, "1 h") }),
    global: new Ratelimit({ redis, prefix: `${prefix}:global`, limiter: Ratelimit.fixedWindow(globalPerDay, "1 d") }),
  };
  cached.set(kind, limiters);
  return limiters;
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
