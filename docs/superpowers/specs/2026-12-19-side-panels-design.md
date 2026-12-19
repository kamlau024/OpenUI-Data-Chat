---
title: OpenUIDataChat — resizable, collapsible side panels and a running answer log
status: approved
date: 2026-12-19
claude_sessions:
  - "2026-12-19 · OpenUI Data Chat · claude://claude.ai/epitaxy/local_b5e116d0-6f63-4bae-b74e-e1508ee75dc7"
---

# Side panels and a running answer log

## Why

Visitors read long answers with dashboards in the middle column, and the side panels have fixed widths. Someone who wants a wider chat or a wider SQL view can't get one. Someone who wants only the chat can't hide the panels. The right panel also loses its place: it shows one answer, so scrolling back through the chat means clicking each answer to see how it was made.

## Goals (from the owner's request)

- Both side panels can be resized by dragging. The widths are saved per browser.
- Both side panels can be collapsed and expanded, with one toggle button each in the UI.
- The right panel ("How this was answered") becomes a running log of every answer's queries, stacked like the chat. It no longer swaps out when a new question is asked.
- Scrolling the chat back to an earlier answer scrolls the right panel to that answer's details.
- **Only the chat drives the right panel.** Scrolling the right panel never moves the chat (owner's decision, 2026-12-19).

## Non-goals

- Mobile and tablet drawers stay as they are. (The right drawer reuses the same panel, so it shows the log too.)
- No resizing for the middle column itself; it takes whatever space is left.
- No syncing of widths across browsers or devices.

## Anti-goals

- The panels must not fight: a scroll in one must never set off a scroll back in the other.
- The right panel must not jump around while a visitor is reading it, unless the chat moved to a different answer.
- No new dependency.

## Approaches

1. **Own drag handles (picked by the owner).** A thin drag bar on each panel's inner edge, pixel widths saved through the app's existing `safeStore` helper, collapse buttons in the header. About 60 lines plus keyboard support we write ourselves.
2. **`react-resizable-panels` (v4.27).** Keyboard resizing, collapsing and saving built in, but a new dependency, a rebuilt layout, and widths that are a share of the window by default, which works against today's fixed pixel widths.

The right-panel log is the same in both: the browser's IntersectionObserver reports which answer is in view in the chat, and the right panel scrolls to that answer's section.

## Design

### Resizing

- A drag bar sits on the inner edge of each panel (the right edge of the chat list, the left edge of the "How this was answered" panel). It's 6px wide to grab, with a 1px line that highlights on hover and while dragging.
- Dragging uses pointer events with pointer capture, so the drag keeps working if the cursor leaves the bar.
- Widths are in pixels and kept within limits *(my call)*:
  - chat list: default 200px (260px on 2xl screens), from 160 to 400px;
  - right panel: default 300px (400px on 2xl screens), from 260 to 640px.
- The middle column always keeps at least 360px *(my call)*. If the window is too narrow, panel widths are trimmed for display, but the saved width doesn't change.
- Keyboard: the bar is a focusable `role="separator"` with `aria-valuenow`, min and max. The arrow keys move it 16px; Home and End jump to min and max.
- Double-clicking the bar resets that panel to its default width *(my call)*.
- Until a visitor resizes a panel, it keeps today's responsive default (wider on 2xl screens). After a resize, the saved width applies at every screen size.

### Collapsing

- The header's two panel buttons (the `PanelLeft` and `PanelRight` icons) become collapse/expand toggles on screens wide enough to show the panel. On narrower screens they keep opening the drawers, as today.
- A collapsed panel takes no space, and its drag bar is hidden. Expanding it restores its last width.
- Each button shows its state with `aria-pressed` and a label ("Hide chats" / "Show chats", "Hide how answers were made" / "Show how answers were made").

### Saving

- One key, `openui-data-chat:v2:panels`, holds `{ left: { width?, collapsed }, right: { width?, collapsed } }`, read and written through `safeStore`.
- Bad or missing data falls back to the defaults. Writes happen when a drag ends or a toggle is clicked, not on every pointer move.

### Running answer log (right panel)

- The panel lists every answer, oldest first. Each section is headed with its question (shortened to one line) and "N of M", followed by that answer's queries (`QueryView`), as the panel shows them today.
- An answer that ran no queries gets its section with "This answer didn't query the data."
- With no answers yet, the panel shows the dataset view, as today.
- **Which section is active:**
  - by default, the newest answer (the panel follows a new answer as it streams);
  - when the visitor clicks an answer in the chat, that answer (today's selection);
  - when the visitor scrolls the chat, the answer nearest the top of the chat viewport, found with an IntersectionObserver on the chat's answer elements.
- When the active answer changes, the right panel smooth-scrolls its section to the top and highlights it. Scrolling the right panel by hand changes nothing else. The panel stays where the visitor put it until the chat's active answer changes again.
- Sending a question sets the active answer back to "follow the newest", as today.

## Constraints

- Next.js 16 / React 19 client components. Widths are read from localStorage after mount, so the first server render uses the defaults.
- Tailwind 4 for styles, lucide icons (already used).
- Tests come first (vitest): the width limits and saved-data parsing, and the choice of which answer is active from the observer's entries. Then a browser check of dragging, keyboard resizing, collapsing, reload persistence and scroll sync.

## Left to the builder

- Hook and file names, and how the chat exposes its answer elements to the observer (a data attribute on each turn is the obvious choice).
- The exact highlight style of the active section, within the existing zinc palette.
