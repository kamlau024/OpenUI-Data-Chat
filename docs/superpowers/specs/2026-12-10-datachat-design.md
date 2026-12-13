---
title: OpenUIDataChat — design
status: approved
date: 2026-12-10
claude_sessions:
  - "2026-12-10 · CSV data chat app with OpenUI · claude://claude.ai/epitaxy/local_b5e116d0-6f63-4bae-b74e-e1508ee75dc7"
---

# OpenUIDataChat — design

A Next.js chat app where you ask plain-English questions about the Superstore sales CSV and get answers back as streamed charts, tables and short explanations, rendered by OpenUI. Each answer shows the SQL that produced it.

## 1. Intent and why

- **Learn OpenUI** (Thesys's open-source generative-UI framework) by building something real with it.
- **Portfolio piece.** A public live demo on Vercel and a public GitHub repo. The audience is recruiters and engineers. The demo has to work on first try for a stranger, and the code has to read well.

## 2. Goals, non-goals, anti-goals

**Goals**
- Ask questions about `data/Sample - Superstore.csv` (9,994 order lines, 2014–2017, 21 columns) and get correct, number-backed answers.
- Answers render as OpenUI components (bar, line or pie charts, tables, KPI cards, text), streamed progressively.
- Every answer can be inspected: the SQL, row count, query time and raw result rows.
- The 10,000 rows never go into the LLM context. The LLM sees only the schema, a few reference values, and small query results.
- The data layer sits behind an interface, so Postgres (for example Neon) could replace DuckDB without rewriting the app.
- The public demo protects the owner's OpenAI bill.

**Non-goals (for now)**
- Uploading your own CSV, or more than one dataset.
- User accounts or server-side chat history.
- Editing data. The app is strictly read-only.

**Anti-goals (a failure even if it technically works)**
- Answers with made-up numbers that don't come from a query.
- An LLM-written query that can read files, reach the network, or change the database.
- A stranger able to run up an unbounded OpenAI bill.
- Any secret (OpenAI key, Upstash token) committed to the public repo.
- Use of any paid ("Pro") Kokonut UI component, or the paid OpenUI Cloud / Thesys Gateway. The project must be free to run apart from OpenAI usage.

## 3. Constraints

- **Stack:** Next.js App Router with React 19 and TypeScript. Match the versions OpenUI's own examples pin (Next 16.x, `@openuidev/*` versions from `examples/cookbooks/conversational-analytics/package.json`). OpenUI is pre-1.0 and changes quickly, so pin exact versions.
- **LLM:** OpenAI, with the owner's `OPENAI_API_KEY`, called **directly**, not through Thesys. OpenUI's system prompt is generated locally with `generateSystemPrompt({ library, promptOptions })` (non-cloud mode). The model is set by the `OPENAI_MODEL` env var, defaulting to a current cost-efficient OpenAI model that handles tool calls well.
- **Hosting:** Vercel serverless functions on the Node runtime, not Edge.
- **CSV quirk:** the file is **not valid UTF-8**. It reads correctly as Latin-1 / Windows-1252. Dates are `M/D/YYYY` strings, and column names have spaces and hyphens.
- **Licensing:** Kokonut UI free components (MIT), installed with the shadcn CLI into `components/kokonutui/`. OpenUI is MIT.

## 4. Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (chosen)** | **Embedded DuckDB; the LLM writes read-only SQL through one `run_query` tool** | Answers almost any question. DuckDB is built for analytics (grouping, date buckets, windows) and runs inside the function with no service to manage. Needs SQL guardrails, and DuckDB's native Node binary must be proven on Vercel. |
| B | Hosted Postgres (Neon), same SQL tool | A "real" production database, but an extra account, a loading step and network delay for a fixed 2 MB file. Kept open through the `DataSource` interface. |
| C | Fixed reporting tools (`aggregate(metric, groupBy, filters)`), no SQL | The safest option, but it only answers the question shapes we built tools for, and it's a weaker demo. |

**Owner picked A**, with the requirement that switching to B later is not a big rewrite of the data layer.

**Chat UI:** OpenUI's built-in `<AgentInterface />` was considered and set aside. The owner chose a custom layout (§6) styled with Kokonut UI's free AI Chat components, so the app uses OpenUI's **headless** chat state and **renderer** inside our own shell.

## 5. Architecture

```mermaid
flowchart LR
    subgraph Browser
      UI[Kokonut-styled chat shell] --> H[OpenUI react-headless<br/>ChatProvider / useThread]
      H --> R[OpenUI react-lang Renderer<br/>+ component library]
      UI --> P[Inspect panel<br/>SQL + raw rows]
      LS[(localStorage<br/>threads)] --- H
    end
    H -- POST /api/chat --> API
    subgraph Vercel function
      API[Route handler] --> RL[Rate limiter<br/>Upstash]
      API --> LLM[AI SDK streamText<br/>+ run_query tool]
      LLM --> G[Query guard]
      G --> DS[DataSource interface]
      DS --> DUCK[(DuckDB in-memory<br/>orders.parquet)]
    end
    LLM <--> OAI[OpenAI API]
```

### 5.1 Request flow

1. The browser sends the thread's messages to `POST /api/chat`.
2. The route checks the rate limit and input limits (§8), then calls the LLM with: the OpenUI system prompt, the data instructions (§5.4), and one tool, `run_query`.
3. The LLM calls `run_query({ sql, purpose })`, up to 5 tool steps per answer. The route validates the SQL (§5.3), runs it through the `DataSource`, and returns `{ columns, rows, rowCount, truncated, durationMs }`.
4. The LLM writes the answer as OpenUI Lang (for example a one-line takeaway plus a `Chart`), which streams to the browser.
5. The browser renders the components progressively. The tool call's arguments **and results** reach the browser, so the inspect panel can show the SQL, timing and raw rows.

### 5.2 Data layer (swappable)

```ts
interface DataSource {
  readonly dialect: "duckdb" | "postgres";       // the LLM prompt names the SQL dialect
  getSchema(): Promise<TableSchema[]>;            // tables, columns, types, sample values
  runReadOnlyQuery(sql: string, opts: { maxRows: number; timeoutMs: number }): Promise<QueryResult>;
}
```

- `DuckDbDataSource` is the only implementation now. A factory `getDataSource()` picks the implementation from env (`DATA_SOURCE=duckdb`). Adding `PostgresDataSource` later means one new file plus one line in the factory. Guardrails, the tool, the prompt and the UI depend only on the interface.
- **Data preparation (offline script, `scripts/prepare-data.ts`):** read the CSV as Latin-1. Rename columns to `snake_case` (`order_date`, `sub_category`, `customer_name`, …). Parse dates into real `DATE` values, and keep `postal_code` as text. Write `data/orders.parquet`, committed so builds need no download. Keep the original CSV in the repo for reference.
- **At runtime:** open an in-memory DuckDB once per function instance (cold start), create table `orders` from the Parquet file, then **lock it down**: `SET enable_external_access = false; SET lock_configuration = true;`. LLM-written SQL can then no longer read files or URLs, or change settings.
- The schema the LLM sees is generated from the live table, not hand-written, so it can't drift.

### 5.3 Query guard (applies to any DataSource)

- Exactly one statement. It must begin with `SELECT` or `WITH`.
- Reject a deny-list of keywords and functions as defense in depth: `INSERT UPDATE DELETE CREATE DROP ALTER ATTACH DETACH COPY EXPORT IMPORT INSTALL LOAD PRAGMA SET CALL`, and `read_*` / `*_scan` table functions.
- The runtime wraps the query as `SELECT * FROM (<sql>) LIMIT <maxRows + 1>` to detect truncation. Default `maxRows` is 200; the LLM is told results above that are truncated.
- Timeout: 5 s, enforced by interrupting the connection.
- Errors (syntax, unknown column) go back to the LLM as a tool result so it can fix the query and retry, within the 5-step limit.
- **One payload (builder's call):** the same capped result (≤ 200 rows) goes to the LLM and to the inspect panel. The prompt pushes aggregation, so typical results are a handful of rows. In the history sent back to the model on later turns, earlier tool results are trimmed to their first 20 rows plus `rowCount`, to keep follow-up cost bounded. The browser keeps the full results in localStorage for the panel.
- **Follow-ups re-query (builder's call):** every number in an answer comes from a `run_query` in that same turn, so "show that as a pie" re-runs the SQL. DuckDB answers in milliseconds, it keeps answers honest, and each answer's inspect panel then shows exactly the queries behind it.
- The guard has unit tests, including attempts to break out (`COPY`, `read_csv('/etc/passwd')`, stacked statements, comments hiding keywords).

### 5.4 Prompt

- **OpenUI part:** `generateSystemPrompt({ library, promptOptions })` from the same component library the browser renders with. That pairing keeps the LLM from inventing components.
- **Data part (ours):**
  - The dialect and schema.
  - The distinct values for low-cardinality columns: region, category, sub_category, segment, ship_mode.
  - The date range.
  - Rules:
    - Every number in an answer must come from a `run_query` result in this turn.
    - Prefer aggregates over raw rows.
    - Pick the chart type by the shape of the data: time → line, category comparison → bar, share of a whole → pie, otherwise table.
    - Lead with a one-sentence takeaway.
    - If a question can't be answered from this data, say so plainly.

### 5.5 Rendering

- Use OpenUI's `@openuidev/intelligent-ui-library` (Chart, Table, Card, Text, Col, etc.) as the component library. Restyle it through its theme and CSS to match the Kokonut look (zinc neutrals, indigo→fuchsia accents, rounded cards). Light and dark follow the system setting.
- If restyling isn't enough for a component, the builder may define a custom component in the library (for example a KPI card). Keep the set small.

## 6. UI (approved mockup)

Three columns, as in the approved mockup (`.superpowers/brainstorm/*/content/styled-v3.html`):

- **Header:** OpenUIDataChat logo, "Superstore · 9,994 order lines · 2014–2017", GitHub link.
- **Left sidebar:** "+ New chat" and a list of recent chats. Threads are stored in the visitor's **localStorage**: no accounts. (Since 2026-12-12, questions and answers can also be recorded in Langfuse for evals; see `2026-12-12-langfuse-evals-design.md`.)
- **Center conversation (Kokonut free components):**
  - **AI Chat:** user bubbles, bubble-less assistant text, Copy / 👍 / 👎 / Retry, a composer whose send button becomes Stop, and the "new reply" scroll pill.
  - **AI Tool Calls:** "Ran `run_query` · 4 rows · 12 ms", folding to one line.
  - **AI Text Loading:** "Querying the orders table…".
  - **AI Suggestions:** the empty-state hero shows four starter chips: Profit by region · Top 10 products by sales · Monthly sales in 2017 · Do discounts hurt profit?
  - The OpenUI-rendered components appear inside assistant messages.
- **Right inspect panel:**
  - Before any question: "The dataset", the `orders` table with its columns and types.
  - After an answer: "How this was answered", with the SQL (syntax-highlighted), the row count, duration, "DuckDB", and the raw result table. It follows the latest answer. Clicking an earlier answer selects it, shows an accent bar on its left edge, and shows that answer's queries. If an answer ran several queries, list each one.
- **Phones (< 768 px):** both side panels become slide-out drawers.
- 👍 / 👎 are visual only, with no server storage.

## 7. LLM integration choice

Use the **Vercel AI SDK** (`ai` + `@ai-sdk/openai` pointed at api.openai.com) with `streamText`, a `tool()` for `run_query`, `stopWhen: stepCountIs(5)`, and `toUIMessageStreamResponse()`. In the browser, use OpenUI's `vercelAIAdapter()` / `vercelAIMessageFormat`. This follows OpenUI's `examples/agent-frameworks/vercel-ai-sdk`, with the base URL changed from Thesys to OpenAI.

Why not the plain OpenAI SDK `runTools()` stream used by the analytics cookbook: its README notes that Chat Completions streams carry **no tool results**, so the inspect panel couldn't show raw rows. The AI SDK's UI message stream does include tool outputs. **Verify early** that the tool outputs are reachable from the headless hooks (`useToolActivities` / message parts). If they aren't, fall back to sending the needed fields on the stream as custom data parts.

## 8. Abuse and cost protection (owner chose: rate limit + spending cap)

- **Per visitor:** 100 questions per rolling hour, keyed by IP, using `@upstash/ratelimit` on Upstash Redis (free tier, added through Vercel Marketplace).
- **Global backstop (builder's call):** 500 questions per day across all visitors, so a distributed burst can't use up the month's budget.
- When a limit is hit, return HTTP 429 with a friendly message the UI shows inline ("You've hit the demo limit; try again in N minutes").
- **Input limits:** each message ≤ 1,000 chars, the last 20 messages sent to the model, max output tokens capped.
- **Local dev:** if the Upstash env vars are missing, rate limiting is skipped with a console warning.
- **Owner action:** set a monthly spending cap on the OpenAI project in the OpenAI dashboard, and use a project-scoped key used only for this app.

## 9. Testing and quality

- **Unit:** query guard (allow and deny cases), data prep (column renames, date parsing, 9,994 rows, encoding check on a known non-ASCII value), and `DuckDbDataSource` (schema, row cap, timeout, external access blocked).
- **Answer eval:** a small script that asks about 10 fixed questions through the real route and checks the key numbers against ground truth computed independently. For example, profit by region = West 108,418.45 · East 91,522.78 · South 46,749.43 · Central 39,706.36. Run it by hand before deploys, not in CI, because it costs tokens.
- **UI:** manual check in the browser (desktop and phone width), plus a Playwright smoke test of the empty state and one answer.
- Lint, typecheck and build pass. GitHub Actions run lint, typecheck, unit tests and build on push.

## 10. Repo, docs and deploy

- **Repo:** public `github.com/kamlau024/OpenUI-Data-Chat` (also the header's GitHub link). Vercel project `ai-data-chat`, served at https://openui-data-chat.vercel.app.
- **Who does what:** Claude creates the repo, pushes, and runs Vercel deploys through the already-signed-in `gh` and `vercel` CLIs, confirming with the owner right before anything is first made public. The owner puts `OPENAI_API_KEY` into `.env.local` and the Vercel project env themselves (never pasted in chat), sets the OpenAI spending cap, and adds the Upstash integration from the Vercel dashboard (accepting its terms).
- **Scope and order:** no deadline, so everything in this doc is in scope, including the Playwright smoke test, README GIF, multi-query panel lists, phone drawers and dark mode. Build order is still a thin end-to-end slice first (one question → one chart, deployed to Vercel to retire the DuckDB risk), then the rest.
- Public GitHub repo with an MIT license and a README: what it is, a screenshot or GIF, the architecture diagram (Mermaid), how the guardrails work, how to run locally, and how to switch to Postgres.
- `.env.example`: `OPENAI_API_KEY`, `OPENAI_MODEL`, `DATA_SOURCE`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`. `.env*.local` and `.superpowers/` go in `.gitignore`.
- Deploy to Vercel from the GitHub repo. Env vars are set in the Vercel project, and `data/orders.parquet` is bundled with the function (configured through `outputFileTracingIncludes` if needed).

## 11. Risks

1. **DuckDB's native binary on Vercel** (bundle size, platform binary). **Mitigation:** prove it in the first task with a throwaway deploy that runs one query. **Fallback:** Node's built-in `node:sqlite`, which OpenUI's analytics cookbook uses, behind the same `DataSource` interface.
2. **OpenUI API churn** (pre-1.0, headless hooks less documented than `AgentInterface`). **Mitigation:** pin versions, and build the custom shell on the headless hooks early.
3. **Tool results reaching the client** (§7).
4. **The LLM writes wrong but valid SQL** (for example summing a column that already holds averages). **Mitigation:** the prompt rules, the visible SQL panel, and the eval set.

## 12. Left to the builder

- Exact file layout, component breakdown, and state shape for "selected answer".
- How Kokonut components are adapted to OpenUI's headless thread data.
- The OpenUI theme values that match the Kokonut look.
- The default OpenAI model id, verified against what's current and supports tool calls well.
- Exact guard implementation (a lightweight parser or careful tokenization).

## Calls made without explicit owner sign-off

- Vercel AI SDK as the LLM layer (§7).
- Parquet snapshot committed to the repo (§5.2).
- Specific limits: 100/hour per IP (raised from 20 on 2026-12-12), 500/day global, 200 rows, 5 s, 5 tool steps (§5.3, §8).
- Threads saved in localStorage (§6).
- 👍 / 👎 visual only (§6).
- MIT license for the repo (§10).
- One tool payload for LLM and panel; older tool results trimmed in model history; follow-ups re-query (§5.3).
