import { afterEach, describe, expect, it, vi } from "vitest";

describe("config", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("exposes the spec's limits", async () => {
    const { config } = await import("@/lib/config");
    expect(config.MAX_ROWS).toBe(200);
    expect(config.QUERY_TIMEOUT_MS).toBe(5000);
    expect(config.MAX_TOOL_STEPS).toBe(6);
    expect(config.MAX_MESSAGE_CHARS).toBe(1000);
    expect(config.MAX_HISTORY_MESSAGES).toBe(20);
    expect(config.HISTORY_TOOL_ROWS).toBe(20);
    expect(config.RATE_PER_IP_PER_HOUR).toBe(100);
    // Every answer asks for suggestions once, so this must not run out first.
    expect(config.SUGGEST_PER_IP_PER_HOUR).toBeGreaterThan(config.RATE_PER_IP_PER_HOUR);
    expect(config.RATE_GLOBAL_PER_DAY).toBe(500);
    expect(config.FEEDBACK_PER_IP_PER_HOUR).toBe(120);
    expect(config.FEEDBACK_GLOBAL_PER_DAY).toBe(1500);
  });

  it("falls back to the default model when OPENAI_MODEL is unset", async () => {
    vi.stubEnv("OPENAI_MODEL", "");
    const { config, DEFAULT_OPENAI_MODEL } = await import("@/lib/config");
    expect(config.openaiModel()).toBe(DEFAULT_OPENAI_MODEL);
  });

  it("uses OPENAI_MODEL when set", async () => {
    vi.stubEnv("OPENAI_MODEL", "some-model");
    const { config } = await import("@/lib/config");
    expect(config.openaiModel()).toBe("some-model");
  });
});
