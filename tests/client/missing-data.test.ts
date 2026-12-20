import { describe, expect, it } from "vitest";
import { dropMissingData, reattachOrphans } from "@/lib/client/missing-data";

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

describe("reattachOrphans", () => {
  const chart = (name: string) => `${name} = Chart("line", [{"month":"2017-01","v":1}], "month")`;

  it("swaps a layout name the answer never wrote for the chart with the same stem", () => {
    const answer = lines("root = Col([title, stateTrendCard, stateReviewCard, note])", 'title = Title("T")', chart("stateTrendChart"), chart("stateReviewChart"), 'note = Text("n")');
    const out = reattachOrphans(answer, ["stateTrendCard", "stateReviewCard"], ["stateTrendChart", "stateReviewChart"]);
    expect(out.split("\n")[0]).toBe("root = Col([title, stateTrendChart, stateReviewChart, note])");
  });

  it("adds an unused chart with no matching name to the end of the root list", () => {
    const answer = lines("root = Col([title, overview], 4)", 'title = Title("T")', chart("salesChart"));
    const out = reattachOrphans(answer, ["overview"], ["salesChart"]);
    expect(out.split("\n")[0]).toBe("root = Col([title, overview, salesChart], 4)");
  });

  it("leaves an answer alone when the root is missing nothing", () => {
    const answer = lines("root = Col([title])", 'title = Title("T")', chart("spare"));
    expect(reattachOrphans(answer, [], ["spare"])).toBe(answer);
  });

  it("only puts back charts, tables and cards, not stray text or data", () => {
    const answer = lines("root = Col([title, gone])", 'title = Title("T")', 'aside = Text("x")', 'rows = [{"a":1}]');
    expect(reattachOrphans(answer, ["gone"], ["aside", "rows"])).toBe(answer);
  });

  it("doesn't touch a name inside quotes", () => {
    const answer = lines('root = Col([Title("stateTrendCard"), stateTrendCard])', chart("stateTrendChart"));
    const out = reattachOrphans(answer, ["stateTrendCard"], ["stateTrendChart"]);
    expect(out.split("\n")[0]).toBe('root = Col([Title("stateTrendCard"), stateTrendChart])');
  });
});
