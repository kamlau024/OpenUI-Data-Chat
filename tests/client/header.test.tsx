import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { Header } from "@/components/chat/header";

vi.mock("@/components/chat/logo", () => ({ Logo: () => null })); // Vitest can't load its SVG the way Next.js does

afterEach(() => vi.unstubAllEnvs());
const textOf = (html: string) => html.replace(/<[^>]+>/g, "");

it("shows the version under the title", () => {
  vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "v1.0.0.40");
  expect(textOf(renderToStaticMarkup(<Header />))).toContain("OpenUIDataChatv1.0.0.40");
});

it("captions the dataset link, outside the link itself", () => {
  const html = renderToStaticMarkup(<Header />);
  expect(textOf(html)).toContain("Kaggle dataset: Olist · 99,441 orders");
  expect(html).toMatch(/>Olist · 99,441 orders · 2016–2018<\/a>/);
});

it("offers the chart-style switch, with Recharts chosen", () => {
  const html = renderToStaticMarkup(<Header />);
  expect(textOf(html)).toContain("RechartsOpenUI");
  expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  expect(html).toMatch(/aria-pressed="true"[^>]*>Recharts</);
});

it("labels the panel toggles by their state", () => {
  const html = renderToStaticMarkup(<Header panels={{ left: true, right: false }} />);
  expect(html).toMatch(/<button[^>]*aria-label="Hide chats"[^>]*aria-pressed="true"/);
  expect(html).toMatch(/<button[^>]*aria-label="Show how answers were made"[^>]*aria-pressed="false"/);
});

it("shows both panel toggles on every screen size", () => {
  const html = renderToStaticMarkup(<Header panels={{ left: true, right: true }} />);
  const toggles = html.match(/<button[^>]*aria-label="Hide (chats|how answers were made)"[^>]*>/g) ?? [];
  expect(toggles).toHaveLength(2);
  for (const t of toggles) expect(t).not.toMatch(/\b(md|lg):hidden\b/);
});
