import { describe, expect, it } from "vitest";
import { dropMissingData } from "@/lib/client/missing-data";

const lines = (...l: string[]) => l.join("\n");

describe("dropMissingData", () => {
  it("leaves an answer whose data is all there alone", () => {
    const answer = lines('root = Col([c])', 'c = Card([Chart("line", rows, "month")])', 'rows = [{"month":"2017-01","v":1}]');
    expect(dropMissingData(answer, [])).toBe(answer);
  });

  it("drops the card around a table whose rows were never written", () => {
    const answer = lines(
      'root = Col([title, good, bad])',
      'title = Title("Dashboard", "xl")',
      'good = Card([Title("Sales", "md"), Chart("line", sales, "month")], "outline")',
      'bad = Card([Title("State performance over time", "md"), Table(["Month"], salesRows)], "outline")',
      'sales = [{"month":"2017-01","v":1}]',
    );
    const out = dropMissingData(answer, ["salesRows"]);
    expect(out).not.toContain("State performance over time");
    expect(out).toContain('good = Card([Title("Sales"');
  });

  it("climbs to the card when the table is its own statement", () => {
    const answer = lines('root = Col([card])', 'card = Card([Title("Empty", "md"), t])', 't = Table(["Month"], rows)');
    const out = dropMissingData(answer, ["rows"]);
    expect(out).not.toContain("Empty");
    expect(out).toContain("root = Col([card])");
  });

  it("drops only the statement when no card holds it", () => {
    const answer = lines('root = Col([intro, t])', 'intro = Text("Hi")', 't = Table(["Month"], rows)');
    const out = dropMissingData(answer, ["rows"]);
    expect(out).toContain('intro = Text("Hi")');
    expect(out).not.toContain("t = Table");
  });

  it("doesn't mistake a word inside quotes for the missing data", () => {
    const answer = lines('root = Col([note])', 'note = Card([Text("salesRows are monthly")])');
    expect(dropMissingData(answer, ["salesRows"])).toBe(answer);
  });

  it("never drops the root", () => {
    const answer = 'root = Table(["Month"], rows)';
    expect(dropMissingData(answer, ["rows"])).toBe(answer);
  });
});
