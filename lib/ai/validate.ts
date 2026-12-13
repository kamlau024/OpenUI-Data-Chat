import type { UIMessage } from "ai";
import { config } from "@/lib/config";

/** Upper bound on the (already trimmed) history sent to the model, in characters (~15k tokens). */
export const MAX_HISTORY_CHARS = 60_000;
/** Upper bound on the raw request body, checked before parsing. */
export const MAX_BODY_BYTES = 256 * 1024;

const ASSISTANT_PARTS = new Set(["text", "step-start", "reasoning", "tool-run_query", "dynamic-tool"]);

/**
 * The browser sends the whole conversation each turn, so treat all of it as
 * untrusted: only user/assistant roles, user turns are short text only,
 * assistant turns hold only the part types this app produces, and the total
 * stays bounded. Returns a reason, or null when the history is acceptable.
 */
export function validateHistory(messages: UIMessage[]): string | null {
  const shape = validateShapes(messages);
  if (shape) return shape;
  if (JSON.stringify(messages).length > MAX_HISTORY_CHARS) {
    return "This conversation is too large; start a new chat";
  }
  return null;
}

/** Roles, part types and per-question length only (no total size check). */
export function validateShapes(messages: UIMessage[]): string | null {
  for (const m of messages) {
    if (m.role !== "user" && m.role !== "assistant") return `Unexpected message role "${m.role}"`;
    if (!Array.isArray(m.parts)) return "Malformed message";
    let questionChars = 0;
    for (const p of m.parts) {
      const type = (p as { type?: unknown }).type;
      if (typeof type !== "string") return "Malformed message part";
      if (m.role === "user") {
        if (type !== "text") return `Unexpected part "${type}" in a question`;
        const text = (p as { text?: unknown }).text;
        if (typeof text !== "string") return "Malformed message part";
        questionChars += text.length; // across parts, or many small parts would add up to a huge question
        if (questionChars > config.MAX_MESSAGE_CHARS) return "A question in this chat is too long";
      } else if (!ASSISTANT_PARTS.has(type)) {
        return `Unexpected part "${type}" in an answer`;
      } else if (type === "dynamic-tool" && (p as { toolName?: unknown }).toolName !== "run_query") {
        // The browser sends tool calls as dynamic-tool parts; this app has one tool.
        return `Unexpected part "${type}" in an answer`;
      }
    }
  }
  return null;
}
