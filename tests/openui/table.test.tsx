import { createParser, type LibraryJSONSchema } from "@openuidev/lang-core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import spec from "@/lib/ai/generated/spec.json";
import { rowCells, TableView } from "@/components/openui/table";

const parser = createParser(spec.schema as unknown as LibraryJSONSchema, spec.root);
const row = (children: unknown[]) => ({ type: "element", typeName: "Row", props: { children } });
const text = (t: string) => ({ type: "element", typeName: "Text", props: { text: t } });

describe("the model's Table", () => {
  it("parses rows written as Row(...) without an error, as the model sometimes writes them", () => {
    const { meta } = parser.parse('root = Col([t])\nt = Table(["State", "Sales"], [Row([Text("SP"), Text("R$ 1,200")]), ["RJ", 900]])');
    expect(meta.errors).toEqual([]);
  });

  it("tells the model each row is a plain list of cells, not a Row", () => {
    const table = (spec as unknown as { components: Record<string, { description?: string }> }).components.Table;
    expect(table.description).toMatch(/not Row/);
  });
});

describe("rowCells", () => {
  it("keeps a plain list of cells as it is", () => {
    expect(rowCells(["SP", 1200])).toEqual(["SP", 1200]);
  });

  it("reads a Row's children as the row's cells", () => {
    expect(rowCells(row([text("SP"), "R$ 1,200"]))).toEqual([text("SP"), "R$ 1,200"]);
  });

  it("drops anything else", () => {
    expect(rowCells("SP")).toBeNull();
    expect(rowCells(text("SP"))).toBeNull();
  });
});

describe("TableView", () => {
  it("draws every row, whether a list or a Row", () => {
    const renderNode = (n: unknown) => (n as { props: { text: string } }).props.text;
    const html = renderToStaticMarkup(
      <TableView props={{ columns: ["State", "Sales"], rows: [row([text("SP"), "R$ 1,200"]), ["RJ", "R$ 900"]] }} renderNode={renderNode} />,
    );
    expect(html).toContain("SP");
    expect(html).toContain("R$ 1,200");
    expect(html).toContain("RJ");
    expect(html.match(/<tr/g)).toHaveLength(3);
  });
});
