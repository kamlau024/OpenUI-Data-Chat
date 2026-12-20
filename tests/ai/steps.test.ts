import { describe, expect, it } from "vitest";
import { planStep } from "@/lib/ai/steps";

const MAX = 6;
const ok = { toolName: "run_query", output: { rows: [], sql: "select 1" } };
const failed = { toolName: "run_query", output: { error: "Binder Error: total_sales not found", sql: "select …" } };
const step = (...toolResults: { output?: unknown }[]) => ({ toolResults });

describe("planStep", () => {
  it("leaves the first step to the model", () => {
    expect(planStep({ stepNumber: 0, steps: [] }, MAX)).toBeUndefined();
  });

  it("leaves the model free after queries that all worked", () => {
    expect(planStep({ stepNumber: 1, steps: [step(ok, ok)] }, MAX)).toBeUndefined();
  });

  it("makes the model query again after a step in which a query failed, so it fixes it instead of answering", () => {
    expect(planStep({ stepNumber: 1, steps: [step(ok, failed, ok, failed)] }, MAX)).toEqual({ toolChoice: "required" });
  });

  it("counts a tool that threw as failed too", () => {
    const threw = { toolResults: [], content: [{ type: "tool-error", toolName: "run_query", error: new Error("boom") }] };
    expect(planStep({ stepNumber: 1, steps: [threw] }, MAX)).toEqual({ toolChoice: "required" });
  });

  it("only looks at the step just before: an older failure that was fixed doesn't force another query", () => {
    expect(planStep({ stepNumber: 2, steps: [step(failed), step(ok)] }, MAX)).toBeUndefined();
  });

  it("always keeps the last step for the answer, even after a failure", () => {
    expect(planStep({ stepNumber: MAX - 1, steps: [step(ok), step(ok), step(ok), step(ok), step(failed)] }, MAX)).toEqual({ toolChoice: "none" });
  });
});
