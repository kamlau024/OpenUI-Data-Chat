---
title: Answer check and redo — implementation plan
claude_sessions:
  - "2026-12-19 · OpenUI Data Chat · claude://claude.ai/epitaxy/local_b5e116d0-6f63-4bae-b74e-e1508ee75dc7"
---

# Answer Check and Redo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a finished answer uses data it never wrote or data that is all zeros, the server sends the model back once to query and rewrite, and the browser shows the rewritten answer in place of the first.

**Architecture:** A pure `checkAnswer` (server) parses the finished text with the generated spec. The chat route composes one UI message stream from up to two `streamText` calls with `createUIMessageStream`: the first answer, and, if the check fails and at least two steps remain, a redo whose messages are the first call's plus a note naming what failed. The browser already shows an answer's latest step text, so the redo replaces the first answer.

**Tech Stack:** Next.js 16 route handler, AI SDK 6.0.346 (`streamText`, `createUIMessageStream`), `@openuidev/lang-core` `createParser`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-19-answer-check-design.md`

## Global Constraints

- Work on branch `fix/dashboard-retries`, PR #8. Never push to main.
- Tests first; watch each fail. `pnpm vitest run` without `.env.local` loaded.
- At most one redo. A redo starts only when at least two steps remain within `MAX_TOOL_STEPS` (6), counting steps across both calls.
- Answers keep streaming live; nothing is held back.
- Live checks use a production build on port 3100.

## Review Focus

1. Text part ids from the second call colliding with the first's (both may start at the same id), so the redo's text is appended to the first answer instead of replacing it: every chunk id from the redo stream is prefixed (`redo-`). Test in Task 2.
2. The visitor presses Stop during the redo: the abort signal reaches the redo call too, and the trace finishes as `stopped`. Test in Task 2.
3. A redo query fails: the retry rule (`planStep`) still applies inside the redo, with the step number counted from the start of the reply, so the redo's last allowed step still writes. Test in Task 2.
4. A prose answer (plain sentences, `isProseAnswer`) or an answer with no data statements is never sent back. Test in Task 1.
5. A reloaded chat after a redo shows only the redo's answer, and the right panel lists the queries of both rounds under one prompt. Test in Task 3.

---

### Task 1: The check

**Files:**
- Create: `lib/ai/answer-check.ts`
- Test: `tests/ai/answer-check.test.ts`

**Interfaces:**
- Consumes: `reattachOrphans(content, unresolved, orphaned)` from `lib/client/missing-data.ts`; `isProseAnswer` from `lib/client/prose.ts`; `spec.json` via `createParser(spec.schema, spec.root)`.
- Produces: `type AnswerCheck = { ok: true } | { ok: false; problems: string[] }` and `checkAnswer(content: string): AnswerCheck`. Each problem names the statement and why: `"trendRows: every value is 0"`, `"salesRows: used but never written"`.

- [ ] **Step 1: Write the failing tests** in `tests/ai/answer-check.test.ts`:
  - `passes an answer whose data is real`: a Col with a Chart over `rows = [{"month":"2017-01","São Paulo":13246.67}]` → `{ ok: true }`.
  - `fails data that is all zeros`: `trendRows = [{"month":"2017-01","SP health & beauty":0,"RJ health & beauty":0},{"month":"2017-02","SP health & beauty":0,"RJ health & beauty":0}]` used by a Chart → `problems` equals `["trendRows: every value is 0"]`.
  - `counts "R$ 0" as zero and dashes as empty`: `trendTable = [["2017-01","R$ 0","—"],["2017-02","R$ 0","—"]]` → fails with `"trendTable: every value is 0"`.
  - `passes data with some zeros`: one row 0, one row 1200 → ok.
  - `fails data used but never written`: a Table over `salesRows`, no `salesRows` statement → `["salesRows: used but never written"]`.
  - `does not fail names the browser's repair puts back`: root lists `stateTrendCard`, only `stateTrendChart` written → ok.
  - `never sends back a prose answer or one with no data`: plain sentences → ok; `root = Col([t])\nt = Text("Hi")` → ok.
- [ ] **Step 2: Run** `pnpm vitest run tests/ai/answer-check.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `checkAnswer`.** Parse once; run `reattachOrphans`, parse again; unresolved names give "used but never written". A data statement is one whose expression is an array literal (`name = [`); collect its number-like cells (numbers, and strings matching `/^R\$\s?[\d.,]+$/` read as their number); dashes, `null`, `""` are empty; it fails when it has at least one number-like cell and all of them are 0.
- [ ] **Step 4: Run** the same command. Expected: PASS (7 tests).
- [ ] **Step 5: Commit** `feat(answers): check a finished answer for data never written or all zeros`.

### Task 2: The redo in the chat route

**Files:**
- Create: `lib/ai/redo.ts`
- Modify: `app/api/chat/route.ts` (the `answer()` call and the response)
- Test: `tests/ai/redo.test.ts`, `tests/api/chat.test.ts`

**Interfaces:**
- Consumes: `checkAnswer` (Task 1); `planStep(options, maxSteps)` from `lib/ai/steps.ts`.
- Produces:
  - `redoNote(problems: string[]): string`: the note added as a user message. It names each problem, says the data exists and must be queried in this turn, and says to write the whole answer again.
  - `shouldRedo({ stepsUsed, maxSteps, check }: { stepsUsed: number; maxSteps: number; check: AnswerCheck }): boolean`: true when `!check.ok` and `maxSteps - stepsUsed >= 2`.
  - `prefixIds(stream: ReadableStream<UIMessageChunk>, prefix: string): ReadableStream<UIMessageChunk>`: prefixes `id` on text and reasoning chunks so the redo's parts never share an id with the first answer's.

- [ ] **Step 1: Write the failing unit tests** in `tests/ai/redo.test.ts`:
  - `shouldRedo` is false when the check passes; true when it fails with 2 used of 6; false with 5 used of 6.
  - `redoNote(["trendRows: every value is 0"])` contains `trendRows: every value is 0`, `run_query` and `whole answer`.
  - `prefixIds` turns `{type:"text-start", id:"0"}` into `id:"redo-0"` and leaves `tool-input-start` chunks unchanged.
- [ ] **Step 2: Write the failing route tests** in `tests/api/chat.test.ts`, with `streamText` mocked to return `{ toUIMessageStream, response, steps, text }` stand-ins:
  - `runs one call when the answer passes the check`: `streamText` called once.
  - `redoes once when the answer fails the check`: first call's text has all-zero data → `streamText` called twice; the second call's `messages` ends with a user message containing `every value is 0`; its `prepareStep({ stepNumber: 0, steps: [] })` maps to the reply-wide step number (first call used 2 steps → behaves as step 2), so at reply step 5 it returns `{ toolChoice: "none" }`.
  - `doesn't redo when fewer than two steps are left`: first call used 5 steps → called once.
  - `passes the abort signal to the redo`: the second call's `abortSignal` is the request's signal.
- [ ] **Step 3: Run** `pnpm vitest run tests/ai/redo.test.ts tests/api/chat.test.ts`. Expected: new tests FAIL.
- [ ] **Step 4: Implement `lib/ai/redo.ts`**, then change the route: build the response with `createUIMessageStream({ execute })`. In `execute`, merge the first call's `toUIMessageStream({ sendFinish: false })`, await its `steps` and `response`, run `checkAnswer` on the last step's text, and if `shouldRedo`, start the second `streamText` with `messages: [...modelMessages, ...response.messages, { role: "user", content: redoNote(problems) }]`, the same tools, `stopWhen: stepCountIs(maxSteps - stepsUsed)`, `prepareStep: (o) => planStep({ ...o, stepNumber: o.stepNumber + stepsUsed, steps: [...firstSteps, ...o.steps] }, maxSteps)`, and merge `prefixIds(second.toUIMessageStream({ sendStart: false }), "redo-")`. Otherwise write a `finish` chunk. Keep `onStepFinish`, `onChunk`, `onAbort` and `onError` collecting steps from both calls; return `createUIMessageStreamResponse({ stream, headers })` with the existing error message.
- [ ] **Step 5: Run** the same command. Expected: PASS. Then `pnpm exec tsc --noEmit`. Expected: no output.
- [ ] **Step 6: Commit** `feat(answers): redo an answer once when the check fails`.

### Task 3: The browser and the trace

**Files:**
- Modify: `lib/observability/trace-answer.ts` (the `finish` payload), `app/api/chat/route.ts` (pass it)
- Test: `tests/client/chat-view.test.ts`, `tests/observability/` (the existing trace test file)

**Interfaces:**
- Consumes: Task 2's route.
- Produces: `finish(a: { answer; outputs; outcome; cutOff?; redo?: string[] })`, where `redo` lists the problems that triggered a redo; it's recorded on the trace's metadata.

- [ ] **Step 1: Write the failing tests:**
  - `chat-view`: `groups a redone reply into one answer showing the redo's text`: messages user → assistant(tool calls) → tool → assistant(text A) → assistant(tool calls) → tool → assistant(text B) gives one answer with `content` B and both rounds' queries.
  - Trace: `records why an answer was redone`: `finish({ …, redo: ["trendRows: every value is 0"] })` puts it on the trace metadata.
- [ ] **Step 2: Run** them. Expected: the trace test FAILS. The chat-view test may already pass; if so, keep it as a guard and note it in the ledger.
- [ ] **Step 3: Implement** the `redo` field and pass it from the route when a redo ran.
- [ ] **Step 4: Run** the full suite `pnpm vitest run`, `pnpm exec tsc --noEmit` and `pnpm lint`. Expected: all pass.
- [ ] **Step 5: Commit** `feat(answers): record redone answers on the trace`.

### Task 4: Live check

- [ ] **Step 1:** `NEXT_PUBLIC_APP_VERSION=dev-check pnpm build`, start the `prod` launch config on port 3100, and send the dashboard prompt from the spec. Expected: an answer with real data. If the first answer fails the check, the browser shows the redo replacing it, and the trace has `redo`.
- [ ] **Step 2:** Force a failure without the model by unit test only (Task 2 covers it). In the browser, check there are no console errors, and that a reloaded chat shows only the final answer.
- [ ] **Step 3:** Update the PR #8 description with the change and test results.
