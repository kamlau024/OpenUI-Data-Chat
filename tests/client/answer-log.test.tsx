import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AnswerLog } from "@/components/inspect/answer-log";
import type { QueryActivity } from "@/lib/client/chat-view";

vi.mock("@/components/inspect/query-view", () => ({ QueryView: ({ query }: { query: QueryActivity }) => <p>query {query.id}</p> }));

const textOf = (html: string) => html.replace(/<[^>]+>/g, "").replaceAll("&#x27;", "'");
const activeIds = (html: string) => [...html.matchAll(/<section[^>]*>/g)].map((m) => m[0]).filter((t) => t.includes('data-active="true"')).map((t) => t.match(/data-answer-id="([^"]+)"/)?.[1]);
const q = (id: string): QueryActivity => ({ id, status: "complete", sql: "select 1", purpose: "", view: null });
const entries = [
  { id: "a1", question: "Top states by revenue", queries: [q("q1")] },
  { id: "a2", question: "And by orders?", queries: [] },
];

it("lists every answer under its question, oldest first", () => {
  const text = textOf(renderToStaticMarkup(<AnswerLog activeId={null} entries={entries} />));
  expect(text.indexOf("Top states by revenue")).toBeLessThan(text.indexOf("And by orders?"));
  expect(text).toContain("1 of 2");
  expect(text).toContain("2 of 2");
  expect(text).toContain("query q1");
  expect(text).toContain("This answer didn't query the data.");
});

it("marks the newest answer active when none is chosen", () => {
  const html = renderToStaticMarkup(<AnswerLog activeId={null} entries={entries} />);
  expect(activeIds(html)).toEqual(["a2"]);
});

it("marks the chosen answer active", () => {
  const html = renderToStaticMarkup(<AnswerLog activeId="a1" entries={entries} />);
  expect(activeIds(html)).toEqual(["a1"]);
});

it("falls back to the newest answer when the chosen one is gone", () => {
  expect(activeIds(renderToStaticMarkup(<AnswerLog activeId="deleted" entries={entries} />))).toEqual(["a2"]);
});
