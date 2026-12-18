import { describe, expect, it } from "vitest";
import { isProseAnswer } from "@/lib/client/prose";

describe("isProseAnswer", () => {
  it("spots an answer the model wrote as plain sentences", () => {
    expect(isProseAnswer("Monthly sales rose strongly through 2018, with São Paulo leading every month.")).toBe(true);
  });

  it("leaves OpenUI answers to the renderer", () => {
    expect(isProseAnswer('root = Col([title])\ntitle = Title("Sales", "xl")')).toBe(false);
  });

  it("leaves a prose lead-in followed by OpenUI to the renderer", () => {
    expect(isProseAnswer('Here is the chart.\nroot = Col([c])\nc = Text("x")')).toBe(false);
  });

  it("waits while the first word could still become code", () => {
    expect(isProseAnswer("roo")).toBe(false);
    expect(isProseAnswer("root")).toBe(false);
    expect(isProseAnswer("root =")).toBe(false);
  });

  it("leaves fenced code to the renderer", () => {
    expect(isProseAnswer("```\nroot = Col([])")).toBe(false);
    expect(isProseAnswer("```")).toBe(false);
  });

  it("treats empty text as nothing to show", () => {
    expect(isProseAnswer("")).toBe(false);
    expect(isProseAnswer("   \n")).toBe(false);
  });
});
