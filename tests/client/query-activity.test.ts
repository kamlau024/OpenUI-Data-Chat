import { describe, expect, it } from "vitest";
import { parseQueryOutput } from "@/lib/client/query-activity";

describe("parseQueryOutput", () => {
  it("parses a successful run_query result", () => {
    const out = parseQueryOutput(
      JSON.stringify({ sql: "SELECT 1", columns: ["a"], rows: [{ a: 1 }], rowCount: 1, truncated: false, durationMs: 3 }),
    );
    expect(out).toMatchObject({ kind: "result", sql: "SELECT 1", rowCount: 1, durationMs: 3 });
  });

  it("parses an error result", () => {
    expect(parseQueryOutput(JSON.stringify({ sql: "DROP x", error: "nope" }))).toEqual({
      kind: "error",
      sql: "DROP x",
      error: "nope",
    });
  });

  it("accepts an already-parsed object", () => {
    expect(parseQueryOutput({ sql: "s", error: "e" })).toMatchObject({ kind: "error" });
  });

  it("returns null for anything else instead of throwing", () => {
    expect(parseQueryOutput("not json")).toBeNull();
    expect(parseQueryOutput(undefined)).toBeNull();
    expect(parseQueryOutput(JSON.stringify({ hello: 1 }))).toBeNull();
  });
});
