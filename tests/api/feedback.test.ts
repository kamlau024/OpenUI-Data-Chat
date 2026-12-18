import { beforeEach, describe, expect, it, vi } from "vitest";

const checkRateLimit = vi.fn();
const getLimiters = vi.fn((kind: string) => kind);
vi.mock("@/lib/rate-limit", () => ({ checkRateLimit: (...a: unknown[]) => checkRateLimit(...a), getLimiters: (k: string) => getLimiters(k) }));
const create = vi.fn();
const remove = vi.fn<(id: string) => Promise<void>>(async () => {});
const getLangfuse = vi.fn();
const flushLangfuse = vi.fn(async () => {});
vi.mock("@/lib/observability/langfuse", () => ({
  getLangfuse: () => getLangfuse(),
  flushLangfuse: () => flushLangfuse(),
  recordingEnvironment: () => "production",
}));
const later: (() => Promise<void>)[] = [];
vi.mock("next/server", () => ({ after: (fn: () => Promise<void>) => void later.push(fn) }));

import { POST } from "@/app/api/feedback/route";

const traceId = "0123456789abcdef0123456789abcdef";
const send = async (body: unknown) => {
  const res = await POST(
    new Request("http://localhost/api/feedback", {
      method: "POST",
      headers: { "x-forwarded-for": "9.9.9.9" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  for (const fn of later.splice(0)) await fn();
  return res;
};

describe("POST /api/feedback", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkRateLimit.mockResolvedValue({ ok: true });
    getLangfuse.mockReturnValue({ score: { create }, api: { scores: { delete: remove } } });
  });

  it.each([["up", 1], ["down", 0]])("saves %s as one score per answer", async (value, stored) => {
    expect((await send({ traceId, value })).status).toBe(204);
    expect(create).toHaveBeenCalledWith({
      id: `${traceId}-visitor-rating`, traceId, name: "visitor_rating", value: stored, dataType: "BOOLEAN", environment: "production",
    });
    expect(flushLangfuse).toHaveBeenCalled();
  });

  it("saves the chart style with the score", async () => {
    expect((await send({ traceId, value: "up", chartStyle: "recharts" })).status).toBe(204);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ name: "visitor_rating", value: 1, metadata: { chartStyle: "recharts" } }));
  });

  it("accepts a rating without a chart style", async () => {
    expect((await send({ traceId, value: "down" })).status).toBe(204);
    expect(create.mock.calls[0][0]).not.toHaveProperty("metadata");
  });

  it("rejects an unknown chart style", async () => {
    expect((await send({ traceId, value: "up", chartStyle: "plotly" })).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("removes the score when the rating is taken back", async () => {
    expect((await send({ traceId, value: null })).status).toBe(204);
    expect(remove).toHaveBeenCalledWith(`${traceId}-visitor-rating`);
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    { traceId: "nope", value: "up" },
    { traceId: traceId.toUpperCase(), value: "up" },
    { traceId, value: "great" },
    { traceId },
    null,
    "{not json",
    { traceId, value: "up", pad: "x".repeat(2000) },
  ])("rejects a bad request: %j", async (body) => {
    expect((await send(body)).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("has its own limit per visitor", async () => {
    checkRateLimit.mockResolvedValue({ ok: false, retryAfterSec: 60, scope: "ip" });
    const res = await send({ traceId, value: "up" });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("60");
    expect(checkRateLimit).toHaveBeenCalledWith("9.9.9.9", "feedback");
    expect(create).not.toHaveBeenCalled();
  });

  it("accepts and drops ratings when recording is off", async () => {
    getLangfuse.mockReturnValue(null);
    expect((await send({ traceId, value: "up" })).status).toBe(204);
    expect(create).not.toHaveBeenCalled();
  });

  it("hides a Langfuse problem from the visitor", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    remove.mockRejectedValueOnce(Object.assign(new Error("down"), { headers: { authorization: "Basic SECRET" } }));
    expect((await send({ traceId, value: null })).status).toBe(204);
    expect(log).toHaveBeenCalled();
    expect(JSON.stringify(log.mock.calls)).not.toContain("SECRET");
    log.mockRestore();
  });
});
