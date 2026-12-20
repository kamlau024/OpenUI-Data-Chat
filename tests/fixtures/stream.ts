/** A stand-in for streamText's result: its UI stream, steps, response and finish reason. */
type FakeStep = { text: string; content: unknown[] };

function chunksFor(steps: FakeStep[]): unknown[] {
  return steps.flatMap((s) => [
    { type: "start-step" },
    ...(s.text ? [{ type: "text-start", id: "0" }, { type: "text-delta", id: "0", delta: s.text }, { type: "text-end", id: "0" }] : []),
    { type: "finish-step" },
  ]);
}

export function fakeResult(steps: FakeStep[], finishReason = "stop") {
  return {
    toUIMessageStream: (o?: { sendStart?: boolean; sendFinish?: boolean; onError?: (e: unknown) => string }) =>
      new ReadableStream({
        start(c) {
          if (o?.sendStart !== false) c.enqueue({ type: "start" });
          for (const chunk of chunksFor(steps)) c.enqueue(chunk);
          // Like the SDK: a model error becomes an error chunk, with onError's text or a bare default.
          if (finishReason === "error") c.enqueue({ type: "error", errorText: o?.onError?.(new Error("model 500")) ?? "An error occurred." });
          if (o?.sendFinish !== false) c.enqueue({ type: "finish" });
          c.close();
        },
      }),
    steps: Promise.resolve(steps),
    response: Promise.resolve({ messages: [{ role: "assistant", content: [{ type: "text", text: steps.at(-1)?.text ?? "" }] }] }),
    finishReason: Promise.resolve(finishReason),
  };
}

export const textStep = (text: string): FakeStep => ({ text, content: [{ type: "text", text }] });
export const queryStep = (): FakeStep => ({ text: "", content: [{ type: "tool-result", output: { sql: "SELECT 1", columns: ["n"], rows: [{ n: 1 }], rowCount: 1, truncated: false, durationMs: 1 } }] });

/** An answer that fails the check: its chart data is all zeros. */
export const ZERO_ANSWER = [
  "root = Col([c])",
  'c = Chart("line", trendRows, "month", ["SP"], "currency")',
  'trendRows = [{"month":"2017-01","SP":0},{"month":"2017-02","SP":0}]',
].join("\n");

export const GOOD_ANSWER = [
  "root = Col([c])",
  'c = Chart("line", trendRows, "month", ["SP"], "currency")',
  'trendRows = [{"month":"2017-01","SP":3079},{"month":"2017-02","SP":6519}]',
].join("\n");

/** A call the visitor stopped: its stream and promises never finish. */
export function stoppedResult() {
  const never = new Promise<never>(() => {});
  return { toUIMessageStream: () => new ReadableStream({ start() {} }), steps: never, response: never, finishReason: never };
}
