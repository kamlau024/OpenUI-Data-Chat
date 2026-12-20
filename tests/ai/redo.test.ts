import type { UIMessageChunk } from "ai";
import { describe, expect, it } from "vitest";
import { prefixIds, redoNote, shouldRedo } from "@/lib/ai/redo";

describe("shouldRedo", () => {
  const failed = { ok: false as const, problems: ["trendRows: every value is 0"] };
  it("is false when the answer passes the check", () => {
    expect(shouldRedo({ stepsUsed: 2, maxSteps: 6, check: { ok: true } })).toBe(false);
  });
  it("is true when it fails and two steps are left to query and write", () => {
    expect(shouldRedo({ stepsUsed: 2, maxSteps: 6, check: failed })).toBe(true);
    expect(shouldRedo({ stepsUsed: 4, maxSteps: 6, check: failed })).toBe(true);
  });
  it("is false when fewer than two steps are left", () => {
    expect(shouldRedo({ stepsUsed: 5, maxSteps: 6, check: failed })).toBe(false);
  });
});

describe("redoNote", () => {
  it("names each problem and asks for a query and the whole answer again", () => {
    const note = redoNote(["trendRows: every value is 0", "salesRows: used but never written"]);
    expect(note).toContain("trendRows: every value is 0");
    expect(note).toContain("salesRows: used but never written");
    expect(note).toContain("run_query");
    expect(note).toContain("whole answer");
  });
});

describe("prefixIds", () => {
  const read = async (s: ReadableStream<UIMessageChunk>) => {
    const out: UIMessageChunk[] = [];
    for (const r = s.getReader(); ; ) {
      const { done, value } = await r.read();
      if (done) return out;
      out.push(value);
    }
  };
  it("prefixes text ids so the redo's text never joins the first answer's", async () => {
    const chunks = [
      { type: "text-start", id: "0" },
      { type: "text-delta", id: "0", delta: "x" },
      { type: "text-end", id: "0" },
      { type: "tool-input-start", toolCallId: "c1", toolName: "run_query" },
    ] as UIMessageChunk[];
    const stream = new ReadableStream<UIMessageChunk>({ start: (c) => { chunks.forEach((x) => c.enqueue(x)); c.close(); } });
    const out = await read(prefixIds(stream, "redo-"));
    expect(out.slice(0, 3).map((c) => (c as { id: string }).id)).toEqual(["redo-0", "redo-0", "redo-0"]);
    expect(out[3]).toEqual(chunks[3]);
  });
});
