import { createOpenAI } from "@ai-sdk/openai";
import { convertToModelMessages, createUIMessageStream, createUIMessageStreamResponse, stepCountIs, streamText, type ModelMessage, type UIMessage, type UIMessageChunk, type UIMessageStreamWriter } from "ai";
import { after } from "next/server";
import { buildSystemPrompt } from "@/lib/ai/prompt";
import { trimHistory } from "@/lib/ai/history";
import { dropForeignToolCalls, MAX_BODY_BYTES, validateHistory, validateShapes } from "@/lib/ai/validate";
import { runQueryTool, type RunQueryOutput } from "@/lib/ai/run-query-tool";
import { checkAnswer } from "@/lib/ai/answer-check";
import { prefixIds, redoNote, shouldRedo } from "@/lib/ai/redo";
import { planStep } from "@/lib/ai/steps";
import { config } from "@/lib/config";
import { getDataSource } from "@/lib/data";
import { flushLangfuse } from "@/lib/observability/langfuse";
import { startAnswerTrace, TRACE_HEADER } from "@/lib/observability/trace-answer";
import { checkRateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/http";

const openai = createOpenAI({ apiKey: process.env.OPENAI_API_KEY });

let systemPrompt: Promise<string> | null = null;
function getSystemPrompt(): Promise<string> {
  const ds = getDataSource();
  systemPrompt ??= ds.getSchema().then((schema) => buildSystemPrompt(schema, ds.dialect));
  return systemPrompt;
}

const bad = (error: string, status = 400) => Response.json({ error }, { status });

function textOf(m: UIMessage): string {
  return m.parts.map((p) => (p.type === "text" ? p.text : "")).join("");
}

type Step = { text: string; content: { type: string; input?: unknown; output?: unknown }[] };

const queryOutputs = (step: Step): RunQueryOutput[] =>
  step.content.flatMap((part) => {
    if (part.type === "tool-result") return [part.output as RunQueryOutput];
    if (part.type !== "tool-error") return [];
    const sql = (part.input as { sql?: unknown } | undefined)?.sql;
    return [{ sql: typeof sql === "string" ? sql : "", error: "The model called the tool with invalid input" }];
  });

/** What the visitor saw: text still being written, else the last step that wrote some, plus every query result. */
const summarize = (steps: Step[], partial = "") => ({
  answer: partial.trim() ? partial : (steps.findLast((s) => s.text.trim())?.text ?? ""),
  outputs: steps.flatMap(queryOutputs),
});

export async function POST(req: Request) {
  let messages: UIMessage[];
  try {
    const raw = await req.text();
    if (raw.length > MAX_BODY_BYTES) return bad("Request too large", 413);
    const body = JSON.parse(raw) as { messages?: unknown };
    if (!Array.isArray(body.messages) || body.messages.length === 0) return bad("No messages");
    messages = body.messages as UIMessage[];
  } catch {
    return bad("Invalid JSON");
  }

  const last = messages.at(-1);
  if (!last || last.role !== "user" || !Array.isArray(last.parts)) return bad("The last message must be a question");
  const question = textOf(last).trim();
  if (!question) return bad("The question is empty");
  if (question.length > config.MAX_MESSAGE_CHARS) {
    return bad(`Please keep questions under ${config.MAX_MESSAGE_CHARS} characters`);
  }

  // The whole history comes from the browser: validate what will reach the model.
  // Shapes are checked on everything sent; the size cap on what the model will actually get.
  const cleaned = dropForeignToolCalls(messages);
  if (cleaned.dropped.length > 0) {
    console.warn(`[chat] dropped ${cleaned.dropped.length} tool call(s) saved under an unexpected name:`, cleaned.dropped);
  }
  messages = cleaned.messages;
  const history = trimHistory(messages);
  const problem = validateShapes(messages) ?? validateHistory(history);
  if (problem) return bad(problem);

  const limit = await checkRateLimit(clientIp(req));
  if (!limit.ok) {
    const minutes = Math.ceil(limit.retryAfterSec / 60);
    const error =
      limit.scope === "ip"
        ? `You've reached the demo limit of ${config.RATE_PER_IP_PER_HOUR} questions an hour. Try again in about ${minutes} min.`
        : `The demo has reached its daily question limit. Try again in about ${Math.ceil(minutes / 60)} h.`;
    return Response.json(
      { error, retryAfterSec: limit.retryAfterSec },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  const system = await getSystemPrompt();
  const modelMessages = await convertToModelMessages(history);

  // Null when Langfuse isn't configured; the answer is the same either way.
  // Every question sent, not just the kept ones: a kept answer can repeat details from a dropped question.
  const trace = startAnswerTrace(messages.filter((m) => m.role === "user").map(textOf));
  let steps: Step[] = [];
  let partial = "";
  // The trace keeps the first finish it gets, so a stop or failure isn't overwritten later.
  const finish = (a: Parameters<NonNullable<typeof trace>["finish"]>[0]) => trace?.finish(a);
  const max = config.MAX_TOOL_STEPS;

  /** One model call. A redo starts at the reply's step `offset`, after the first call's steps. */
  const call = (callMessages: ModelMessage[], offset: number, before: Step[]) => {
    const run = () =>
      streamText({
        model: openai(config.openaiModel()),
        system,
        messages: callMessages,
        tools: { run_query: runQueryTool },
        stopWhen: stepCountIs(max - offset),
        // The last step writes the answer; a step after a failed query must query again (see planStep).
        prepareStep: (o) => planStep({ stepNumber: o.stepNumber + offset, steps: [...before, ...o.steps] }, max),
        maxOutputTokens: config.MAX_OUTPUT_TOKENS,
        abortSignal: req.signal, // Stop in the browser also stops paying for the answer
        experimental_telemetry: trace?.telemetry,
        onStepFinish: (step) => {
          steps = [...steps, step];
          partial = "";
        },
        onChunk: ({ chunk }) => {
          if (chunk.type === "text-delta") partial += chunk.text;
        },
        onAbort: () => finish({ ...summarize(steps, partial), outcome: "stopped" }),
        onError: ({ error }) => {
          console.error("[chat] stream error", error);
          finish({ ...summarize(steps, partial), outcome: "failed" });
        },
      });
    return trace ? trace.run(run) : run();
  };

  // The first answer streams as it's written. If it then fails the check (data never
  // written, or all zeros), the model is sent back once to query and rewrite; the
  // browser shows an answer's latest text, so the redo replaces the first answer.
  const ERROR_TEXT = "Something went wrong answering that. Please try again.";
  // Hides the model provider's error text and tool errors from the visitor (the SDK's redaction follows onError).
  const onError = () => ERROR_TEXT;

  const stream = createUIMessageStream({
    execute: async ({ writer }) => {
      try {
        await answerWithCheck(writer);
      } catch (error) {
        if (req.signal.aborted) return; // The visitor stopped it; onAbort already recorded that.
        throw error;
      }
    },
    onError: () => ERROR_TEXT,
  });

  /** The first answer, then one redo if it fails the check and there are steps left. */
  async function answerWithCheck(writer: UIMessageStreamWriter) {
    const first = call(modelMessages, 0, []);
    await copy(first.toUIMessageStream({ sendFinish: false, onError }), writer);
    const firstSteps = (await first.steps) as Step[];
    const firstReason = await first.finishReason;
    const firstText = firstSteps.findLast((s) => s.text.trim())?.text ?? "";
    const check = checkAnswer(firstText);
    // A broken answer has already shown its error; a cut-off one fails for want of room, not of data.
    const redoable = firstReason !== "error" && firstReason !== "length" && !req.signal.aborted;
    if (check.ok || !redoable || !shouldRedo({ stepsUsed: firstSteps.length, maxSteps: max, check })) {
      writer.write({ type: "finish", finishReason: firstReason });
      finish({ ...summarize(firstSteps), outcome: "completed", cutOff: firstReason === "length" });
      return;
    }

    const { messages: answered } = await first.response;
    const second = call([...modelMessages, ...answered, { role: "user", content: redoNote(check.problems) }], firstSteps.length, firstSteps);
    await copy(prefixIds(second.toUIMessageStream({ sendStart: false, sendFinish: false, onError }), "redo-"), writer);
    const all = [...firstSteps, ...((await second.steps) as Step[])];
    const reason = await second.finishReason;
    const redoText = all.slice(firstSteps.length).findLast((s) => s.text.trim())?.text ?? "";
    if (reason === "length" || (reason !== "error" && !redoText.trim())) {
      // The redo ran out of room or wrote nothing: show the first answer again rather than half of one.
      keepFirst(writer, firstText);
      writer.write({ type: "finish", finishReason: firstReason });
      finish({ ...summarize(all), answer: firstText, outcome: "completed", cutOff: false, redo: check.problems });
      return;
    }
    writer.write({ type: "finish", finishReason: reason });
    finish({ ...summarize(all), outcome: "completed", cutOff: false, redo: check.problems });
  }

  /** Copies a model call's stream into the reply, in order: the next write waits until it has all gone out. */
  async function copy(from: ReadableStream<UIMessageChunk>, writer: UIMessageStreamWriter) {
    for (const reader = from.getReader(); ; ) {
      const { done, value } = await reader.read();
      if (done) return;
      writer.write(value);
    }
  }

  /** Writes the first answer as a new last step, which the browser shows in place of the cut-off redo. */
  function keepFirst(writer: UIMessageStreamWriter, text: string) {
    const id = "kept-first";
    writer.write({ type: "start-step" });
    writer.write({ type: "text-start", id });
    writer.write({ type: "text-delta", id, delta: text });
    writer.write({ type: "text-end", id });
    writer.write({ type: "finish-step" });
  }

  if (trace) {
    after(async () => {
      // Only counts if nothing above ran, such as when the connection dropped.
      finish({ ...summarize(steps, partial), outcome: "stopped" });
      await flushLangfuse();
    });
  }

  return createUIMessageStreamResponse({ stream, headers: trace ? { [TRACE_HEADER]: trace.traceId } : undefined });
}
