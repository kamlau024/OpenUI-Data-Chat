import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AnswerBody } from "@/components/chat/answer-body";

it("shows an answer written as plain sentences instead of leaving it blank", () => {
  const html = renderToStaticMarkup(
    <AnswerBody content="Monthly sales rose strongly through 2018, with São Paulo leading every month." queries={[]} streaming={false} />,
  );
  expect(html).toContain("São Paulo leading every month.");
});

it("draws a table whose rows the model wrote as Row(...), instead of dropping it", () => {
  const content = [
    'root = Col([t])',
    't = Table(["State", "Sales"], [Row([Text("São Paulo"), Text("R$ 5,202,955")]), Row([Text("Rio de Janeiro"), Text("R$ 1,824,092")])])',
  ].join("\n");
  const html = renderToStaticMarkup(<AnswerBody content={content} queries={[]} streaming={false} />);
  expect(html).toContain("R$ 5,202,955");
  expect(html).toContain("Rio de Janeiro");
});

it("hides a finished answer's card whose table data was never written, instead of showing an empty card", () => {
  const content = [
    'root = Col([good, bad])',
    'good = Card([Title("Monthly sales", "md"), Table(["Month", "Sales"], sales)], "outline")',
    'bad = Card([Title("State performance over time", "md"), Table(["Month"], salesRows)], "outline")',
    'sales = [["2017-01", "R$ 1"]]',
  ].join("\n");
  const html = renderToStaticMarkup(<AnswerBody content={content} queries={[]} streaming={false} />);
  expect(html).toContain("Monthly sales");
  expect(html).not.toContain("State performance over time");
});

it("keeps every card while the answer is still streaming, since its data may not have arrived yet", () => {
  const content = ['root = Col([bad])', 'bad = Card([Title("Still coming", "md"), Table(["Month"], salesRows)], "outline")'].join("\n");
  const html = renderToStaticMarkup(<AnswerBody content={content} queries={[]} streaming />);
  expect(html).toContain("Still coming");
});

it("shows charts the model wrote under other names than the layout lists", () => {
  const content = [
    'root = Col([title, trendCard])',
    'title = Title("Dashboard", "xl")',
    'trendChart = Table(["Month", "Sales"], [["2017-01", "R$ 1,234"]])',
  ].join("\n");
  const html = renderToStaticMarkup(<AnswerBody content={content} queries={[]} streaming={false} />);
  expect(html).toContain("R$ 1,234");
});
