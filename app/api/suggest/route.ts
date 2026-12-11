import { openai } from "@ai-sdk/openai";
import { generateText, Output } from "ai";
import { buildSuggestPrompt, cleanSuggestions, MAX_SUGGEST_BODY_BYTES, parseSuggestInput, suggestionsSchema } from "@/lib/ai/suggest";
import { describeSchema } from "@/lib/ai/prompt";
import { config } from "@/lib/config";
import { getDataSource } from "@/lib/data";
import { clientIp } from "@/lib/http";
import { checkRateLimit, getLimiters } from "@/lib/rate-limit";

const bad = (error: string, status = 400) => Response.json({ error }, { status });

let schemaText: Promise<string> | null = null;
function getSchemaText(): Promise<string> {
  schemaText ??= (async () => {
    const ds = getDataSource();
    return describeSchema(await ds.getSchema(), ds.dialect);
  })();
  return schemaText;
}

/** Three follow-up questions for the answer the visitor just got. Fails quietly: no pills rather than an error. */
export async function POST(req: Request) {
  let body: unknown;
  try {
    const raw = await req.text();
    if (raw.length > MAX_SUGGEST_BODY_BYTES) return bad("Request too large", 413);
    body = JSON.parse(raw);
  } catch {
    return bad("Invalid JSON");
  }
  const input = parseSuggestInput(body);
  if (typeof input === "string") return bad(input);

  const limit = await checkRateLimit(clientIp(req), getLimiters("suggest"));
  if (!limit.ok) {
    return Response.json(
      { error: "Too many requests", suggestions: [] },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  try {
    const { system, prompt } = buildSuggestPrompt(await getSchemaText(), input);
    const { output } = await generateText({
      model: openai(config.openaiModel()),
      system,
      prompt,
      output: Output.object({ schema: suggestionsSchema }),
      maxOutputTokens: config.SUGGEST_MAX_OUTPUT_TOKENS,
    });
    return Response.json({ suggestions: cleanSuggestions(output.questions, input.question) });
  } catch (error) {
    console.error("[suggest] failed", error);
    return Response.json({ suggestions: [] });
  }
}
