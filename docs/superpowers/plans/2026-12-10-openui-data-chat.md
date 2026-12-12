---
title: OpenUI Data Chat — implementation plan
status: draft
date: 2026-12-10
claude_sessions:
  - "2026-12-10 · CSV data chat app with OpenUI · claude://claude.ai/epitaxy/local_b5e116d0-6f63-4bae-b74e-e1508ee75dc7"
---

# OpenUI Data Chat Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Next.js app where visitors chat with the Superstore sales data and get streamed OpenUI charts and tables, each with the SQL behind it, deployed publicly on Vercel.

**Architecture:** The browser runs a custom Kokonut-styled shell over OpenUI's headless chat store and renderer. `POST /api/chat` runs Vercel AI SDK `streamText` against OpenAI with one `run_query` tool. SQL passes a query guard and then a swappable `DataSource`, which is DuckDB in-memory, loaded from a committed Parquet snapshot and locked down. Upstash rate-limits the route.

**Tech Stack:** Next.js 16 (App Router) · React 19 · TypeScript · Tailwind + shadcn CLI · Kokonut UI (free) · `@openuidev/react-headless` / `react-lang` / `intelligent-ui-library` · `ai` + `@ai-sdk/openai` · `@duckdb/node-api` · `@upstash/ratelimit` + `@upstash/redis` · Vitest · Playwright

**Spec:** `docs/superpowers/specs/2026-12-10-datachat-design.md`

## Global Constraints

- Pin exact `@openuidev/*` versions from OpenUI's `examples/agent-frameworks/vercel-ai-sdk/package.json`: `react-headless 0.20.3`, `react-lang 1.3.0`, `lang-core 1.3.0`, `react-ui 0.20.3`, `intelligent-ui-library 0.0.5`, `cli 0.6.4`. Next `16.4.6`, React `19.2.x`. Node ≥ 22.13.
- No Kokonut component marked "Part of Kokonut UI Pro". No Thesys / OpenUI Cloud calls: `generateSystemPrompt` is always called **without** `cloud: true`.
- OpenAI base URL is OpenAI's own. Model comes from `OPENAI_MODEL` env, with a default set in `lib/config.ts`.
- Secrets live only in `.env.local` and Vercel env. `.env.example` lists `OPENAI_API_KEY`, `OPENAI_MODEL`, `DATA_SOURCE`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`.
- Limits (in `lib/config.ts`, one place): `MAX_ROWS=200`, `QUERY_TIMEOUT_MS=5000`, `MAX_TOOL_STEPS=5`, `MAX_MESSAGE_CHARS=1000`, `MAX_HISTORY_MESSAGES=20`, `HISTORY_TOOL_ROWS=20`, `RATE_PER_IP_PER_HOUR=20`, `RATE_GLOBAL_PER_DAY=500`.
- Route handlers that touch DuckDB use `export const runtime = "nodejs"`.
- Repo `kamlau024/openui-data-chat`, MIT license.
- 👤 marks a step for the owner (Kam) to write: 5–10 lines where their judgment shapes behavior. The implementer prepares the file and the TODO, then pauses for the owner.

## Review Focus

1. **DuckDB BigInt / DATE values in results.** `SUM(quantity)` returns BigInt and dates return DuckDB objects, and `JSON.stringify` throws on BigInt. Results must serialize as plain numbers and ISO date strings. Test owned by Task 3.
2. **The AI uses the CSV's original column names** (`"Sub-Category"`, `Profit`). The query must come back as a tool result `{ error }`, not a thrown 500, so the AI can retry. Test owned by Task 3 / Task 6.
3. **A question the data can't answer** ("what's the weather?", "sales in 2020?"). The answer says so plainly, with no invented numbers. Owned by the Task 12 eval cases.
4. **Rate limit hit mid-conversation.** The 429 shows inline as a friendly message, and the composer stays usable. Test owned by Task 7 (route) and Task 9 (UI renders the error).
5. **Corrupt or old-format localStorage threads.** The app loads an empty thread list instead of crashing. Test owned by Task 9.

---

## File Structure

```
scripts/prepare-data.ts          CSV (latin-1) → data/orders.parquet
data/orders.parquet              committed snapshot
lib/config.ts                    limits, model default, env reads
lib/data/types.ts                DataSource, TableSchema, QueryResult
lib/data/duckdb.ts               DuckDbDataSource
lib/data/index.ts                getDataSource() factory
lib/data/serialize.ts            BigInt/Date → JSON-safe
lib/sql/guard.ts                 validateSql(), wrapWithLimit()
lib/ai/prompt.ts                 buildSystemPrompt()
lib/ai/run-query-tool.ts         runQueryTool (AI SDK tool())
lib/ai/history.ts                trimHistory()
lib/rate-limit.ts                checkRateLimit()
app/api/chat/route.ts            POST handler
app/api/schema/route.ts          GET schema for the dataset panel
app/api/health/route.ts          GET: runs one query (deploy proof)
src/library.ts                   OpenUI component library (shared)
components/chat/*                shell, sidebar, thread, message, composer
components/inspect/*             dataset view, query view
components/kokonutui/*           installed via shadcn CLI
lib/client/threads-storage.ts    localStorage thread store
tests/**                         vitest unit tests
e2e/smoke.spec.ts                Playwright
scripts/eval.ts                  answer eval (manual, costs tokens)
```

---

### Task 1: Scaffold the app

**Files:** Create `package.json`, `next.config.ts`, `tsconfig.json`, `app/layout.tsx`, `app/page.tsx`, `components.json`, `vitest.config.ts`, `.env.example`, `lib/config.ts`, `tests/config.test.ts`

**Interfaces:** Produces `config` (named export) with every limit from Global Constraints and `openaiModel: string`.

- [ ] **Step 1:** Run `pnpm create next-app@16.4.6 . --ts --tailwind --app --eslint --no-src-dir --import-alias "@/*"` (the folder already has `data/`, `docs/` and `.gitignore`; keep them). Pin the dependency versions from Global Constraints. Add scripts: `test` (vitest run), `typecheck` (tsc --noEmit), and the `generate` / `predev` / `prebuild` scripts copied from the OpenUI vercel-ai-sdk example.
- [ ] **Step 2:** Run `npx shadcn@latest init`. Add the `@kokonutui` registry to `components.json` (`https://kokonutui.com/r/{name}.json`).
- [ ] **Step 3:** Write `tests/config.test.ts`: assert `config.MAX_ROWS === 200`, `config.RATE_PER_IP_PER_HOUR === 20`, and that `openaiModel` falls back to the default when `OPENAI_MODEL` is unset.
- [ ] **Step 4:** Implement `lib/config.ts`. Run `pnpm test`: PASS. Run `pnpm build`: succeeds.
- [ ] **Step 5:** 👤 **Owner:** copy `.env.example` → `.env.local` and paste in a project-scoped OpenAI key. Set a monthly spending cap on that OpenAI project.
- [ ] **Step 6:** Commit `chore: scaffold Next.js app`.

### Task 2: Data preparation

**Files:** Create `scripts/prepare-data.ts`, `data/orders.parquet`, `tests/prepare-data.test.ts`

**Interfaces:** Produces `data/orders.parquet` with table columns: `row_id INTEGER, order_id, order_date DATE, ship_date DATE, ship_mode, customer_id, customer_name, segment, country, city, state, postal_code VARCHAR, region, product_id, category, sub_category, product_name, sales DOUBLE, quantity INTEGER, discount DOUBLE, profit DOUBLE`.

- [ ] **Step 1:** Write the tests, reading the parquet through DuckDB:
  - `COUNT(*) = 9994`
  - `MIN(order_date) = '2014-01-03'` and `MAX(order_date) = '2017-12-30'`
  - `typeof postal_code` is string
  - `ROUND(SUM(profit) FILTER (WHERE region='West'), 2) = 108418.45`
  - at least one `product_name` contains a non-ASCII character and has no `�` replacement character, which proves the Latin-1 decoding worked
- [ ] **Step 2:** Run it: FAIL (no file).
- [ ] **Step 3:** Implement the script. Decode the bytes with `TextDecoder('windows-1252')`, write a temporary UTF-8 CSV, then use DuckDB `read_csv(..., header=true, dateformat='%m/%d/%Y', types={'Postal Code':'VARCHAR'})`. Rename columns to snake_case with `SELECT ... AS`, then `COPY ... TO 'data/orders.parquet' (FORMAT parquet)`. Add a `prepare:data` script.
- [ ] **Step 4:** Run `pnpm prepare:data && pnpm test`: PASS.
- [ ] **Step 5:** Commit `feat: add Superstore parquet snapshot`, with the original CSV included.

### Task 3: DataSource interface + DuckDB

**Files:** Create `lib/data/types.ts`, `lib/data/duckdb.ts`, `lib/data/serialize.ts`, `lib/data/index.ts`, `tests/data/duckdb.test.ts`

**Interfaces:**
- Produces:
  ```ts
  type ColumnInfo = { name: string; type: string; sampleValues?: string[] };
  type TableSchema = { table: string; rowCount: number; columns: ColumnInfo[]; dateRange?: { column: string; min: string; max: string } };
  type QueryResult = { columns: string[]; rows: Record<string, string | number | boolean | null>[]; rowCount: number; truncated: boolean; durationMs: number };
  interface DataSource { readonly dialect: "duckdb" | "postgres"; getSchema(): Promise<TableSchema[]>; runReadOnlyQuery(sql: string, opts: { maxRows: number; timeoutMs: number }): Promise<QueryResult>; }
  function getDataSource(): DataSource   // memoized singleton per instance; DATA_SOURCE env, default "duckdb"
  ```
- `sampleValues` holds all distinct values for VARCHAR columns with ≤ 20 distinct values (region, category, sub_category, segment, ship_mode).

- [ ] **Step 1:** Write the tests:
  - `getSchema()` returns table `orders` with 21 columns, `rowCount` 9994, region `sampleValues` sorted `['Central','East','South','West']`, and a `dateRange` on `order_date`.
  - `SELECT SUM(quantity) AS q FROM orders`: `typeof rows[0].q === 'number'` (BigInt case, Review Focus 1).
  - `SELECT order_date FROM orders LIMIT 1` returns a `YYYY-MM-DD` string.
  - `maxRows: 5` on `SELECT * FROM orders` → 5 rows, `truncated: true`, `rowCount: 5`.
  - `SELECT * FROM read_csv('/etc/hosts')` rejects (external access disabled).
  - A query that runs longer than `timeoutMs: 50` (for example a large cross join of `range()`) rejects with a timeout error.
  - Unknown column `"Sub-Category"` rejects with an error whose message names the column (Review Focus 2).
- [ ] **Step 2:** Run them: FAIL.
- [ ] **Step 3:** Implement `DuckDbDataSource`:
  - Open an in-memory instance and run `CREATE TABLE orders AS SELECT * FROM read_parquet(<abs path>)`, then `SET enable_external_access=false; SET lock_configuration=true;`.
  - Run each query as `SELECT * FROM (<sql>) LIMIT maxRows+1`.
  - Implement the timeout with `connection.interrupt()` after a `setTimeout`.
  - Pass rows through `toJsonSafe()` in `serialize.ts`: BigInt → Number, DATE/TIMESTAMP → ISO string, DECIMAL → Number.
- [ ] **Step 4:** Run `pnpm test`: PASS.
- [ ] **Step 5:** Commit `feat: add DataSource interface with DuckDB implementation`.

### Task 4: Prove DuckDB on Vercel (risk gate)

**Files:** Create `app/api/health/route.ts`. Modify `next.config.ts`.

**Interfaces:** `GET /api/health` → `{ ok: true, rows: 9994, durationMs }`.

- [ ] **Step 1:** Implement the route with `getDataSource().runReadOnlyQuery('SELECT COUNT(*) AS rows FROM orders', …)`. In `next.config.ts`, add `serverExternalPackages: ['@duckdb/node-api']` and `outputFileTracingIncludes: { '/api/**': ['./data/orders.parquet'] }`.
- [ ] **Step 2:** Locally, `pnpm dev`, then `curl localhost:3000/api/health` returns `rows: 9994`.
- [ ] **Step 3:** Run `vercel link` (new project `ai-data-chat`) and then `vercel deploy` (a preview, not production). `curl <preview-url>/api/health` returns `rows: 9994`. If preview protection blocks curl, use `vercel curl`.
- [ ] **Step 4:** **Gate.** If it fails because of bundle size or a missing native binary, stop and report. The fallback is a `SqliteDataSource` on `node:sqlite` behind the same interface; adding it is a plan change for the owner to approve.
- [ ] **Step 5:** Commit `chore: verify DuckDB runs on Vercel`.

### Task 5: Query guard

**Files:** Create `lib/sql/guard.ts`, `tests/sql/guard.test.ts`

**Interfaces:** Produces `validateSql(sql: string): { ok: true; sql: string } | { ok: false; reason: string }`, which returns the trimmed SQL with any trailing `;` stripped.

- [ ] **Step 1:** Write the table-driven tests.
  - **Allow:**
    - `SELECT region, SUM(profit) FROM orders GROUP BY 1`
    - a `WITH t AS (...) SELECT ...`
    - a trailing `;`
    - `-- comment\nSELECT 1`
    - the string literal `'Drop shipping'` in a WHERE
  - **Deny (each with a non-empty `reason`):**
    - `DROP TABLE orders`
    - `SELECT 1; DELETE FROM orders`
    - `COPY orders TO 'x.csv'`
    - `ATTACH 'x.db'`
    - `INSTALL httpfs`
    - `PRAGMA version`
    - `SET threads=1`
    - `SELECT * FROM read_csv('/etc/passwd')`
    - `SELECT * FROM parquet_scan('x')`
    - `/* hi */ DELETE FROM orders`
    - empty string
- [ ] **Step 2:** Run them: FAIL.
- [ ] **Step 3:** The implementer writes the scaffolding:
  - `stripCommentsAndStrings(sql)`, which blanks out `'…'` literals and `--` / `/* */` comments so keywords can be matched safely
  - the single-statement check, which finds no `;` except at the end
  - the export
- [ ] **Step 4:** 👤 **Owner:** write `findForbiddenReason(cleanSql: string): string | null` in `guard.ts`, about 8 lines. It decides what counts as dangerous: the first-keyword rule (`SELECT`/`WITH`), the forbidden-keyword list from spec §5.3, and the `read_*` / `*_scan` function pattern. The trade-off: a strict list may reject legitimate queries, such as a column named `set_id`, so match whole words. The DuckDB lockdown from Task 3 is the backstop, so this is defense in depth.
- [ ] **Step 5:** Run `pnpm test`: PASS. Commit `feat: add SQL query guard`.

### Task 6: Prompt, tool, history trimming

**Files:** Create `src/library.ts`, `lib/ai/prompt.ts`, `lib/ai/run-query-tool.ts`, `lib/ai/history.ts`, and tests for each.

**Interfaces:**
- `src/library.ts`: re-export `library` and `promptOptions` from `@openuidev/intelligent-ui-library`, used by both the server and the client.
- `buildSystemPrompt(schema: TableSchema[], dialect: string): string`, which is `generateSystemPrompt({ library: spec, promptOptions })` plus `"\n\n"` plus the data section.
- `runQueryTool`: an AI SDK `tool({ description, inputSchema: z.object({ sql: z.string(), purpose: z.string() }), execute })`. `execute` returns `QueryResult & { sql: string }` or `{ error: string; sql: string }`. It never throws.
- `trimHistory(messages: UIMessage[]): UIMessage[]`: keeps the last `MAX_HISTORY_MESSAGES`. In every message **except the last assistant turn**, it trims tool-output `rows` to `HISTORY_TOOL_ROWS` and keeps `rowCount`.

- [ ] **Step 1:** Write the tests:
  - The prompt contains `orders`, `sub_category`, all four regions, `2014-01-03`, the dialect name, and the rule string `"Every number"`. It does **not** contain the substring `openui:config`, which proves non-cloud mode.
  - The tool given `DROP TABLE orders` returns `{ error }` and the data source is not called (use a mock DataSource).
  - The tool given a bad column returns `{ error }` (Review Focus 2).
  - `trimHistory` on 30 messages returns 20, and an old tool output with 200 rows becomes 20 rows with `rowCount: 200`.
- [ ] **Step 2:** Run them: FAIL.
- [ ] **Step 3:** Implement the three modules. Copy the cloud-prompt loading pattern from the OpenUI example, but drop `cloud: true`.
- [ ] **Step 4:** 👤 **Owner:** write the answer-style rules block in `lib/ai/prompt.ts` (`ANSWER_RULES` const, about 6–10 lines). It decides how answers look:
  - when to use a line, bar or pie chart, or a table
  - lead with a one-sentence takeaway
  - how to format currency
  - what to say when the data can't answer
  
  It must keep the spec §5.4 rule "Every number in an answer must come from a run_query result in this turn."
- [ ] **Step 5:** Run `pnpm test`: PASS. Commit `feat: add system prompt, run_query tool, history trimming`.

### Task 7: Chat route with rate limiting

**Files:** Create `lib/rate-limit.ts`, `app/api/chat/route.ts`, `app/api/schema/route.ts`, `tests/rate-limit.test.ts`, `tests/api/chat.test.ts`

**Interfaces:**
- `checkRateLimit(ip: string): Promise<{ ok: true } | { ok: false; retryAfterSec: number; scope: "ip" | "global" }>`. It uses a sliding window of 20/1h per IP plus a fixed window of 500/1d under the global key. If the Upstash env vars are missing, it returns `{ ok: true }` and warns once.
- `POST /api/chat` body `{ messages: UIMessage[] }`.
  - On success: `streamText({ model: openai(config.openaiModel), system, messages: convertToModelMessages(trimHistory(messages)), tools: { run_query: runQueryTool }, stopWhen: stepCountIs(MAX_TOOL_STEPS), maxOutputTokens: 2000 }).toUIMessageStreamResponse({ onError })`.
  - On failure: `429 { error, retryAfterSec }`, or `400 { error }` for a last user message over `MAX_MESSAGE_CHARS` or an empty body.
- `GET /api/schema` → `TableSchema[]`.

- [ ] **Step 1:** Write the tests, mocking `@upstash/ratelimit` and `ai`:
  - The 21st call from one IP gives `{ ok:false, scope:'ip' }`.
  - No env gives `{ ok:true }`.
  - The route returns 429 with a `retryAfterSec` number when the limiter denies (Review Focus 4).
  - The route returns 400 for a 1,001-character message.
- [ ] **Step 2:** Run them: FAIL.
- [ ] **Step 3:** Implement. Read the IP from `x-forwarded-for` (first entry), falling back to `"local"`.
- [ ] **Step 4:** Run `pnpm test`: PASS. Manually, with `pnpm dev`, run `curl -N -X POST localhost:3000/api/chat` with one user message "profit by region". The stream shows a `tool-input` for `run_query` and a `tool-output` with 4 rows.
- [ ] **Step 5:** Commit `feat: add chat route with rate limiting`.

### Task 8: Thin end-to-end client (headless OpenUI)

**Files:** Create `components/chat/chat-root.tsx` and `lib/client/llm.ts`. Modify `app/page.tsx` and `app/layout.tsx`.

**Interfaces:**
- `ChatRoot` wraps `<ChatProvider llm={llm} storage={storage}>` from `@openuidev/react-headless`.
- `llm = fetchLLM({ url: '/api/chat', streamAdapter: vercelAIAdapter(), messageFormat: vercelAIMessageFormat })`. Use the exports from the vercel-ai-sdk example; import from `react-ui` only if `react-headless` doesn't export them.
- Assistant messages render with `<Renderer response={content} library={library} isStreaming={...} />` from `@openuidev/react-lang`.
- `useToolActivities(message, messages)` provides `ToolActivity[]` with `input.sql` and `result` (`QueryResult`).

- [ ] **Step 1:** Build a plain, unstyled page: a messages list, a textarea and a send button wired to `useThread().processMessage`.
- [ ] **Step 2:** Manual check: ask "What's total profit by region?" and a bar or table renders with West 108.4k.
- [ ] **Step 3:** **Gate (spec §7).** Log `useToolActivities(...)` for that answer. `result.rows.length === 4` must hold. If results are missing, switch the tool to also write the result as a custom data part (`dataStream.writeData` / `data-query` part), read it from the message parts instead, and note the change in the plan.
- [ ] **Step 4:** Deploy a preview with `vercel deploy`. 👤 **Owner:** add `OPENAI_API_KEY` to the Vercel project (Preview + Production) in the dashboard. Then confirm the same question works on the preview URL.
- [ ] **Step 5:** Commit `feat: thin end-to-end chat with OpenUI rendering`.

### Task 9: Kokonut chat shell + sidebar threads

**Files:**
- Create `components/chat/app-shell.tsx`, `components/chat/header.tsx`, `components/chat/sidebar.tsx`, `components/chat/thread-view.tsx`, `components/chat/assistant-message.tsx`, `components/chat/empty-state.tsx`, `lib/client/threads-storage.ts`, `tests/client/threads-storage.test.ts`
- Install with `npx shadcn@latest add @kokonutui/ai-chat @kokonutui/ai-tool-calls @kokonutui/ai-suggestions @kokonutui/ai-text-loading`

**Interfaces:**
- `threadsStorage`: the storage adapter that `ChatProvider` expects (copy the shape from the example's `lib/local-storage.ts`), with key prefix `ai-data-chat:v1:`.
- `selectedAnswerId: string | null` lives in a small React context, `SelectionContext`, in `app-shell.tsx`. It defaults to the latest assistant message id.

- [ ] **Step 1:** Write the tests for `threadsStorage`:
  - Saving and then loading returns the same messages.
  - Loading when the key holds `"{not json"` returns `[]` without throwing (Review Focus 5).
  - Loading the key `ai-data-chat:v0:…` is ignored.
- [ ] **Step 2:** Run them: FAIL. Implement. Run them: PASS.
- [ ] **Step 3:** Build the layout to match `styled-v3.html`:
  - **Header:** logo, "Superstore · 9,994 order lines · 2014–2017", and a GitHub link to `https://github.com/kamlau024/openui-data-chat`.
  - **Sidebar:** "+ New chat" and recent chats.
  - **Thread view:** built from the AI Chat parts.
  - **Above each answer:** AI Tool Calls (`Ran run_query · N rows · X ms`).
  - **While running with no text yet:** AI Text Loading ("Querying the orders table…").
  - **Empty state:** AI Suggestions with exactly these four chips: `Profit by region`, `Top 10 products by sales`, `Monthly sales in 2017`, `Do discounts hurt profit?`.
  - **Action row:** Copy and Retry work; 👍 / 👎 only toggle local state.
  - **Clicking an assistant message** sets `selectedAnswerId`.
- [ ] **Step 4:** When `threadError` (or a 429 body) is present, show its message inline above the composer, and keep the composer enabled.
- [ ] **Step 5:** Manual check in the browser on desktop: starter chip → answer → new chat → switch back → reload, and the chats persist.
- [ ] **Step 6:** Commit `feat: Kokonut-styled chat shell with saved threads`.

### Task 10: Inspect panel

**Files:** Create `components/inspect/inspect-panel.tsx`, `components/inspect/dataset-view.tsx`, `components/inspect/query-view.tsx`, `components/inspect/sql-highlight.tsx`, `tests/inspect/sql-highlight.test.tsx`

**Interfaces:** Consumes `SelectionContext`, `useToolActivities`, and `GET /api/schema`.

- [ ] **Step 1:** Write a test: `sql-highlight` wraps `SELECT`, `FROM`, `GROUP BY` and `ORDER BY` in keyword spans and `SUM` in a function span, and leaves string literals untouched.
- [ ] **Step 2:** Implement the highlighter with a small regex tokenizer (no new dependency). Run the test: PASS.
- [ ] **Step 3:** Build the panel:
  - With no assistant message, it shows `DatasetView` (columns and types from `/api/schema`).
  - Otherwise it shows "How this was answered · {n} of {total}", then for **each** `run_query` activity of the selected answer: the highlighted SQL, the pills `{rowCount} rows`, `{durationMs} ms` and `DuckDB`, a "truncated" note when `truncated` is set, and the raw result table.
  - The selected answer gets a left gradient accent bar.
- [ ] **Step 4:** Manual check: ask two questions, click the first answer, and the panel shows the first answer's SQL. Ask "compare 2016 and 2017 sales by category and region" and the panel lists each query if more than one ran.
- [ ] **Step 5:** Commit `feat: add inspect panel with SQL and raw results`.

### Task 11: Theme, dark mode, phone drawers

**Files:** Modify `app/globals.css` and `components/chat/app-shell.tsx`. Create `components/chat/drawer.tsx`.

- [ ] **Step 1:** Map the OpenUI `ThemeProvider` / CSS variables onto the Kokonut palette: zinc neutrals, chart series starting at indigo `#6366f1` then fuchsia `#d946ef`, card radius 14px. Light and dark follow `prefers-color-scheme`, using `useSystemThemeMode()` the same way the example does.
- [ ] **Step 2:** Below 768px, the sidebar and inspect panel become slide-out drawers opened from header buttons, and the conversation takes the full width.
- [ ] **Step 3:** Manual check with browser resizing at 375×812 and at desktop width, in both light and dark: the chart colors match and no text is unreadable.
- [ ] **Step 4:** Commit `feat: theme, dark mode, and mobile drawers`.

### Task 12: Answer eval + Playwright smoke test

**Files:** Create `scripts/eval.ts`, `scripts/eval-cases.ts`, `e2e/smoke.spec.ts`, `playwright.config.ts`

**Interfaces:** `evalCases: { question: string; expect: (answerText: string, queries: QueryResult[]) => string | null }[]`, where `null` means pass.

- [ ] **Step 1:** Compute the ground truth once with DuckDB directly and hard-code it in the cases. There are 10 cases. They include:
  - profit by region (the four values from the spec)
  - top product by sales
  - 2017 total sales
  - the discount-vs-profit direction
  - "What will sales be in 2020?" → no invented figures; the answer says the data ends in 2017 (Review Focus 3)
  - "What's the weather?" → declines, no query (Review Focus 3)
- [ ] **Step 2:** `pnpm eval` posts each question to `localhost:3000/api/chat`, collects the text and tool outputs, and prints a pass/fail table. Target: 10/10. Adjust `ANSWER_RULES` with the owner if a case fails.
- [ ] **Step 3:** The Playwright smoke test:
  - The empty state shows 4 chips and the dataset panel lists `order_date`.
  - Clicking "Profit by region" makes a chart or table appear within 60s and the inspect panel show `GROUP BY`.
  - It's skipped when `OPENAI_API_KEY` is unset.
- [ ] **Step 4:** Run `pnpm exec playwright test`: PASS.
- [ ] **Step 5:** Commit `test: add answer eval and Playwright smoke test`.

### Task 13: Publish: README, CI, GitHub, Vercel production

**Files:** Create `README.md`, `LICENSE` (MIT, owner's name), `.github/workflows/ci.yml`, `docs/screenshot.png`, `docs/demo.gif`

- [ ] **Step 1:** Write the README: what it is, the live URL, a screenshot and GIF, the Mermaid architecture diagram from the spec, how the guardrails work (guard + DuckDB lockdown + rate limits), running locally, and "Switching to Postgres" (implement `DataSource`, set `DATA_SOURCE=postgres`).
- [ ] **Step 2:** CI on push and PR runs `pnpm install --frozen-lockfile && pnpm lint && pnpm typecheck && pnpm test && pnpm build`. Playwright and eval are excluded because they need a key.
- [ ] **Step 3:** Run a secret scan of the history before publishing: `git log -p | grep -E "sk-[A-Za-z0-9]|UPSTASH_REDIS_REST_TOKEN="` should return nothing.
- [ ] **Step 4:** **Confirm with the owner**, then run `gh repo create kamlau024/openui-data-chat --public --source . --push`. Check that CI goes green.
- [ ] **Step 5:** 👤 **Owner:** in the Vercel dashboard, add Upstash Redis from the Marketplace to the `ai-data-chat` project. This injects the env vars.
- [ ] **Step 6:** Connect the Vercel project to the GitHub repo, then run `vercel deploy --prod` after confirming with the owner. On the production URL: `/api/health` returns 9994, a starter chip produces a chart, and the 21st question within an hour shows the limit message.
- [ ] **Step 7:** Commit `docs: README, license, CI`, then push.
