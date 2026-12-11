/**
 * Builds request bodies exactly as the browser does: OpenUI's stored messages,
 * converted with the same vercelAIMessageFormat.toApi the client uses.
 */
import { vercelAIMessageFormat, type Message } from "@openuidev/react-headless";
import type { UIMessage } from "ai";

export const bigResult = (n: number) =>
  JSON.stringify({
    sql: "SELECT customer_name, sales FROM orders",
    columns: ["customer_name", "sales"],
    rows: Array.from({ length: n }, (_, i) => ({ customer_name: `Customer ${i}`, sales: 1000 + i })),
    rowCount: n,
    truncated: n >= 200,
    durationMs: 3,
  });

/** One finished answer that ran a query, then a follow-up question. */
export function followUp(rowsInFirstAnswer = 4, opts: { finished?: boolean } = {}): UIMessage[] {
  const finished = opts.finished ?? true;
  const call = { id: "c1", type: "function", function: { name: "run_query", arguments: JSON.stringify({ sql: "SELECT 1", purpose: "p" }) } };
  const stored = [
    { id: "u1", role: "user", content: "top customers" },
    { id: "a1", role: "assistant", content: "", toolCalls: [call] },
    ...(finished
      ? [
          { id: "t1", role: "tool", toolCallId: "c1", content: bigResult(rowsInFirstAnswer) },
          { id: "a2", role: "assistant", content: 'root = TextContent("Top customers")' },
        ]
      : []),
    { id: "u2", role: "user", content: "and by region?" },
  ] as unknown as Message[];
  return vercelAIMessageFormat.toApi(stored) as UIMessage[];
}
