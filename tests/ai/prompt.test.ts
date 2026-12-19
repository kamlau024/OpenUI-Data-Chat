import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "@/lib/ai/prompt";
import { DuckDbDataSource } from "@/lib/data/duckdb";

describe("buildSystemPrompt", async () => {
  const ds = new DuckDbDataSource();
  const prompt = buildSystemPrompt(await ds.getSchema(), ds.dialect);

  it("describes the data from the live schema", () => {
    for (const t of ["orders", "order_items", "products", "customers", "sellers", "payments", "reviews"]) {
      expect(prompt).toContain(`Table \`${t}\``);
    }
    for (const v of ["health_beauty", "boleto", "2016-09-04", "2018-10-17", "99441"]) expect(prompt).toContain(v);
    expect(prompt.toLowerCase()).toContain("duckdb");
  });

  it("warns about the traps in this data", () => {
    expect(prompt).toContain("customer_unique_id");
    expect(prompt).toMatch(/aggregate each to one row per order_id/);
    expect(prompt).toContain("never join them for a total");
    expect(prompt).toContain("never pick one method per order");
    expect(prompt).toContain("Brazilian reais");
    expect(prompt).not.toMatch(/superstore|US dollars/i);
  });

  it("requires every number to come from a query this turn", () => {
    expect(prompt).toContain("Every number");
    expect(prompt).toContain("run_query");
  });

  it.each(["Never forecast", "Never answer a question about profit"])("says what not to query before how to query: %s", (text) => {
    const rule = prompt.indexOf(text);
    expect(rule).toBeGreaterThan(-1);
    expect(rule).toBeLessThan(prompt.indexOf("Write one SELECT"));
  });

  it("includes OpenUI's component instructions, generated locally (not cloud mode)", () => {
    expect(prompt).toContain("Chart");
    expect(prompt).not.toContain("openui:config");
  });

  it("has charts take money as plain numbers marked currency, never as text", () => {
    expect(prompt).toMatch(/format "currency"/);
    expect(prompt).not.toContain("R$ 108.4k style");
  });

  it("shows how to chart a trend per group: a few groups, one column each", () => {
    expect(prompt).toMatch(/per state or per category/);
    expect(prompt).toMatch(/one row per period with one column per group/);
  });

  it("asks for OpenUI Lang even when the data won't fit a chart", () => {
    expect(prompt).toMatch(/Always answer in OpenUI Lang/);
  });

  it("keeps a dashboard small enough to finish: few visuals, rounded numbers, no numbers twice", () => {
    expect(prompt).toMatch(/dashboard.*at most 4 charts or tables/i);
    expect(prompt).toMatch(/whole numbers/);
    expect(prompt).toMatch(/same numbers twice/);
    expect(prompt).toMatch(/Only add a chart or table for data a query in this turn returned/);
  });

  it("forbids placeholder data and reusing earlier turns' results for charts", () => {
    expect(prompt).toMatch(/Never write placeholder values/);
    expect(prompt).toMatch(/Results from earlier turns are samples/);
  });

  it("steers the SQL away from what fails here, and keeps queries small and together", () => {
    expect(prompt).toMatch(/one query per chart or table/i);
    expect(prompt).toMatch(/in the same step/);
    expect(prompt).toMatch(/never PIVOT/);
    expect(prompt).toMatch(/JSON functions/);
    expect(prompt).toMatch(/to_char/);
    expect(prompt).toMatch(/initcap/);
  });

  it("says plainly when queries failed, instead of claiming no access", () => {
    expect(prompt).toMatch(/fix it and run it again: you have several steps/);
    expect(prompt).toMatch(/If your queries still fail after retrying/);
    expect(prompt).toMatch(/never draw a chart or table with no data or guessed data/);
  });
});
