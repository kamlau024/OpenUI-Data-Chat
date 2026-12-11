import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/lib/ai/prompt";
import { DuckDbDataSource } from "@/lib/data/duckdb";

describe("buildSystemPrompt", async () => {
  const ds = new DuckDbDataSource();
  const prompt = buildSystemPrompt(await ds.getSchema(), ds.dialect);

  it("describes the data from the live schema", () => {
    expect(prompt).toContain("orders");
    expect(prompt).toContain("sub_category");
    for (const r of ["Central", "East", "South", "West"]) expect(prompt).toContain(r);
    expect(prompt).toContain("2014-01-03");
    expect(prompt).toContain("2017-12-30");
    expect(prompt).toContain("9994");
    expect(prompt.toLowerCase()).toContain("duckdb");
  });

  it("requires every number to come from a query this turn", () => {
    expect(prompt).toContain("Every number");
    expect(prompt).toContain("run_query");
  });

  it("includes OpenUI's component instructions, generated locally (not cloud mode)", () => {
    expect(prompt).toContain("Chart");
    expect(prompt).not.toContain("openui:config");
  });
});
