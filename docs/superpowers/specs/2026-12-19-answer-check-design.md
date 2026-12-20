---
title: Check each answer, and redo it with real data if it fails
status: approved
claude_sessions:
  - "2026-12-19 · OpenUI Data Chat · claude://claude.ai/epitaxy/local_b5e116d0-6f63-4bae-b74e-e1508ee75dc7"
---

# Check each answer, and redo it with real data if it fails

## Why

With the prompt "build me a comprehensive dashboard to show the sales performance vs review performance of different product categories in different states over time", the model drew a trend widget whose data it never queried: every value was written as 0. The data exists (São Paulo health & beauty ran from R$ 3,079 in January 2017 to R$ 49,677 in August 2018). Hiding the widget would stop the fake chart but still lose a trend the data can answer. The owner wants the server to catch this and have the model query and rewrite, so the visitor ends up with the real dashboard.

## Goals

- When a finished answer fails the check, the model is sent back once, with a note naming what failed, to query and rewrite.
- Answers keep drawing live as they're written (owner's choice).
- The corrected answer replaces the first one in the same reply, and only it is kept: in the chat, saved chats, the right panel's log, Langfuse and follow-up suggestions.

## Non-goals

- Checking that every number in an answer came from a query (a grounding check). Made-up numbers that aren't zero stay out of scope.
- More than one redo.

## Anti-goals

- A loop that keeps redoing answers, or a redo that runs past the step limit.
- A visitor left with no answer because the redo failed or was cut off.

## Approaches (owner picked A)

- **A. Draw live, redraw if the check fails.** The first answer streams as now; on a failed check the server runs one more round and the new answer replaces it. Cost: in the rare bad case the visitor briefly sees the bad version, and the reply takes about 15–25s longer.
- **B. Hold each answer until it's checked.** No bad version is ever shown, but every answer loses live drawing and the visitor waits on a loader. Rejected: live drawing is much of what makes the demo feel fast.

## Design

**The check** (server, after the answer's last step; a pure function, tested without the model). An answer fails when either holds, after the same repair the browser applies (`reattachOrphans`):

1. It uses data it never wrote (the parser's `unresolved`).
2. A data statement holds only zeros or empty values: every number is 0, every money string is "R$ 0", and dashes, nulls and empty strings count as empty, with at least one number-like cell.

The check returns the failing names and why, e.g. `trendRows: every value is 0`.

**The redo** (server). The AI SDK ends its loop after a text-only step, so the redo is a second `streamText` call:

- Its messages are the first call's messages and response, plus a note: what failed, that the data exists and must be queried this turn, and that the whole answer must be written again.
- It may query, then must write (the same rules as now: retry after a failed query, the last step writes the answer).
- Both calls are merged into one UI message stream (`createUIMessageStream`), so the browser sees one reply: the first answer's steps, then the redo's queries and new answer as further steps.
- The total step count across both calls stays within `MAX_TOOL_STEPS` (6). A redo starts only when at least two steps are left (one to query, one to write). Otherwise the first answer stands, and the browser's hiding fixes apply.
- At most one redo. If the redo fails the check too, it stands as written.

**The browser.** The answer already shows the latest step's text (`groupAnswers`), so the redo's answer replaces the first as soon as it starts streaming. While the redo runs, the first answer stays on screen and its new queries show as running. No new browser code is needed beyond what the merged stream requires, which the plan confirms.

**Observability.** The Langfuse trace records the final answer (already the last step with text), plus whether a redo ran and why, so a failed check can be counted.

## Constraints

- Every change goes in PR #8, with tests written first.
- `pnpm vitest run` runs without `.env.local`; live runs use a production build on port 3100.

## Left to the builder

- Exact wording of the redo note.
- How the merged stream signals the second call's start (a new step, so the browser treats it as a further assistant step).
