import { describe, expect, it } from "vitest";
import { buildSuggestPrompt, cleanSuggestions, parseSuggestInput } from "@/lib/ai/suggest";

describe("parseSuggestInput", () => {
  it("accepts a question and the purposes of its queries", () => {
    expect(parseSuggestInput({ question: " Profit by region? ", queries: ["Total profit by region"], findings: "region, p\nWest, 1" })).toEqual({
      question: "Profit by region?",
      queries: ["Total profit by region"],
      findings: "region, p\nWest, 1",
    });
  });

  it("defaults queries to none", () => {
    expect(parseSuggestInput({ question: "What's the weather?" })).toEqual({ question: "What's the weather?", queries: [], findings: "" });
  });

  it.each([
    [null, /question/],
    [{ question: "" }, /question/],
    [{ question: "x".repeat(1001) }, /question/],
    [{ question: "ok", queries: "nope" }, /queries/],
    [{ question: "ok", queries: Array(6).fill("p") }, /queries/],
    [{ question: "ok", queries: ["x".repeat(201)] }, /queries/],
    [{ question: "ok", findings: 5 }, /findings/],
    [{ question: "ok", findings: "x".repeat(801) }, /findings/],
  ])("rejects %j", (body, reason) => {
    expect(parseSuggestInput(body)).toMatch(reason);
  });
});

describe("cleanSuggestions", () => {
  it("trims, drops blanks, over-long ones, duplicates and the question itself, and keeps three", () => {
    const raw = ["  Profit by category? ", "", "profit by CATEGORY?", "x".repeat(81), "Profit by region?", "Top states by sales", "Best month in 2017", "Extra one"];
    expect(cleanSuggestions(raw, "Profit by region?")).toEqual(["Profit by category?", "Top states by sales", "Best month in 2017"]);
  });

  it("tolerates junk", () => {
    expect(cleanSuggestions([1, null, "Sales by segment"] as unknown as string[], "q")).toEqual(["Sales by segment"]);
  });
});

describe("buildSuggestPrompt", () => {
  it("includes the table description, the question and what the queries looked for", () => {
    const { system, prompt } = buildSuggestPrompt("Table `orders` (9994 rows)", { question: "Profit by region?", queries: ["Total profit by region"], findings: "region, p\nWest, 108418" });
    expect(system).toContain("Table `orders`");
    expect(system).toMatch(/3/);
    expect(prompt).toContain("Profit by region?");
    expect(prompt).toContain("Total profit by region");
    expect(prompt).toContain("West, 108418");
    expect(system).toMatch(/already shows/i);
  });
});
