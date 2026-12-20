import { InMemorySpanExporter } from "@opentelemetry/sdk-trace-base";
import { simulateReadableStream, stepCountIs, streamText, tool } from "ai";
import { MockLanguageModelV3 } from "ai/test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const exporter = new InMemorySpanExporter();
const createScore = vi.fn();
const flushScores = vi.fn(async () => {});

// Everything is real except the two places that would talk to Langfuse.
vi.mock("@langfuse/otel", async (orig) => {
  const real = await orig<typeof import("@langfuse/otel")>();
  return {
    ...real,
    LangfuseSpanProcessor: class extends real.LangfuseSpanProcessor {
      constructor(params: ConstructorParameters<typeof real.LangfuseSpanProcessor>[0]) {
        super({ ...params, exporter });
      }
    },
  };
});
vi.mock("@langfuse/client", () => ({
  LangfuseClient: class {
    score = { create: createScore, flush: flushScores };
  },
}));

const turnOn = () => {
  vi.stubEnv("LANGFUSE_PUBLIC_KEY", "pk-lf-test");
  vi.stubEnv("LANGFUSE_SECRET_KEY", "sk-lf-test");
  vi.stubEnv("LANGFUSE_BASE_URL", "http://localhost:9");
};
const load = async () => ({ ...(await import("@/lib/observability/trace-answer")), ...(await import("@/lib/observability/langfuse")) });

const GOOD = 'root = Col([a])\na = Text("SECRET-ANSWER")';
const finished = { answer: GOOD, outputs: [], outcome: "completed" as const };

beforeEach(() => {
  vi.resetModules();
  exporter.reset();
  createScore.mockReset();
  flushScores.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("startAnswerTrace", () => {
  it("does nothing without all three Langfuse variables", async () => {
    turnOn();
    vi.stubEnv("LANGFUSE_BASE_URL", "");
    const { startAnswerTrace, isRecordingOn, flushLangfuse } = await load();
    expect(isRecordingOn()).toBe(false);
    expect(startAnswerTrace(["q"])).toBeNull();
    await flushLangfuse();
    expect(exporter.getFinishedSpans()).toEqual([]);
  });

  it("records one chat-answer entry with the masked record and scores it once", async () => {
    turnOn();
    const { startAnswerTrace, flushLangfuse } = await load();
    const trace = startAnswerTrace(["mail ana@example.com"])!;
    trace.finish(finished);
    trace.finish({ ...finished, outcome: "failed" });
    await flushLangfuse();

    const spans = exporter.getFinishedSpans();
    expect(spans.map((s) => s.name)).toEqual(["chat-answer"]);
    expect(trace.traceId).toMatch(/^[0-9a-f]{32}$/);
    expect(spans[0].spanContext().traceId).toBe(trace.traceId);
    expect(spans[0].parentSpanContext).toBeUndefined();
    const a = spans[0].attributes;
    expect(JSON.parse(String(a["langfuse.observation.input"]))).toEqual({ question: "mail [email]", earlierQuestions: [] });
    expect(a["langfuse.observation.output"]).toContain("SECRET-ANSWER");
    // The SDK sends each metadata value as JSON.
    expect(JSON.parse(String(a["langfuse.observation.metadata.outcome"]))).toBe("completed");
    expect(a["langfuse.environment"]).toBe("development");
    expect(createScore.mock.calls.map(([s]) => [s.name, s.value, s.traceId, s.dataType, s.environment])).toEqual([
      ["answered", 1, trace.traceId, "BOOLEAN", "development"],
      ["renders", 1, trace.traceId, "BOOLEAN", "development"],
    ]);
    expect(flushScores).toHaveBeenCalled();
  });

  it("records why an answer was redone", async () => {
    turnOn();
    const { startAnswerTrace, flushLangfuse } = await load();
    startAnswerTrace(["q"])!.finish({ ...finished, redo: ["trendRows: every value is 0"] });
    await flushLangfuse();
    const a = exporter.getFinishedSpans()[0].attributes;
    expect(JSON.parse(String(a["langfuse.observation.metadata.redo"]))).toEqual(["trendRows: every value is 0"]);
  });

  it("uses Vercel's environment name", async () => {
    turnOn();
    vi.stubEnv("VERCEL_ENV", "production");
    const { startAnswerTrace, flushLangfuse } = await load();
    startAnswerTrace(["q"])!.finish(finished);
    await flushLangfuse();
    expect(exporter.getFinishedSpans()[0].attributes["langfuse.environment"]).toBe("production");
  });

  it("gives a stopped answer no scores", async () => {
    turnOn();
    const { startAnswerTrace, flushLangfuse } = await load();
    startAnswerTrace(["q"])!.finish({ ...finished, outcome: "stopped" });
    await flushLangfuse();
    expect(exporter.getFinishedSpans()).toHaveLength(1);
    expect(createScore).not.toHaveBeenCalled();
  });

  it("puts the model's calls under the answer, without any conversation text", async () => {
    turnOn();
    const { startAnswerTrace, flushLangfuse } = await load();
    const trace = startAnswerTrace(["SECRET-QUESTION"])!;
    const usage = { inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 5, text: 5, reasoning: 0 } };
    const turns: object[][] = [
      [
        { type: "tool-call", toolCallId: "t1", toolName: "run_query", input: '{"sql":"SECRET-SQL"}' },
        { type: "finish", finishReason: { unified: "tool-calls", raw: "tool_calls" }, usage },
      ],
      [
        { type: "text-start", id: "1" },
        { type: "text-delta", id: "1", delta: "SECRET-ANSWER" },
        { type: "text-end", id: "1" },
        { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
      ],
    ];
    const model = new MockLanguageModelV3({
      doStream: (async () => ({ stream: simulateReadableStream({ chunks: turns.shift()! }) })) as never,
    });
    const result = trace.run(() =>
      streamText({
        model,
        system: "SECRET-PROMPT",
        prompt: "SECRET-QUESTION",
        tools: { run_query: tool({ inputSchema: z.object({ sql: z.string() }), execute: async () => ({ rows: ["SECRET-ROW"] }) }) },
        stopWhen: stepCountIs(3),
        experimental_telemetry: trace.telemetry,
      }),
    );
    await result.consumeStream();
    trace.finish(finished);
    await flushLangfuse();

    const spans = exporter.getFinishedSpans();
    const calls = spans.filter((s) => s.name !== "chat-answer");
    expect(calls.map((s) => s.name)).toEqual(expect.arrayContaining(["ai.streamText.doStream", "ai.toolCall"]));
    expect(new Set(spans.map((s) => s.spanContext().traceId))).toEqual(new Set([trace.traceId]));
    for (const s of calls) {
      expect(s.parentSpanContext).toBeDefined();
      expect(JSON.stringify([s.attributes, s.events])).not.toMatch(/SECRET/);
    }
  });

  it("keeps the model provider's error text out of the record", async () => {
    turnOn();
    const { startAnswerTrace, flushLangfuse } = await load();
    const trace = startAnswerTrace(["q"])!;
    const model = new MockLanguageModelV3({
      doStream: async () => {
        throw new Error("Invalid prompt: SECRET-QUESTION");
      },
    });
    const result = trace.run(() => streamText({ model, prompt: "q", maxRetries: 0, onError: () => {}, experimental_telemetry: trace.telemetry }));
    await result.consumeStream({ onError: () => {} });
    trace.finish({ answer: "", outputs: [], outcome: "failed" });
    await flushLangfuse();
    const spans = exporter.getFinishedSpans();
    expect(spans.length).toBeGreaterThan(1);
    expect(JSON.stringify(spans.map((s) => [s.attributes, s.events, s.status]))).not.toMatch(/SECRET/);
    expect(spans.some((s) => s.status.code === 2)).toBe(true); // still marked as an error
  });

  it("returns null instead of throwing when tracing can't start, and never rejects a flush", async () => {
    turnOn();
    vi.doMock("@langfuse/tracing", () => ({
      setLangfuseTracerProvider: () => {
        throw new Error("boom");
      },
    }));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    flushScores.mockRejectedValueOnce(new Error("down"));
    const { startAnswerTrace, flushLangfuse } = await load();
    expect(startAnswerTrace(["q"])).toBeNull();
    await expect(flushLangfuse()).resolves.toBeUndefined();
    vi.doUnmock("@langfuse/tracing");
    quiet.mockRestore();
  });
});
