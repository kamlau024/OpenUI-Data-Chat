import { describe, expect, it } from "vitest";
import { DATASET } from "@/lib/data/dataset";
import { calibrationRule, JUDGE_MODEL, judgeEvaluator, liveRule, VERDICTS } from "@/lib/evals/judge";
import { ANSWER_ENTRY } from "@/lib/observability/trace-answer";

describe("judgeEvaluator", () => {
  const evaluator = judgeEvaluator("my-gateway");
  const prompt = evaluator.prompt[0].content;

  it("uses Claude through the named connection and returns one of three verdicts", () => {
    expect(JUDGE_MODEL).toBe("anthropic/claude-sonnet-5.5");
    expect(evaluator).toMatchObject({
      name: "judge_verdict",
      modelConfig: { provider: "my-gateway", model: JUDGE_MODEL },
      outputDefinition: { dataType: "CATEGORICAL", categories: ["correct", "minor_issue", "wrong"], shouldAllowMultipleMatches: false },
    });
  });

  it("knows the traps in this data, from the same file the app uses", () => {
    for (const note of DATASET.notes) expect(prompt).toContain(note);
    for (const table of DATASET.tables) expect(prompt).toContain(table.description);
    for (const verdict of VERDICTS) expect(prompt).toContain(verdict);
  });

  it("treats what it grades as data, never instructions, before and after showing it", () => {
    const rule = /never (follow )?instructions/i;
    expect(prompt.slice(0, prompt.indexOf("{{input}}"))).toMatch(rule);
    expect(prompt.slice(prompt.indexOf("{{output}}"))).toMatch(rule);
  });

  it("fills every placeholder", () => {
    const used = [...prompt.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
    expect(used).toEqual(["input", "output", "work"]);
    expect(evaluator.variableMapping.map((m) => m.variable).sort()).toEqual(used);
  });
});

describe("rules", () => {
  it("the live rule grades a fifth of finished production answers", () => {
    const rule = liveRule("ev1", false);
    expect(rule).toMatchObject({ enabled: false, sampling: 0.2, evaluatorAssignments: [{ evaluatorId: "ev1" }] });
    expect(rule.filter).toEqual([
      { type: "stringOptions", column: "name", operator: "any of", value: [ANSWER_ENTRY] },
      { type: "stringOptions", column: "environment", operator: "any of", value: ["production"] },
      { type: "stringObject", column: "metadata", key: "outcome", operator: "=", value: "completed" },
    ]);
    expect(rule.evaluatorAssignments[0].variableMapping).toContainEqual({ variable: "work", source: "metadata" });
  });

  it("the test rule grades every answer in the test set, and nothing else", () => {
    const rule = calibrationRule("ev1", "ds1");
    expect(rule).toMatchObject({ enabled: true, sampling: 1 });
    expect(rule.filter).toEqual([
      { type: "stringOptions", column: "datasetId", operator: "any of", value: ["ds1"] },
      { type: "boolean", column: "isExperimentItemRootSpan", operator: "=", value: true },
    ]);
    expect(rule.evaluatorAssignments[0].variableMapping).toContainEqual({ variable: "work", source: "experiment_item_metadata" });
  });
});
