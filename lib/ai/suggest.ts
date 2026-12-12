import { z } from "zod";
import { config } from "@/lib/config";

/** What the browser sends: the question, and the purpose of each query the answer ran. */
export type SuggestInput = { question: string; queries: string[]; findings: string };

/** Upper bound on the raw request body, checked before parsing. */
export const MAX_SUGGEST_BODY_BYTES = 8 * 1024;
const MAX_QUERIES = 5;
const MAX_PURPOSE_CHARS = 200;
const MAX_FINDINGS_CHARS = 800;

/** The model must return exactly this shape. */
export const suggestionsSchema = z.object({
  questions: z.array(z.string()).describe(`Exactly ${config.SUGGEST_COUNT} follow-up questions`),
});

/** Validates the request body. Returns the input, or a reason string when it's unacceptable. */
export function parseSuggestInput(body: unknown): SuggestInput | string {
  if (typeof body !== "object" || body === null) return "A question is required";
  const { question, queries = [], findings = "" } = body as { question?: unknown; queries?: unknown; findings?: unknown };
  if (typeof question !== "string" || !question.trim()) return "A question is required";
  if (question.length > config.MAX_MESSAGE_CHARS) return "The question is too long";
  if (!Array.isArray(queries) || queries.length > MAX_QUERIES) return "Malformed queries";
  if (!queries.every((q) => typeof q === "string" && q.length <= MAX_PURPOSE_CHARS)) return "Malformed queries";
  if (typeof findings !== "string" || findings.length > MAX_FINDINGS_CHARS) return "Malformed findings";
  return { question: question.trim(), queries: queries as string[], findings };
}

/** The suggestion call's prompt: small on purpose (no OpenUI instructions, no result rows). */
export function buildSuggestPrompt(schemaText: string, input: SuggestInput): { system: string; prompt: string } {
  const system = [
    `You suggest ${config.SUGGEST_COUNT} follow-up questions a visitor could ask next about an e-commerce dataset.`,
    "Each one must be answerable from the tables below alone, build on or branch off the last question, and differ from the others.",
    "Never ask something the answer already shows: go one step further (drill down, compare, change the time period or break it down another way).",
    "Write them as the visitor would type them: plain English, under 60 characters, no numbering.",
    "If the last question was off-topic or unanswerable, suggest good first questions about the data instead.",
    "",
    schemaText,
  ].join("\n");
  const asked = input.queries.length
    ? `\nTo answer it, the analyst ran queries for: ${input.queries.map((q) => `"${q}"`).join(", ")}.`
    : "\nIt was answered without querying the data.";
  const shown = input.findings ? `\nThe answer already shows (first rows of the result):\n${input.findings}` : "";
  return { system, prompt: `The visitor's last question: "${input.question}"${asked}${shown}` };
}

/** Keep only usable suggestions: trimmed, short, distinct, not the question itself; at most SUGGEST_COUNT. */
export function cleanSuggestions(raw: unknown[], question: string): string[] {
  const seen = new Set([question.trim().toLowerCase()]);
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const text = item.trim();
    const key = text.toLowerCase();
    if (!text || text.length > config.SUGGEST_MAX_CHARS || seen.has(key)) continue;
    seen.add(key);
    out.push(text);
    if (out.length === config.SUGGEST_COUNT) break;
  }
  return out;
}
