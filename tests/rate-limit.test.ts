import { afterEach, describe, expect, it, vi } from "vitest";
import { checkRateLimit, type Limiters } from "@/lib/rate-limit";

/** In-memory stand-in with Upstash's `limit()` shape. */
function counter(max: number, resetInMs: number) {
  const counts = new Map<string, number>();
  return {
    async limit(key: string) {
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      return { success: n <= max, reset: Date.now() + resetInMs };
    },
  };
}

describe("checkRateLimit", () => {
  afterEach(() => vi.restoreAllMocks());

  it("allows 20 questions per IP, then blocks with a retry time", async () => {
    const limiters: Limiters = { ip: counter(20, 600_000), global: counter(500, 3_600_000) };
    for (let i = 0; i < 20; i++) expect(await checkRateLimit("1.2.3.4", limiters)).toEqual({ ok: true });
    const r = await checkRateLimit("1.2.3.4", limiters);
    expect(r).toMatchObject({ ok: false, scope: "ip" });
    if (!r.ok) expect(r.retryAfterSec).toBeGreaterThan(590);
    expect(await checkRateLimit("5.6.7.8", limiters)).toEqual({ ok: true });
  });

  it("blocks everyone once the global daily cap is reached", async () => {
    const limiters: Limiters = { ip: counter(20, 1000), global: counter(2, 5000) };
    await checkRateLimit("a", limiters);
    await checkRateLimit("b", limiters);
    expect(await checkRateLimit("c", limiters)).toMatchObject({ ok: false, scope: "global" });
  });

  it("does not limit when Upstash is not configured", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await checkRateLimit("1.2.3.4", null)).toEqual({ ok: true });
  });
});
