import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ResizeHandle } from "@/components/chat/resize-handle";

const noop = () => {};

it("is a focusable separator that reports its width and limits", () => {
  const html = renderToStaticMarkup(
    <ResizeHandle label="Resize how answers were made" onCommit={noop} onReset={noop} onResize={noop} side="right" width={300} />
  );
  expect(html).toContain('role="separator"');
  expect(html).toContain('aria-orientation="vertical"');
  expect(html).toContain('aria-label="Resize how answers were made"');
  expect(html).toContain('aria-valuenow="300"');
  expect(html).toContain('aria-valuemin="260"');
  expect(html).toContain('aria-valuemax="640"');
  expect(html).toContain('tabindex="0"');
});
