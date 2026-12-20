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
