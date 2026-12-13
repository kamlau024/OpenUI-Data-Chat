import { createOpenAI } from "@ai-sdk/openai";
import { convertToModelMessages, stepCountIs, streamText, type UIMessage } from "ai";
import { after } from "next/server";
import { buildSystemPrompt } from "@/lib/ai/prompt";
import { trimHistory } from "@/lib/ai/history";
import { MAX_BODY_BYTES, validateHistory, validateShapes } from "@/lib/ai/validate";
import { runQueryTool, type RunQueryOutput } from "@/lib/ai/run-query-tool";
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

type Step = { text: string; toolResults: { output: unknown }[] };

/** What the visitor saw: the last step that wrote text, and every query result. */
const summarize = (steps: Step[]) => ({
  answer: steps.findLast((s) => s.text.trim())?.text ?? "",
  outputs: steps.flatMap((s) => s.toolResults.map((r) => r.output as RunQueryOutput)),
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
  const trace = startAnswerTrace(messages.filter((m) => m.role === "user").map(textOf));
  let steps: Step[] = [];

  const answer = () =>
    streamText({
      model: openai(config.openaiModel()),
      system,
      messages: modelMessages,
      tools: { run_query: runQueryTool },
      stopWhen: stepCountIs(config.MAX_TOOL_STEPS),
      maxOutputTokens: config.MAX_OUTPUT_TOKENS,
      abortSignal: req.signal, // Stop in the browser also stops paying for the answer
      experimental_telemetry: trace?.telemetry,
      onStepFinish: (step) => {
        steps = [...steps, step];
      },
      onFinish: (event) => trace?.finish({ ...summarize(event.steps), outcome: "completed" }),
      onAbort: (event) => trace?.finish({ ...summarize(event.steps), outcome: "stopped" }),
      onError: ({ error }) => {
        console.error("[chat] stream error", error);
        trace?.finish({ ...summarize(steps), outcome: "failed" });
      },
    });
  const result = trace ? trace.run(answer) : answer();

  if (trace) {
    after(async () => {
      // Only counts if nothing above ran, such as when the connection dropped.
      trace.finish({ ...summarize(steps), outcome: "stopped" });
      await flushLangfuse();
    });
  }

  return result.toUIMessageStreamResponse({
    headers: trace ? { [TRACE_HEADER]: trace.traceId } : undefined,
    onError: () => "Something went wrong answering that. Please try again.",
  });
}
