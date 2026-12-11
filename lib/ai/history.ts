import type { UIMessage } from "ai";
import { config } from "@/lib/config";

type ToolPart = { type: string; output?: unknown };
type RowsOutput = { rows: unknown[]; rowCount: number };

const isRowsOutput = (o: unknown): o is RowsOutput =>
  typeof o === "object" && o !== null && Array.isArray((o as RowsOutput).rows);

/**
 * Bound what earlier turns cost (spec §5.3): keep the last N messages,
 * start on a user message, and cut earlier query results down to a few rows
 * (rowCount still says how many there were). Returns new objects.
 */
export function trimHistory(messages: UIMessage[]): UIMessage[] {
  let recent = messages.slice(-config.MAX_HISTORY_MESSAGES);
  const firstUser = recent.findIndex((m) => m.role === "user");
  if (firstUser > 0) recent = recent.slice(firstUser);

  return recent.map((m) => {
    if (m.role !== "assistant") return m;
    return {
      ...m,
      parts: m.parts.map((p) => {
        const part = p as ToolPart;
        if (!part.type.startsWith("tool-") || !isRowsOutput(part.output)) return p;
        if (part.output.rows.length <= config.HISTORY_TOOL_ROWS) return p;
        return { ...p, output: { ...part.output, rows: part.output.rows.slice(0, config.HISTORY_TOOL_ROWS) } } as typeof p;
      }),
    };
  });
}
