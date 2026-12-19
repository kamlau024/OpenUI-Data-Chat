import { describe, expect, it } from "vitest";
import type { UIMessage } from "ai";
import { trimHistory } from "@/lib/ai/history";

const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ i }));

function user(id: string): UIMessage {
  return { id, role: "user", parts: [{ type: "text", text: `q${id}` }] };
}
function assistant(id: string, n: number): UIMessage {
  return {
    id,
    role: "assistant",
    parts: [
      {
        type: "tool-run_query",
        toolCallId: `c${id}`,
        state: "output-available",
        input: { sql: "SELECT 1", purpose: "p" },
        output: { sql: "SELECT 1", columns: ["i"], rows: rows(n), rowCount: n, truncated: false, durationMs: 1 },
      },
      { type: "text", text: "answer" },
    ],
  } as UIMessage;
}
const outputOf = (m: UIMessage) => (m.parts[0] as unknown as { output: { rows: unknown[]; rowCount: number } }).output;

describe("trimHistory", () => {
  it("keeps only the most recent 20 messages", () => {
    const msgs = Array.from({ length: 30 }, (_, i) => (i % 2 ? assistant(String(i), 1) : user(String(i))));
    const out = trimHistory(msgs);
    expect(out).toHaveLength(20);
    expect(out.at(-1)!.id).toBe("29");
  });

  it("trims rows of older tool results to 20 but keeps rowCount", () => {
    const msgs = [user("1"), assistant("2", 200), user("3")];
    const out = trimHistory(msgs);
    expect(outputOf(out[1]).rows).toHaveLength(20);
    expect(outputOf(out[1]).rowCount).toBe(200);
  });

  it("does not mutate the input", () => {
    const msgs = [user("1"), assistant("2", 200), user("3")];
    trimHistory(msgs);
    expect(outputOf(msgs[1]).rows).toHaveLength(200);
  });

  it("starts with a user message so the model never sees an orphan reply", () => {
    const msgs = Array.from({ length: 21 }, (_, i) => (i % 2 ? assistant(String(i), 1) : user(String(i))));
    const out = trimHistory(msgs);
    expect(out[0].role).toBe("user");
  });
});

describe("trimHistory with the browser's wire format", async () => {
  const { followUp } = await import("../fixtures/wire");
  type DynPart = { type: string; state?: string; output?: unknown };
  const toolParts = (h: UIMessage[]) => h.flatMap((m) => m.parts as DynPart[]).filter((p) => p.type === "dynamic-tool");

  it("cuts a JSON-string query result down to HISTORY_TOOL_ROWS rows, keeping rowCount", () => {
    const [part] = toolParts(trimHistory(followUp(200)));
    const out = JSON.parse(part.output as string);
    expect(out.rows).toHaveLength(20);
    expect(out.rowCount).toBe(200);
  });

  it("marks a cut-down result as a sample the model must query again, not chart from", () => {
    const [part] = toolParts(trimHistory(followUp(200)));
    const out = JSON.parse(part.output as string);
    expect(out.note).toMatch(/only the first 20 of 200 rows/i);
    expect(out.note).toMatch(/query again/i);
  });

  it("leaves a small result as it was, with no note", () => {
    const [part] = toolParts(trimHistory(followUp(4)));
    expect(JSON.parse(part.output as string).note).toBeUndefined();
  });

  it("drops a query that never got a result (answer stopped mid-query)", () => {
    const history = trimHistory(followUp(4, { finished: false }));
    expect(toolParts(history)).toHaveLength(0);
  });
});
