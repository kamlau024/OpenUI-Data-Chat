import { beforeEach, describe, expect, it, vi } from "vitest";

const checkRateLimit = vi.fn();
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: (ip: string, limiters: unknown) => checkRateLimit(ip, limiters),
  getLimiters: (kind: string) => ({ kind }),
}));
const generateText = vi.fn();
vi.mock("ai", async (orig) => ({ ...(await orig<typeof import("ai")>()), generateText: (o: unknown) => generateText(o) }));

const post = (body: unknown) =>
  new Request("http://localhost/api/suggest", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "9.9.9.9" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

describe("POST /api/suggest", () => {
  beforeEach(() => {
    checkRateLimit.mockReset().mockResolvedValue({ ok: true });
    generateText.mockReset().mockResolvedValue({ output: { questions: ["Profit by category?", "Top 5 states by profit", "Profit by region in 2017"] } });
  });

  it("returns three cleaned suggestions", async () => {
    const { POST } = await import("@/app/api/suggest/route");
    const res = await POST(post({ question: "Profit by region?", queries: ["Total profit by region"] }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestions: ["Profit by category?", "Top 5 states by profit", "Profit by region in 2017"] });
  });

  it("uses the suggestion limiter, not the chat one", async () => {
    const { POST } = await import("@/app/api/suggest/route");
    await POST(post({ question: "q" }));
    expect(checkRateLimit).toHaveBeenCalledWith("9.9.9.9", { kind: "suggest" });
  });

  it("rejects a bad body without calling the model", async () => {
    const { POST } = await import("@/app/api/suggest/route");
    expect((await POST(post("not json"))).status).toBe(400);
    expect((await POST(post({ question: "" }))).status).toBe(400);
    expect((await POST(post({ question: "q", pad: "x".repeat(10_000) }))).status).toBe(413);
    expect(generateText).not.toHaveBeenCalled();
  });

  it("returns 429 when rate limited, without calling the model", async () => {
    checkRateLimit.mockResolvedValue({ ok: false, retryAfterSec: 60, scope: "ip" });
    const { POST } = await import("@/app/api/suggest/route");
    expect((await POST(post({ question: "q" }))).status).toBe(429);
    expect(generateText).not.toHaveBeenCalled();
  });

  it("returns no suggestions (not an error) when the model call fails", async () => {
    generateText.mockRejectedValue(new Error("boom: secret detail"));
    const { POST } = await import("@/app/api/suggest/route");
    const res = await POST(post({ question: "q" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestions: [] });
  });
});
