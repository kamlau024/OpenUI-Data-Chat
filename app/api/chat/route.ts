import { createOpenAI } from "@ai-sdk/openai";
import { convertToModelMessages, stepCountIs, streamText, type UIMessage } from "ai";
import { buildSystemPrompt } from "@/lib/ai/prompt";
import { trimHistory } from "@/lib/ai/history";
import { runQueryTool } from "@/lib/ai/run-query-tool";
import { config } from "@/lib/config";
import { getDataSource } from "@/lib/data";
import { checkRateLimit } from "@/lib/rate-limit";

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

function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

export async function POST(req: Request) {
  let messages: UIMessage[];
  try {
    const body = (await req.json()) as { messages?: unknown };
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

  const result = streamText({
    model: openai(config.openaiModel()),
    system: await getSystemPrompt(),
    messages: await convertToModelMessages(trimHistory(messages)),
    tools: { run_query: runQueryTool },
    stopWhen: stepCountIs(config.MAX_TOOL_STEPS),
    maxOutputTokens: config.MAX_OUTPUT_TOKENS,
  });

  return result.toUIMessageStreamResponse({
    onError: (error) => {
      console.error("[chat] stream error", error);
      return "Something went wrong answering that. Please try again.";
    },
  });
}
