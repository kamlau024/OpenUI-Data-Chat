import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AnswerBody } from "@/components/chat/answer-body";

it("shows an answer written as plain sentences instead of leaving it blank", () => {
  const html = renderToStaticMarkup(
    <AnswerBody content="Monthly sales rose strongly through 2018, with São Paulo leading every month." queries={[]} streaming={false} />,
  );
  expect(html).toContain("São Paulo leading every month.");
});
