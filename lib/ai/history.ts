import type { UIMessage } from "ai";
import { config } from "@/lib/config";

type ToolPart = { type: string; state?: string; output?: unknown };
type RowsOutput = { rows: unknown[]; rowCount: number };

const isRowsOutput = (o: unknown): o is RowsOutput =>
  typeof o === "object" && o !== null && Array.isArray((o as RowsOutput).rows);

const isToolPart = (part: ToolPart) => part.type === "dynamic-tool" || part.type.startsWith("tool-");

/** A tool part that never got a result (the answer was stopped mid-query). */
const isUnfinished = (part: ToolPart) =>
  isToolPart(part) && part.state !== "output-available" && part.state !== "output-error";

/** Cut a query result to a few rows. The browser sends it as a JSON string; tests and the SDK as an object. */
function trimOutput(output: unknown): unknown {
  const parsed = typeof output === "string" ? safeParse(output) : output;
  if (!isRowsOutput(parsed) || parsed.rows.length <= config.HISTORY_TOOL_ROWS) return output;
  const trimmed = {
    ...parsed,
    rows: parsed.rows.slice(0, config.HISTORY_TOOL_ROWS),
    // Said where the model reads the rows: it once filled a chart with zeros for the rows it couldn't see.
    note: `Only the first ${config.HISTORY_TOOL_ROWS} of ${parsed.rowCount} rows are kept here. Don't chart or total these; query again for the full data.`,
  };
  return typeof output === "string" ? JSON.stringify(trimmed) : trimmed;
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Bound what earlier turns cost (spec §5.3): keep the last N messages,
 * start on a user message, cut earlier query results down to a few rows
 * (rowCount still says how many there were), and drop queries that never got
 * a result, which the model API would reject. Returns new objects.
 */
export function trimHistory(messages: UIMessage[]): UIMessage[] {
  let recent = messages.slice(-config.MAX_HISTORY_MESSAGES);
  const firstUser = recent.findIndex((m) => m.role === "user");
  if (firstUser > 0) recent = recent.slice(firstUser);

  return recent.map((m) => {
    if (m.role !== "assistant") return m;
    return {
      ...m,
      parts: m.parts
        .filter((p) => !isUnfinished(p as ToolPart))
        .map((p) => {
          const part = p as ToolPart;
          if (!isToolPart(part) || part.output === undefined) return p;
          const output = trimOutput(part.output);
          return output === part.output ? p : ({ ...p, output } as typeof p);
        }),
    };
  });
}
