import { describe, expect, it } from "vitest";
import { tokenizeSql } from "@/lib/client/sql-tokens";

const typesOf = (sql: string) => tokenizeSql(sql).filter((t) => t.type !== "plain");

describe("tokenizeSql", () => {
  it("marks keywords, including two-word ones", () => {
    const toks = typesOf("SELECT region FROM orders GROUP BY region ORDER BY 1 DESC");
    expect(toks.filter((t) => t.type === "keyword").map((t) => t.text)).toEqual(["SELECT", "FROM", "GROUP BY", "ORDER BY", "DESC"]);
  });

  it("marks function calls", () => {
    expect(typesOf("SELECT SUM(profit), round(x, 2) FROM t").filter((t) => t.type === "function").map((t) => t.text)).toEqual(["SUM", "round"]);
  });

  it("leaves keywords inside string literals alone", () => {
    const toks = tokenizeSql("SELECT 'GROUP BY from' AS s");
    expect(toks.find((t) => t.type === "string")?.text).toBe("'GROUP BY from'");
    expect(toks.filter((t) => t.type === "keyword").map((t) => t.text)).toEqual(["SELECT", "AS"]);
  });

  it("marks numbers and comments", () => {
    const toks = typesOf("SELECT 1.5 -- note\nFROM t");
    expect(toks.map((t) => t.type)).toEqual(["keyword", "number", "comment", "keyword"]);
  });

  it("reassembles to the original text exactly", () => {
    const sql = "WITH t AS (\n  SELECT region, SUM(sales) AS s FROM orders WHERE x = 'it''s'\n) SELECT * FROM t;";
    expect(tokenizeSql(sql).map((t) => t.text).join("")).toBe(sql);
  });
});
