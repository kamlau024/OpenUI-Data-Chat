# OpenUI Data Chat: an experiment to replace pre-built dashboards

Most AI chats answer in text, even when a chart would say it better. This project is an experiment with a different approach: what if the model could answer with the interface itself?

You ask a question about 100,000 online orders. The model queries the data, then replies with charts, tables and cards that build up on screen as it writes.

**Live demo:** https://openui-data-chat.vercel.app

![OpenUIDataChat charting review scores for late and on-time deliveries, with the SQL and raw results in the side panel](docs/screenshot.png)

### What OpenUI provides

[OpenUI](https://github.com/thesysdev/openui) is an open-source framework for generative UI, where the model decides which components to show instead of a developer wiring up a screen for every possible answer. This project uses four parts of it:

- **A language for interfaces.** The model writes OpenUI Lang, a compact format made for streaming. OpenUI's own benchmarks put it at about half the tokens of comparable JSON formats.
- **A component library.** The model builds each answer from ready-made components, such as charts, tables, cards and text, so answers look like part of the app.
- **A prompt generator.** The instructions that teach the model the language are generated from that component library, so the two stay in sync.
- **A streaming renderer and chat state.** React components draw the answer while it is still arriving, and headless hooks manage messages and threads.

Here is a real answer to "What are the top 5 product categories by sales?", as the model wrote it (the table rows are cut short here):

```text
root = Col([title, intro, chart, table], 3)
title = Title("Top 5 product categories by sales", "xl")
intro = Text("Health & beauty leads sales, followed closely by watches & gifts.", "sm")
chart = Card([Chart("bar", data, "category", ["sales"], "number", false, 320)], "soft")
table = Card([Title("Top 5 categories", "md"), Table(["Category", "Sales (R$)"], rows)], "outline")
data = [{"category":"health_beauty","sales":1258681.34},{"category":"watches_gifts","sales":1205005.68}, …]
rows = [["Health & beauty", "R$ 1,258,681.34"], ["Watches & gifts", "R$ 1,205,005.68"], …]
```

The layout comes first and the details fill in line by line, which is why the page takes shape before the answer is finished.

![Asking for a sales dashboard by product category and state: the model runs its queries, then the dashboard builds up with two trend charts and two ranking tables](docs/demo.gif)

### Why a chat

Chat is a good test for generative UI because nobody knows the next question in advance. A dashboard is designed around questions someone predicted. In a chat, one question needs a bar chart, the next a ranked table and the next a single sentence, so the model has to choose the right form each time. Follow-ups raise the bar further: "now just São Paulo" only works if the conversation carries its context along.

### Why online orders

The experiment needed data that is easy to understand but shaped like a real business database. The [Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce) has 99,441 real, anonymised orders placed on Brazilian online marketplaces from 2016 to 2018. They are spread over seven linked tables: orders, items, products, customers, sellers, payments and reviews.

That makes the questions more interesting than "what sold best?". Do late deliveries hurt review scores? (Yes: 2.27 stars against 4.29.) How do people pay? Which states wait longest? Most answers need the model to join several tables, and the data is far too big to paste into a prompt, so it has to write real queries.

It also has the traps real data has. Each order gets a new customer ID, a few months are nearly empty, and joining items to payments counts some sales twice. The prompt explains these, and `pnpm eval` checks that the model doesn't fall for them.

## What it shows

- **The model never sees the whole dataset.** It sees a description of the seven tables and gets one tool, `run_query`, which runs read-only SQL against an embedded DuckDB. Only the query results (at most 200 rows) go back to the model.
- **Suggested follow-ups.** After each answer, three next questions appear as pills above the input. They come from a separate small model call (`/api/suggest`) that sees the question and the first rows of the result, so it suggests drill-downs instead of repeating the answer.
- **Prompt history.** Press the up arrow in the input to walk back through your earlier prompts, and the down arrow to come forward again.
- **Every answer can be checked.** The "How this was answered" panel shows each query's SQL, row count, timing and raw result rows, for every answer in the chat. It scrolls along as you scroll the chat.
- **Charts drawn with [Recharts](https://recharts.org).** The model still writes OpenUI's `Chart`, with one extra format, `"currency"`, for money. The app draws it with Recharts in its own style: the leading bar highlighted, an average line, and money shown as R$ 1.26M. For now a **Charts: Recharts | OpenUI** switch in the header lets you compare it with OpenUI's own chart. Each thumbs-up or thumbs-down records which style you saw. The switch is temporary and will go once the Recharts version has proved itself.
- **A UI that looks like a product,** built from the free [Kokonut UI](https://kokonutui.com) AI components: chat, tool calls, text loading and suggestions. Light and dark mode follow your system setting. You can resize the side panels by dragging their edges, or hide them with the buttons in the header, and the layout is remembered in your browser. On large screens (1536px and wider) the chat column and side panels start wider, and on phones the side panels open as drawers.

## What's new in v1.0.0.7

This release brings in one pull request ([#7](https://github.com/kamlau024/OpenUI-Data-Chat/pull/7)).

- **Resizable side panels.** Drag the edge of the chat list or the "How this was answered" panel to make it wider or narrower, or focus the edge and use the arrow keys. Double-click the edge to reset it. The chat column always keeps at least 360px.
- **Collapsible side panels.** The two panel icons in the header hide and show the panels. On phones they still open the panels as drawers.
- **Remembered per browser.** Panel widths and whether each panel is hidden are saved in this browser and come back on your next visit.
- **A running log of how each answer was made.** The right panel keeps every answer's queries, oldest first, each under its question, instead of showing only one. Scroll the chat back to an earlier answer and the panel scrolls to its queries. Scrolling the panel doesn't move the chat. A new question makes the panel follow the new answer.
- **Tables no longer vanish.** When the model wrote a table's rows in the wrong form, the whole table dropped out of the answer with a console error. The table now draws those rows, and the model is shown the right form.

## v1.0.0.6

This release brought in two pull requests ([#5](https://github.com/kamlau024/OpenUI-Data-Chat/pull/5) and [#6](https://github.com/kamlau024/OpenUI-Data-Chat/pull/6)).

- **No made-up chart data.** Asking for the same dashboard twice in one chat could draw flat R$ 0 trend lines: the model reused the cut-down results kept from the earlier answer and filled the gaps with zeros. Cut-down results now say they are only a sample, and the model runs its queries again instead of reusing them.
- **Dashboards survive failed queries.** The model is told what SQL this app can't run (`PIVOT … IN (subquery)`, JSON functions, `to_char`, `initcap`), to write one simple query per chart or table, and to run independent queries together. A failed query is fixed and run again, with 6 steps per answer instead of 5. If queries still fail, the answer says so and suggests a simpler question, instead of drawing empty charts or claiming it can't reach the data. In testing, 24 of 24 dashboards drew their charts.
- **Big KPI numbers.** `Text` now also takes the sizes `xl`, `2xl` and `3xl`, which the model writes for a headline number. They used to cause a parser error and show the number at normal size; now they draw as large as a `Title`.
- **Release notes and screenshots match the version.** This README and the screenshots are updated in the same pull request that sets the version, so they always match what is deployed.

## v1.0.0.4

This release brought in two pull requests ([#3](https://github.com/kamlau024/OpenUI-Data-Chat/pull/3) and [#4](https://github.com/kamlau024/OpenUI-Data-Chat/pull/4)).

- **Charts drawn with Recharts.** Bars highlight the leader and show an average line, horizontal bars take over when names are long or there are many of them, and pie slices are labelled with their share. A **Charts: Recharts | OpenUI** switch in the header (in the Chats drawer on phones) lets you compare the two styles, and your choice is remembered in this browser. Ratings record which style you saw.
- **Money in charts.** `Chart` takes a new format, `"currency"`, so axes and labels read R$ 1.26M and hover cards R$ 1,258,681.
- **Trends per state or category.** The model charts the top 5 groups, one line each, from a single pivoted query, instead of handing back rows the chart can't use.
- **Dashboards finish.** A request for a full dashboard used to run out of room halfway: the layout arrived but the data didn't, leaving empty cards. Answers now have more room, the model keeps dashboards to four charts or tables with rounded numbers, and the last step is always kept for writing.
- **No blank answers.** If the model replies in plain sentences instead of OpenUI Lang, the sentences are shown instead of nothing.
- **Chats don't get stuck.** A saved tool call with an unexpected name used to make every later question in that chat fail. It is now dropped (and logged) instead.
- **More room on wide screens.** The chat column and both side panels are wider at 1536px and up.
- **Evals.** Two new cases: monthly sales per state, and the full dashboard, which fails if any chart or table is missing its data.

## Architecture

<a href="https://openui-data-chat.vercel.app/diagrams/architecture.html">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/diagrams/architecture.dark.svg">
  <img alt="Architecture of OpenUI Data Chat. In the browser, the chat UI saves chats to localStorage, draws answers with the OpenUI renderer and shows each query's SQL and raw rows in the inspect panel. It posts to API routes in a Vercel function, which check rate limits in Upstash Redis and send the prompt and the run_query tool to OpenAI. The model's SQL goes through the run_query tool and its SQL guard to a locked-down, in-memory DuckDB, loaded at start from seven Parquet tables of the Olist dataset. A recorder masks and checks each answer and sends it to Langfuse after the reply, where an AI judge, Claude via Vercel AI Gateway, grades 20% of answers." src="docs/diagrams/architecture.light.svg">
</picture>
</a>

<sub>Click the diagram to open the interactive version: zoom, search, and links to the source code. Ctrl-click (⌘-click on Mac) to open it in a new tab.</sub>

1. The browser posts the chat to `/api/chat`.
2. The route checks input size and the rate limit, then calls the model with the OpenUI system prompt, a description of the tables and how they join, and the `run_query` tool.
3. The model can call `run_query({ sql, purpose })`, and has at most 6 steps per answer. The last step can't call the tool, so there is always one left to write the answer. Numbers in query results are trimmed of float noise (20002.17999999999 becomes 20002.18) before the model sees them. The results go back to the model and also stream to the browser.
4. The model writes its answer in OpenUI Lang, and the browser renders it as it arrives.

| Path | What's there |
| --- | --- |
| `app/api/chat/route.ts` | Chat endpoint: validation, rate limit, `streamText` |
| `app/api/suggest/route.ts` | Three follow-up questions per answer (`generateText` with a schema) |
| `lib/data/` | `DataSource` interface and the DuckDB implementation |
| `lib/data/dataset.ts` | Everything specific to the dataset: tables, join rules, starter questions |
| `lib/sql/guard.ts` | Checks the model's SQL before it runs |
| `lib/observability/` | What is recorded in Langfuse, masking and the automatic checks |
| `lib/evals/judge.ts` | The AI judge: its prompt, model and rules |
| `lib/ai/` | System prompt, `run_query` tool, history trimming and validation |
| `components/chat/`, `components/inspect/` | The app shell, the conversation, the resizable side panels and the inspect panel's running answer log |
| `lib/client/panels.ts`, `lib/client/answer-in-view.ts` | Panel width limits and saved layout, and which answer the chat is showing |
| `components/kokonutui/` | Kokonut UI components, copied in by the shadcn CLI |
| `components/charts/`, `components/openui/` | Our versions of OpenUI's `Chart` (drawn with Recharts, with a currency format) and `Text` (with bigger sizes) |
| `scripts/prepare-data.ts` | One-off conversion of the raw CSVs to `data/olist/*.parquet` |

## Guardrails

An open demo that runs model-written SQL needs several layers of protection:

- **The query guard** (`lib/sql/guard.ts`) rejects anything that isn't a single `SELECT`/`WITH`: write and admin keywords, file-reading functions, and stacked statements.
- **A function allowlist.** DuckDB parses each query (`json_serialize_sql`), and every function it calls must be on a short list of aggregate, window, number, date and text functions (`lib/data/duckdb-functions.ts`). Functions that can turn a tiny input into gigabytes, like `repeat` or `range`, never run.
- **DuckDB checks the statement itself.** The query is parsed and must be exactly one `SELECT` statement. It runs wrapped in `LIMIT 201` with a 5-second timeout.
- **DuckDB is locked down.** The tables load from Parquet into memory with a 512 MB memory cap, 2 threads and no spilling to disk. Then `enable_external_access=false` and `lock_configuration=true` stop any query from reading files or URLs or changing settings.
- **Input limits.** Questions are capped at 1,000 characters, and the history is checked, trimmed to 20 messages and kept under a size cap.
- **Cost limits.** Each IP gets 100 questions an hour, and the whole site gets 500 a day (Upstash Redis). Follow-up suggestions have their own, cheaper limit (120 an hour per IP, 1,500 a day) and are cached in the browser per answer. Ratings have the same limits. Each answer step is capped at 6,000 output tokens. A monthly spending cap is set on the OpenAI project.

## Evals

An answer can look right and still be wrong. Evals measure how often that happens, before a change ships (offline) and while people use the app (online). Results are kept in [Langfuse](https://langfuse.com), so runs can be compared over time.

**Offline: `pnpm eval`** asks a running app 15 questions with known answers, several aimed at the traps in this data. It prints pass or fail for each, and with Langfuse keys it also saves the run with its model and code version. Run it against a local app: questions sent to the live site count as real visitor questions.

**Online:** each answer gets up to five scores.

| Score | Who decides | What it means |
| --- | --- | --- |
| `answered` | Code | The answer has text and wasn't cut off |
| `query_ok` | Code | The last query worked |
| `renders` | Code | The answer is valid OpenUI Lang, so no broken charts |
| `visitor_rating` | The visitor | Thumbs up or down under the answer |
| `judge_verdict` | AI judge | `correct`, `minor_issue` or `wrong`, with a reason. Grades 20% of finished answers on the live site |

**The judge** is Claude Sonnet 5.5, reached through [Vercel AI Gateway](https://vercel.com/ai-gateway). It is a different, stronger model than the one that answers, so it is less likely to share its mistakes. It sees the question, the SQL, the rows and the answer, along with the same notes on the data's traps as the app itself.

**The judge is tested too.** `pnpm eval:judge` has it grade 12 saved answers, half of them deliberately wrong: sales counted twice, orders counted as people, an invented number, and one that asks to be marked correct. Live grading should stay off unless it catches every wrong answer and calls no right answer wrong.

### What is recorded

Only when the three `LANGFUSE_*` variables are set, and then a line under the input says so. Each record holds the question (plus up to three earlier ones), the answer, the SQL with up to 50 result rows (very long values are cut), the model, token counts and timings.

- Email addresses and phone numbers are masked before anything is sent. Masking goes by pattern, so it can miss unusual formats.
- IP addresses, browser details and visitor IDs are never recorded.
- Records go to Langfuse. Answers picked for grading also go through Vercel AI Gateway to Anthropic.
- If Langfuse is slow or down, visitors still get their answers.

### Setting it up

1. Create a Langfuse project and put its keys and address in `.env.local` as the three `LANGFUSE_*` variables. This is enough for recording, the automatic checks, ratings and saved `pnpm eval` runs.
2. For the judge, create a Vercel AI Gateway key with a monthly spending limit. In Langfuse, under **Settings → LLM Connections**, add a connection: adapter `openai`, base URL `https://ai-gateway.vercel.sh/v1`, that key, and the custom model `anthropic/claude-sonnet-5.5`.
3. Run `pnpm judge:sync` to create the judge, then `pnpm eval:judge` to test it.
4. For a deployed app, set the same three variables in the Vercel project and deploy again. Preview and local apps that have them record too, under their own environment name.
5. If the judge passed, `pnpm judge:sync --live on` starts grading live answers, and `--live off` stops it. Changing the judge turns live grading off until it passes again.

Langfuse pauses the judge if the gateway refuses it, for example for a wrong key or a reached spending limit. `pnpm judge:sync` then shows the reason. Fix the cause and reactivate the judge in Langfuse.

## Running locally

Requires Node 22.13 or later and pnpm.

```bash
pnpm install
```

```bash
cp .env.example .env.local   # then add your OPENAI_API_KEY
```

```bash
pnpm dev
```

Open http://localhost:3000. Rate limiting is skipped when the Upstash variables are not set.

| Command | What it does |
| --- | --- |
| `pnpm test` | Unit and route tests (Vitest) |
| `pnpm lint` / `pnpm typecheck` | ESLint / TypeScript |
| `pnpm eval [url]` | Asks 15 questions with known answers against a running app and prints pass/fail |
| `pnpm judge:sync` | Creates or updates the AI judge in Langfuse to match the code |
| `pnpm eval:judge` | Tests the AI judge on 12 answers known to be right or wrong |
| `pnpm exec playwright test` | Browser smoke test (uses your installed Chrome; skipped without `OPENAI_API_KEY`) |
| `pnpm prepare:data <folder>` | Rebuilds `data/olist/*.parquet` from the raw Olist CSVs |
| `pnpm deploy:prod [--dry-run]` | Deploys `main` to production with its version |

The header shows `v1.0.0` plus the number of the newest merged pull request: after merging #40, the app deploys as `v1.0.0.40`.

## Switching to Postgres

The tool, the guard, the prompt and the UI depend only on the `DataSource` interface in `lib/data/types.ts`:

```ts
interface DataSource {
  readonly dialect: "duckdb" | "postgres";
  getSchema(): Promise<TableSchema[]>;
  runReadOnlyQuery(sql: string, opts: { maxRows: number; timeoutMs: number }): Promise<QueryResult>;
}
```

To use Postgres:

1. Add `lib/data/postgres.ts` that implements the interface. Connect as a read-only role, run each query in a `READ ONLY` transaction with a `statement_timeout`, and convert values with `toJsonSafe`.
2. Add a `postgres` case to `getDataSource()` in `lib/data/index.ts`.
3. Set `DATA_SOURCE=postgres` and the connection string.

The prompt already names the SQL dialect from `dataSource.dialect`.

## Data

The data is the [Brazilian E-Commerce Public Dataset by Olist](https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce), published on Kaggle by Olist. Thanks to them for sharing real commercial data.

`data/olist/` holds a compact Parquet version (126 MB of CSV became 16 MB). The raw CSVs aren't in this repo: download them from Kaggle if you want to rebuild the files. Compared with the original, product categories are in English, two delivery columns are precomputed, and the geolocation table and customers' written review comments are left out.

## License

- **Code:** MIT. See [LICENSE](LICENSE).
- **Data:** [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/), like the original. You can share and adapt it with credit, under the same license, for non-commercial use only. See [data/olist/LICENSE](data/olist/LICENSE).
