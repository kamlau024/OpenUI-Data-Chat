---
title: Side panels and running answer log — implementation plan
date: 2026-12-19
claude_sessions:
  - "2026-12-19 · OpenUI Data Chat · claude://claude.ai/epitaxy/local_b5e116d0-6f63-4bae-b74e-e1508ee75dc7"
---

# Side Panels Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Resizable, collapsible side panels with widths saved per browser, and a right panel that lists every answer's queries and follows the chat's scroll.

**Architecture:** Pure logic (limits, parsing, fitting, keyboard steps, which answer is in view) lives in `lib/client/` and is unit-tested. A `usePanels` hook and a `ResizeHandle` component wire it into `AppShell`. The chat reports the answer in view through a new `onViewAnswer` prop; a second selection field, `activeId`, drives the right panel's `AnswerLog`.

**Tech Stack:** Next.js 16.4 / React 19.2 client components, Tailwind 4, lucide-react, Vitest (node environment, `renderToStaticMarkup` for markup tests).

**Spec:** `docs/superpowers/specs/2026-12-19-side-panels-design.md`

## Global Constraints

- No new dependency.
- Widths in pixels. Chat list: default 200px (260px at 2xl), 160–400px. Right panel: default 300px (400px at 2xl), 260–640px.
- The middle column keeps at least 360px; display widths are trimmed, saved widths are not.
- Keyboard: `role="separator"`, arrows move 16px, Home/End jump to min/max. Double-click resets to default.
- One storage key, `openui-data-chat:v2:panels`, through `safeStore`; written on drag end or toggle, never on pointer move.
- Only the chat drives the right panel. Scrolling the right panel never moves the chat.
- Mobile drawers unchanged in behaviour.
- Run `pnpm vitest run` without `.env.local` loaded.

## Review Focus

1. **A new question is sent while an earlier answer is in view.** The chat pins the new question to the top, so every older answer scrolls out of view. The panel must follow the new answer and must not flash back to the previous one. → Task 2 test "nothing in view keeps the current answer".
2. **Saved data from a broken or older build** (non-JSON, negative or huge widths, strings): the app still loads with defaults, or with clamped widths. → Task 1 tests.
3. **A window narrower than both saved panels plus 360px** (e.g. 1100px wide, with 400px and 640px saved): the middle column keeps 360px, and reloading at a wider window brings back the saved widths. → Task 1 `fitWidths` tests.
4. **The newest answer is in view:** the panel keeps following new answers instead of locking onto that one. → Task 2 test "the latest answer in view means follow the newest".
5. **A drag past the limit, then release:** the saved width is the clamped one. → Task 3 keyboard/clamp test, plus the browser check in Task 6.

---

### Task 1: Panel limits, saved state and fitting

**Files:**
- Create: `lib/client/panels.ts`
- Test: `tests/client/panels.test.ts`

**Interfaces:**
- Produces:
  - `type PanelSide = "left" | "right"`
  - `type PanelState = { width?: number; collapsed: boolean }`
  - `type Panels = Record<PanelSide, PanelState>`
  - `const PANEL_LIMITS: Record<PanelSide, { min: number; max: number; breakpoint: number; defaults: { base: number; wide: number } }>`. Left: `{ min: 160, max: 400, breakpoint: 768, defaults: { base: 200, wide: 260 } }`. Right: `{ min: 260, max: 640, breakpoint: 1024, defaults: { base: 300, wide: 400 } }`. Wide applies from 1536px, Tailwind's 2xl.
  - `const MIN_MIDDLE = 360`
  - `clampWidth(side: PanelSide, px: number): number`, rounded to an integer
  - `defaultWidth(side: PanelSide, windowWidth: number): number`
  - `parsePanels(raw: string | null): Panels`
  - `fitWidths(widths: { left: number; right: number }, windowWidth: number): { left: number; right: number }`. Each width is the panel's on-screen width (0 when collapsed, or when below its breakpoint).
  - `createPanelStore(store: KeyValueStore): { get(): Panels; set(p: Panels): void }`, using the key `${STORAGE_PREFIX}:panels`

- [ ] **Step 1: Write the failing tests**

```ts
// clampWidth
expect(clampWidth("left", 100)).toBe(160);
expect(clampWidth("left", 999)).toBe(400);
expect(clampWidth("right", 300.6)).toBe(301);
// defaultWidth
expect(defaultWidth("left", 1280)).toBe(200);
expect(defaultWidth("right", 1600)).toBe(400);
// parsePanels
const closed = { left: { collapsed: false }, right: { collapsed: false } };
expect(parsePanels(null)).toEqual(closed);
expect(parsePanels("not json")).toEqual(closed);
expect(parsePanels('{"left":{"width":"wide"},"right":7}')).toEqual(closed);
expect(parsePanels('{"left":{"width":20,"collapsed":true},"right":{"width":5000}}'))
  .toEqual({ left: { width: 160, collapsed: true }, right: { width: 640, collapsed: false } });
// fitWidths
expect(fitWidths({ left: 200, right: 300 }, 1280)).toEqual({ left: 200, right: 300 });
expect(fitWidths({ left: 400, right: 640 }, 1100)).toEqual({ left: 400, right: 340 }); // right trimmed first, middle keeps 360
expect(fitWidths({ left: 400, right: 640 }, 900)).toEqual({ left: 280, right: 260 });  // right at its min, then left
expect(fitWidths({ left: 400, right: 0 }, 700)).toEqual({ left: 340, right: 0 });     // right panel hidden at this width
expect(fitWidths({ left: 400, right: 0 }, 400)).toEqual({ left: 160, right: 0 });     // never below a min
// createPanelStore: round trip through a memory store under "openui-data-chat:v2:panels";
// a store whose getItem/setItem throw still returns defaults and keeps the last set() in memory.
```

The trimming rule: take the overflow from the right panel down to its min, then from the left panel down to its min. Never go below a min; past that point the middle column gets narrower.

- [ ] **Step 2: Run to watch them fail**

Run: `pnpm vitest run tests/client/panels.test.ts`
Expected: FAIL (cannot resolve `@/lib/client/panels`).

- [ ] **Step 3: Implement `lib/client/panels.ts`**

Follow the `lib/client/chart-style.ts` pattern for the store: an in-memory copy, and storage errors swallowed.

- [ ] **Step 4: Run to watch them pass**

Run: `pnpm vitest run tests/client/panels.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit** `feat(panels): width limits, saved state and fitting`

### Task 2: Which answer is in view

**Files:**
- Create: `lib/client/answer-in-view.ts`
- Test: `tests/client/answer-in-view.test.ts`

**Interfaces:**
- Produces:
  - `type AnswerBox = { id: string; top: number; bottom: number }`. Values are relative to the chat viewport's top edge, in pixels.
  - `answerInView(boxes: AnswerBox[], line: number): string | null`. The caller passes the boxes that intersect the viewport; the function also drops any with `bottom <= 0`. It returns the last box whose `top <= line`, else the first box, else `null`.
  - `nextActive(inView: string | null, latestId: string | null, current: string | null): string | null | undefined`. Returns `undefined` to mean "no change": when `inView` is `null`, or when it equals the current active id. Returns `null` (follow the newest) when `inView === latestId`. Otherwise returns `inView`.

- [ ] **Step 1: Write the failing tests**

```ts
const boxes = [{ id: "a", top: -300, bottom: 40 }, { id: "b", top: 60, bottom: 500 }, { id: "c", top: 520, bottom: 900 }];
it("picks the last answer that starts above the reading line", () => expect(answerInView(boxes, 240)).toBe("b"));
it("picks the first visible answer when none starts above the line", () => expect(answerInView([{ id: "c", top: 520, bottom: 900 }], 240)).toBe("c"));
it("ignores answers scrolled fully above the viewport", () => expect(answerInView([{ id: "a", top: -500, bottom: -10 }], 240)).toBeNull());
it("nothing in view keeps the current answer", () => expect(nextActive(null, "c", "a")).toBeUndefined());
it("the latest answer in view means follow the newest", () => expect(nextActive("c", "c", "a")).toBeNull());
it("an older answer in view becomes active", () => expect(nextActive("a", "c", null)).toBe("a"));
it("the same answer again changes nothing", () => expect(nextActive("a", "c", "a")).toBeUndefined());
```

- [ ] **Step 2: Run to watch them fail.** `pnpm vitest run tests/client/answer-in-view.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement `lib/client/answer-in-view.ts`.**
- [ ] **Step 4: Run to watch them pass.** Same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(panels): pick the answer in view`

### Task 3: Resize handle and keyboard steps

**Files:**
- Modify: `lib/client/panels.ts` (add `keyStep`)
- Create: `components/chat/resize-handle.tsx`
- Test: `tests/client/panels.test.ts`, `tests/client/resize-handle.test.tsx`

**Interfaces:**
- Consumes: `PanelSide`, `PANEL_LIMITS`, `clampWidth` (Task 1).
- Produces:
  - `keyStep(side: PanelSide, width: number, key: string): number | null`. Arrow keys move 16px: for `left`, ArrowRight grows the panel; for `right`, ArrowLeft grows it. Home returns the min and End the max; any other key returns `null`. The result is clamped.
  - `ResizeHandle(props: { side: PanelSide; width: number; label: string; onResize(px: number): void; onCommit(px: number): void; onReset(): void })`. It renders a 6px-wide `role="separator"` element with `aria-orientation="vertical"`, `aria-valuenow`, `aria-valuemin`, `aria-valuemax`, `aria-label={label}` and `tabIndex={0}`, plus a 1px line that turns indigo on hover, focus and drag.
    - Pointer handling: on pointer down, capture the pointer and record the start x and width. On move, call `onResize(clampWidth(side, start ± dx))` (`+dx` for left, `−dx` for right). On up, call `onCommit` with the last width.
    - Keys go through `keyStep` and call both `onResize` and `onCommit`. Double-click calls `onReset`.

- [ ] **Step 1: Write the failing tests**

```ts
expect(keyStep("left", 200, "ArrowRight")).toBe(216);
expect(keyStep("right", 300, "ArrowLeft")).toBe(316);
expect(keyStep("right", 270, "ArrowRight")).toBe(260); // clamped at min
expect(keyStep("left", 200, "Home")).toBe(160);
expect(keyStep("left", 200, "End")).toBe(400);
expect(keyStep("left", 200, "a")).toBeNull();
// resize-handle.test.tsx (renderToStaticMarkup)
const html = renderToStaticMarkup(<ResizeHandle side="right" width={300} label="Resize how answers were made" onResize={noop} onCommit={noop} onReset={noop} />);
expect(html).toContain('role="separator"');
expect(html).toContain('aria-valuenow="300"');
expect(html).toContain('aria-valuemin="260"');
expect(html).toContain('aria-valuemax="640"');
expect(html).toContain('tabindex="0"');
```

- [ ] **Step 2: Run to watch them fail.** `pnpm vitest run tests/client/panels.test.ts tests/client/resize-handle.test.tsx`. Expected: FAIL (`keyStep` and the component are missing).
- [ ] **Step 3: Implement `keyStep` and `ResizeHandle`.**
- [ ] **Step 4: Run to watch them pass.** Same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(panels): drag and keyboard resize handle`

### Task 4: Panels in the layout, with header toggles

**Files:**
- Create: `components/chat/use-panels.ts`
- Modify: `components/chat/app-shell.tsx:28-66`, `components/chat/header.tsx:20-58`
- Test: `tests/client/header.test.tsx`

**Interfaces:**
- Consumes: everything from Task 1, and `ResizeHandle` (Task 3).
- Produces:
  - `usePanels(store: KeyValueStore)` returns:
    - `windowWidth: number`;
    - `shown: Record<PanelSide, boolean>`, which is `!collapsed && windowWidth >= breakpoint`;
    - `width: Record<PanelSide, number>`, the fitted on-screen width;
    - `saved: Panels`;
    - `resize(side, px)`, which updates state only;
    - `commit(side, px)`, which updates state and saves;
    - `reset(side)`, which removes the saved width and saves;
    - `toggle(side)`, which flips `collapsed` and saves.

    Initial state comes from `createPanelStore(store).get()` synchronously. That's safe because `AppShell` renders client-only (`app-client.tsx` uses `ssr: false`). The hook keeps `windowWidth` in sync with a `resize` listener.
  - `Header` gains `panels?: Record<PanelSide, boolean>` (shown state). Both panel buttons always render. Labels: left `shown ? "Hide chats" : "Show chats"`; right `shown ? "Hide how answers were made" : "Show how answers were made"`. `aria-pressed={shown}` is present only when `panels` is passed. The existing `onToggleSidebar` and `onToggleInspect` callbacks are kept.

**Ruling (spec deviation):** the spec says widths are read after mount, with defaults on the first render. `AppShell` is client-only, so the saved state is read before the first paint and nothing snaps. Cost if wrong: none; the spec's concern doesn't apply.

- [ ] **Step 1: Write the failing header tests**

```tsx
it("labels the panel toggles by their state", () => {
  const html = renderToStaticMarkup(<Header panels={{ left: true, right: false }} />);
  expect(html).toContain('aria-label="Hide chats"');
  expect(html).toContain('aria-label="Show how answers were made"');
  expect(html).toMatch(/aria-label="Hide chats"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*aria-label="Hide chats"/);
});
it("shows both toggles on every screen size", () => {
  const html = renderToStaticMarkup(<Header panels={{ left: true, right: true }} />);
  expect(html).not.toMatch(/md:hidden[^"]*"[^>]*aria-label="Hide chats"/);
});
```

Update the existing test "offers the chart-style switch…": it counts `aria-pressed="true"` and expects 1. It renders `<Header />` without `panels`, so it stays at 1. Check it still passes.

- [ ] **Step 2: Run to watch them fail.** `pnpm vitest run tests/client/header.test.tsx`. Expected: the two new tests FAIL.
- [ ] **Step 3: Implement `usePanels` and update `Header` and `AppShell`.**
  - In `AppShell`, each `<aside>` keeps its breakpoint classes (`hidden md:block` and `hidden lg:block`). Add the `hidden!` class when `collapsed`.
  - When `saved[side].width` is set, the aside gets `style={{ width: width[side] }}` and drops its `w-[…] 2xl:w-[…]` classes. Otherwise it keeps them.
  - Each aside becomes `relative`, with a `ResizeHandle` absolutely positioned on its inner edge.
  - The header buttons call `panels.shown`-aware handlers. When `windowWidth >= breakpoint`, they call `toggle(side)`; otherwise they open the drawer, as today.
- [ ] **Step 4: Run the suite.** `pnpm vitest run`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(panels): resizable, collapsible side panels`

### Task 5: Running answer log driven by the chat

**Files:**
- Modify: `components/chat/selection.tsx`, `components/chat/app-shell.tsx`, `components/chat/thread-view.tsx:33-40,99`, `components/kokonutui/ai-chat.tsx` (the `AIChatProps`, the viewport `onScroll`, `Reply` root `data-answer-id`), `components/inspect/inspect-panel.tsx`
- Create: `components/inspect/answer-log.tsx`
- Test: `tests/client/answer-log.test.tsx`

**Interfaces:**
- Consumes: `answerInView`, `nextActive` (Task 2); `groupAnswers` and `questionBefore` from `lib/client/chat-view.ts`.
- Produces:
  - `Selection` becomes `{ selectedId: string | null; select(id: string | null): void; activeId: string | null; view(id: string | null): void }`. `select` sets both `selectedId` and `activeId`; `view` sets only `activeId`.
  - `AIChat` gains `onViewAnswer?: (boxes: AnswerBox[], viewportHeight: number) => void`, called from the viewport's scroll handler at most once per animation frame. Its boxes come from each `[data-answer-id]` element inside the content that intersects the viewport, measured with `getBoundingClientRect` minus the viewport's top.
  - `ThreadView` handles it: `const next = nextActive(answerInView(boxes, viewportHeight * 0.4), latestAnswer, activeId); if (next !== undefined) view(next);`
  - `AnswerLog(props: { entries: { id: string; question: string; queries: QueryActivity[] }[]; activeId: string | null })`. It renders one `<section data-answer-id>` per entry:
    - a header with the question (`truncate`, one line) and `"{i+1} of {n}"`;
    - then the queries through `QueryView`, or "This answer didn't query the data." when there are none.

    The active section (`activeId ?? last id`) gets `data-active="true"` and a highlight in the zinc/indigo palette. On a change of the active id, scroll that section into view with `scrollIntoView({ block: "start", behavior })`, smooth unless the visitor prefers reduced motion. Don't scroll on other re-renders, such as streaming.
  - `InspectPanel` keeps its empty state (the dataset). Otherwise it renders the "How this was answered" label and `AnswerLog`. The footer hint becomes "Scroll the chat or click an answer to follow its queries."

- [ ] **Step 1: Write the failing tests** (`renderToStaticMarkup`; mock `QueryView` to render the query id)

```tsx
const entries = [
  { id: "a1", question: "Top states by revenue", queries: [q("q1")] },
  { id: "a2", question: "And by orders?", queries: [] },
];
it("lists every answer under its question, oldest first", () => {
  const text = textOf(renderToStaticMarkup(<AnswerLog activeId={null} entries={entries} />));
  expect(text.indexOf("Top states by revenue")).toBeLessThan(text.indexOf("And by orders?"));
  expect(text).toContain("1 of 2");
  expect(text).toContain("2 of 2");
  expect(text).toContain("This answer didn't query the data.");
});
it("marks the newest answer active when none is chosen", () => {
  expect(renderToStaticMarkup(<AnswerLog activeId={null} entries={entries} />)).toMatch(/data-answer-id="a2"[^>]*data-active="true"/);
});
it("marks the chosen answer active", () => {
  expect(renderToStaticMarkup(<AnswerLog activeId="a1" entries={entries} />)).toMatch(/data-answer-id="a1"[^>]*data-active="true"/);
});
```

- [ ] **Step 2: Run to watch them fail.** `pnpm vitest run tests/client/answer-log.test.tsx`. Expected: FAIL (module missing).
- [ ] **Step 3: Implement** the selection change, the `AIChat` scroll reporting, the `ThreadView` handler, `AnswerLog` and `InspectPanel`. `send()` keeps calling `select(null)`.
- [ ] **Step 4: Run the suite, type check and lint.** `pnpm vitest run && pnpm exec tsc --noEmit && pnpm lint`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(panels): running answer log that follows the chat`

### Task 6: Browser check, PR, README and media

**Files:**
- Modify: `README.md`, `docs/screenshot.png`, `docs/demo.gif`

- [ ] **Step 1: Browser check on a production build** (`pnpm build && pnpm exec next start -p 3100`). Check each of these:
  - Drag both handles. Past the limits, the widths stop at 160/400 and 260/640.
  - Reload: the widths are kept.
  - Arrow keys, Home and End on a focused handle.
  - Double-click resets the width.
  - Both header toggles hide and show their panels, and the state survives a reload.
  - At 1100px wide with 400 and 640 saved, the middle column is at least 360px.
  - Ask three questions, then scroll the chat up: the right panel moves to each answer's section.
  - Scroll the right panel: the chat doesn't move.
  - Send a new question: the panel follows the new answer with no flash back (Review Focus 1).
  - At 375px wide, the drawers open as before.
  - No console errors.

  Expected: every item behaves as described. A failure goes back to the owning task, using systematic-debugging.
- [ ] **Step 2: Open the PR** with a summary and test results; note its number N.
- [ ] **Step 3: README and media for v1.0.0.N,** following `CLAUDE.md` "Every deploy updates the README and the screenshots":
  - add a "What's new" section and rename the previous heading to `## v1.0.0.6`;
  - add the new paths to the path table;
  - record the screenshot and GIF with `NEXT_PUBLIC_APP_VERSION=v1.0.0.N`, and look at both before committing.
- [ ] **Step 4: Commit and push** `docs: v1.0.0.N release notes and media`. Then update the PR description to say the media match v1.0.0.N.
