import { describe, expect, it } from "vitest";
import { averageOf, prepareRows } from "@/components/charts/prepare";

describe("prepareRows", () => {
  it("prepareRows tolerates half-streamed rows", () => {
    const r = prepareRows([{ category: "A", sales: 10 }, { category: "B" }, null, "x"]);
    expect(r.category).toBe("category");
    expect(r.series).toEqual(["sales"]);
    expect(r.rows).toHaveLength(2);
  });

  it("prepareRows drops non-numeric series values", () => {
    const r = prepareRows([{ c: "A", v: "R$ 108.4k" }, { c: "B", v: 5 }], "c", ["v"]);
    expect(r.rows.map((x) => x.v)).toEqual([undefined, 5]);
  });

  it("prepareRows returns nothing for data that isn't a list", () => {
    expect(prepareRows(undefined).rows).toEqual([]);
    expect(prepareRows({ a: 1 }).rows).toEqual([]);
  });

  it("uses the first text column as the category and every number column as a series", () => {
    const r = prepareRows([{ month: "2018-01", sales: 5, orders: 2, note: "x" }]);
    expect(r.category).toBe("month");
    expect(r.series).toEqual(["sales", "orders"]);
  });

  it("keeps only the category and the chosen series", () => {
    const r = prepareRows([{ c: "A", v: 1, w: 2 }], "c", ["v"]);
    expect(r.rows).toEqual([{ c: "A", v: 1 }]);
  });
});

describe("averageOf", () => {
  it("averageOf skips the line for a single row", () => {
    expect(averageOf([{ c: "A", v: 3 }], "v")).toBeNull();
  });

  it("averages the numeric values of a series", () => {
    expect(averageOf([{ c: "A", v: 2 }, { c: "B", v: 4 }, { c: "C" }], "v")).toBe(3);
  });
});
