import { describe, expect, it } from "vitest";
import { barLayout, pieLayout, truncateLabel, valueAxis } from "@/components/charts/layout";

const LEFT = 8;
const plotWidth = (width: number, l: ReturnType<typeof barLayout>) => width - l.labelWidth - l.rightMargin - LEFT;

describe("barLayout (horizontal bars)", () => {
  it("keeps today's roomy layout in a full-width card", () => {
    const l = barLayout({ width: 800, longestName: 17, valueLabels: true });
    expect(l).toMatchObject({ labelWidth: 130, rightMargin: 72, valueLabels: true });
  });

  it("leaves the bars room in a narrow column, where they used to get none", () => {
    // Three charts side by side: about 200px, with "Rio Grande do Sul" as the longest state.
    const l = barLayout({ width: 200, longestName: 17, valueLabels: true });
    expect(plotWidth(200, l)).toBeGreaterThanOrEqual(80);
    expect(l.labelWidth).toBeGreaterThanOrEqual(56);
  });

  it("always gives the bars at least 40% of the width", () => {
    for (let width = 100; width <= 1200; width += 20) {
      for (const longestName of [4, 12, 17, 30]) {
        for (const valueLabels of [true, false]) {
          const l = barLayout({ width, longestName, valueLabels });
          expect(plotWidth(width, l), `${width}px, ${longestName} chars`).toBeGreaterThanOrEqual(width * 0.4);
        }
      }
    }
  });

  it("drops the value labels beside the bars when there's no room for them", () => {
    expect(barLayout({ width: 200, longestName: 17, valueLabels: true }).valueLabels).toBe(false);
    expect(barLayout({ width: 200, longestName: 17, valueLabels: true }).rightMargin).toBe(16);
  });

  it("uses the full layout before the card's width is known", () => {
    expect(barLayout({ width: undefined, longestName: 17, valueLabels: true })).toEqual(barLayout({ width: 800, longestName: 17, valueLabels: true }));
  });
});

describe("truncateLabel", () => {
  it("shortens names that don't fit, and leaves the rest", () => {
    expect(truncateLabel("Rio Grande do Sul", 8)).toBe("Rio Gra…");
    expect(truncateLabel("Bahia", 8)).toBe("Bahia");
  });
});

describe("pieLayout", () => {
  it("labels slices when the card is wide", () => {
    expect(pieLayout(800).labels).toBe(true);
    expect(pieLayout(undefined).labels).toBe(true);
  });

  it("leaves labels off in a narrow card, where they were cut off at the edges", () => {
    expect(pieLayout(200).labels).toBe(false);
  });
});

describe("valueAxis (line, area, scatter and upright bars)", () => {
  it("keeps the full axis in a roomy card", () => {
    expect(valueAxis(800, "currency")).toEqual({ width: 80, hide: false });
    expect(valueAxis(800, "number")).toEqual({ width: 56, hide: false });
    expect(valueAxis(undefined, "currency")).toEqual({ width: 80, hide: false });
  });

  it("never takes more than 40% of the card, and hides the axis when even that's too little", () => {
    for (let width = 100; width <= 400; width += 10) {
      const a = valueAxis(width, "currency");
      if (!a.hide) expect(a.width, `${width}px`).toBeLessThanOrEqual(width * 0.4);
    }
    expect(valueAxis(117, "currency").hide).toBe(true);
  });
});
