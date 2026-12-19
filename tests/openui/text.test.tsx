import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TextSchema, TextView } from "@/components/openui/text";

describe("our Text", () => {
  it("accepts OpenUI's sizes and the bigger ones the model reaches for", () => {
    for (const size of ["xs", "md", "lg", "xl", "2xl", "3xl"]) {
      expect(TextSchema.safeParse({ text: "R$ 13.5M", size }).success).toBe(true);
    }
    expect(TextSchema.safeParse({ text: "x", size: "huge" }).success).toBe(false);
  });

  it("draws a big size as a Title of that size, so a KPI number shows big", () => {
    const html = renderToStaticMarkup(<TextView props={{ text: "R$ 13.5M", size: "2xl" }} />);
    expect(html).toContain("R$ 13.5M");
    expect(html).toMatch(/openui-intelligent-title--size-2xl/);
  });

  it("draws an ordinary size as OpenUI's Text", () => {
    const html = renderToStaticMarkup(<TextView props={{ text: "Hello", size: "sm" }} />);
    expect(html).toMatch(/openui-intelligent-text--size-sm/);
  });

  it("keeps Text, at its largest size, when the big text mixes in components", () => {
    const html = renderToStaticMarkup(<TextView props={{ text: ["25 min · ", "Easy"], size: "2xl" }} />);
    expect(html).toMatch(/openui-intelligent-text--size-lg/);
  });
});
