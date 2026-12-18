import { describe, expect, it } from "vitest";
import { formatFull, formatShort, shareOf } from "@/lib/charts/format";

describe("formatShort", () => {
  it("shortens money with two decimals from a million", () => {
    expect(formatShort(1258681.34, "currency")).toBe("R$ 1.26M");
    expect(formatShort(847640, "currency")).toBe("R$ 848K");
    expect(formatShort(0, "currency")).toBe("R$ 0");
  });

  it("keeps the sign of negative money in front of the currency", () => {
    expect(formatShort(-1500, "currency")).toBe("-R$ 2K");
  });

  it("shortens plain numbers without a currency sign", () => {
    expect(formatShort(9670, "number")).toBe("9.7K");
    expect(formatShort(42)).toBe("42");
  });

  it("shows percent values with one decimal", () => {
    expect(formatShort(0.076, "percent")).toBe("7.6%");
  });
});

describe("formatFull", () => {
  it("writes money in full for the hover card", () => {
    expect(formatFull(1258681.34, "currency")).toBe("R$ 1,258,681");
  });

  it("writes plain numbers with separators and up to two decimals", () => {
    expect(formatFull(11115)).toBe("11,115");
    expect(formatFull(4.256, "number")).toBe("4.26");
  });

  it("shows percent values with one decimal", () => {
    expect(formatFull(0.076, "percent")).toBe("7.6%");
  });
});

describe("shareOf", () => {
  it("returns null when the total isn't positive", () => {
    expect(shareOf(5, 0)).toBeNull();
    expect(shareOf(5, -10)).toBeNull();
  });

  it("returns the fraction of the total", () => {
    expect(shareOf(25, 100)).toBe(0.25);
  });
});
