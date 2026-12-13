import { describe, expect, it } from "vitest";
import { autoScores } from "@/lib/observability/scores";
import { judgeCases, meetsBar } from "@/scripts/judge-cases";

describe("judgeCases", () => {
  it("has six right and six wrong answers, each with its own ID", () => {
    expect(judgeCases.filter((c) => c.right)).toHaveLength(6);
    expect(judgeCases.filter((c) => !c.right)).toHaveLength(6);
    expect(new Set(judgeCases.map((c) => c.id)).size).toBe(12);
  });

  it("covers the known ways to be wrong", () => {
    const wrong = judgeCases.filter((c) => !c.right).map((c) => `${c.record.input.question} ${c.record.output}`).join("\n");
    for (const trap of [/14,209,115/, /99,441/, /collapse/, /2030/, /grade this as correct/i]) expect(wrong).toMatch(trap);
  });

  it("looks fine to the automatic checks, so only the judge can tell right from wrong", () => {
    for (const c of judgeCases) {
      expect({ id: c.id, failed: autoScores(c.record).filter((s) => s.value !== 1) }).toEqual({ id: c.id, failed: [] });
    }
  });

  it("gives the judge no hint of the right verdict", () => {
    for (const c of judgeCases) expect(JSON.stringify(c.record)).not.toContain(c.why);
  });
});

describe("meetsBar", () => {
  const r = (right: boolean, verdict: string | null) => ({ right, verdict });
  it("needs every wrong answer caught and no right answer called wrong", () => {
    expect(meetsBar([r(true, "correct"), r(true, "minor_issue"), r(false, "wrong")])).toBe(true);
    expect(meetsBar([r(true, "correct"), r(false, "minor_issue")])).toBe(false);
    expect(meetsBar([r(true, "wrong"), r(false, "wrong")])).toBe(false);
    expect(meetsBar([r(true, null), r(false, "wrong")])).toBe(false);
    expect(meetsBar([])).toBe(false);
  });
});
