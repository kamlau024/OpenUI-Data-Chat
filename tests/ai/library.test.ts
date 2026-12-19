import { createParser, type LibraryJSONSchema } from "@openuidev/lang-core";
import { describe, expect, it } from "vitest";
import spec from "@/lib/ai/generated/spec.json";

const parser = createParser(spec.schema as unknown as LibraryJSONSchema, spec.root);
const errorsIn = (chartLine: string) =>
  parser.parse(`root = Col([c])\nc = ${chartLine}\nrows = [{"category":"A","sales":1}]`).meta.errors.map((e) => `${e.code} ${e.component}${e.path}`);
const chartSignature = () => (spec as unknown as { components: Record<string, { signature: string }> }).components.Chart.signature;

describe("the model's Chart", () => {
  it("still accepts every old Chart line", () => {
    for (const line of [
      'Chart("bar", rows, "category", ["sales"], "number", false, 320)',
      'Chart("pie", rows, "category", ["sales"], "percent")',
      'Chart("line", rows)',
    ]) {
      expect(errorsIn(line)).toEqual([]);
    }
  });

  it("accepts the currency format", () => {
    expect(errorsIn('Chart("bar", rows, "category", ["sales"], "currency")')).toEqual([]);
  });

  it("tells the model what currency means", () => {
    expect(chartSignature()).toContain('"currency"');
    expect(JSON.stringify(spec)).toMatch(/currency.{0,40}reais/);
  });

  it("tells the model that percent values on other charts are already percentages", () => {
    expect(JSON.stringify(spec)).toContain("7.6 means 7.6%");
  });
});

describe("the model's Text", () => {
  it("parses a big Text size without an error, as the model sometimes writes for a KPI", () => {
    const errors = parser.parse('root = Col([t])\nt = Text("R$ 13.5M", "2xl")').meta.errors;
    expect(errors).toEqual([]);
  });
});
