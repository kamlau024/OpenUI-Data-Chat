import { describe, expect, it } from "vitest";
import { checkAnswer } from "@/lib/ai/answer-check";

const lines = (...l: string[]) => l.join("\n");
const problems = (content: string) => {
  const r = checkAnswer(content);
  return r.ok ? [] : r.problems;
};

describe("checkAnswer", () => {
  it("passes an answer whose data is real", () => {
    const answer = lines('root = Col([c])', 'c = Chart("line", rows, "month", ["São Paulo"], "currency")', 'rows = [{"month":"2017-01","São Paulo":13246.67}]');
    expect(checkAnswer(answer)).toEqual({ ok: true });
  });

  it("fails data that is all zeros", () => {
    const answer = lines(
      'root = Col([c])',
      'c = Chart("line", trendRows, "month", ["SP health & beauty", "RJ health & beauty"], "currency")',
      'trendRows = [{"month":"2017-01","SP health & beauty":0,"RJ health & beauty":0},{"month":"2017-02","SP health & beauty":0,"RJ health & beauty":0}]',
    );
    expect(problems(answer)).toEqual(["trendRows: every value is 0"]);
  });

  it('counts "R$ 0" as zero and dashes as empty', () => {
    const answer = lines('root = Col([t])', 't = Table(["Month", "Sales", "Avg review"], trendTable)', 'trendTable = [["2017-01","R$ 0","—"],["2017-02","R$ 0","—"]]');
    expect(problems(answer)).toEqual(["trendTable: every value is 0"]);
  });

  it("passes data with some zeros", () => {
    const answer = lines('root = Col([c])', 'c = Chart("bar", rows, "state", ["sales"])', 'rows = [{"state":"AC","sales":0},{"state":"SP","sales":1200}]');
    expect(checkAnswer(answer)).toEqual({ ok: true });
  });

  it("fails data used but never written", () => {
    const answer = lines('root = Col([t])', 't = Table(["Month"], salesRows)');
    expect(problems(answer)).toEqual(["salesRows: used but never written"]);
  });

  it("does not fail names the browser's repair puts back", () => {
    const answer = lines('root = Col([stateTrendCard])', 'stateTrendChart = Chart("line", rows, "month")', 'rows = [{"month":"2017-01","v":5}]');
    expect(checkAnswer(answer)).toEqual({ ok: true });
  });

  it("never sends back a prose answer or one with no data", () => {
    expect(checkAnswer("Monthly sales rose strongly through 2018, with São Paulo leading.")).toEqual({ ok: true });
    expect(checkAnswer(lines("root = Col([t])", 't = Text("Hi")'))).toEqual({ ok: true });
  });
});
