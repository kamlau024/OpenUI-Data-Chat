# OpenUI Data Chat: an experiment to replace dashboards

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

![Clicking a starter question streams in a chart](docs/demo.gif)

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
- **Every answer can be checked.** The "How this was answered" panel shows each query's SQL, row count, timing and raw result rows.
- **A UI that looks like a product,** built from the free [Kokonut UI](https://kokonutui.com) AI components: chat, tool calls, text loading and suggestions. Light and dark mode follow your system setting, and on phones the side panels open as drawers.

## Architecture

```mermaid
flowchart LR
    subgraph Browser
      UI[Kokonut-styled chat shell] --> H[OpenUI react-headless<br/>ChatProvider / useThread]
      H --> R[OpenUI react-lang Renderer<br/>+ component library]
      UI --> P[Inspect panel<br/>SQL + raw rows]
      LS[(localStorage<br/>chats)] --- H
    end
    H -- POST /api/chat --> API
    subgraph Vercel function
      API[Route handler] --> RL[Rate limiter<br/>Upstash]
      API --> LLM[AI SDK streamText<br/>+ run_query tool]
      LLM --> G[Query guard]
      G --> DS[DataSource interface]
      DS --> DUCK[(DuckDB in-memory<br/>7 tables from Parquet)]
    end
    LLM <--> OAI[OpenAI API]
```

1. The browser posts the chat to `/api/chat`.
2. The route checks input size and the rate limit, then calls the model with the OpenUI system prompt, a description of the tables and how they join, and the `run_query` tool.
3. The model can call `run_query({ sql, purpose })` up to 5 times per answer. The results go back to the model and also stream to the browser.
4. The model writes its answer in OpenUI Lang, and the browser renders it as it arrives.

| Path | What's there |
| --- | --- |
| `app/api/chat/route.ts` | Chat endpoint: validation, rate limit, `streamText` |
| `app/api/suggest/route.ts` | Three follow-up questions per answer (`generateText` with a schema) |
| `lib/data/` | `DataSource` interface and the DuckDB implementation |
| `lib/data/dataset.ts` | Everything specific to the dataset: tables, join rules, starter questions |
| `lib/sql/guard.ts` | Checks the model's SQL before it runs |
| `lib/ai/` | System prompt, `run_query` tool, history trimming and validation |
| `components/chat/`, `components/inspect/` | The app shell, the conversation and the inspect panel |
| `components/kokonutui/` | Kokonut UI components, copied in by the shadcn CLI |
| `scripts/prepare-data.ts` | One-off conversion of the raw CSVs to `data/olist/*.parquet` |

## Guardrails

An open demo that runs model-written SQL needs several layers of protection:

- **The query guard** (`lib/sql/guard.ts`) rejects anything that isn't a single `SELECT`/`WITH`: write and admin keywords, file-reading functions, and stacked statements.
- **A function allowlist.** DuckDB parses each query (`json_serialize_sql`), and every function it calls must be on a short list of aggregate, window, number, date and text functions (`lib/data/duckdb-functions.ts`). Functions that can turn a tiny input into gigabytes, like `repeat` or `range`, never run.
- **DuckDB checks the statement itself.** The query is parsed and must be exactly one `SELECT` statement. It runs wrapped in `LIMIT 201` with a 5-second timeout.
- **DuckDB is locked down.** The tables load from Parquet into memory with a 512 MB memory cap, 2 threads and no spilling to disk. Then `enable_external_access=false` and `lock_configuration=true` stop any query from reading files or URLs or changing settings.
- **Input limits.** Questions are capped at 1,000 characters, and the history is checked, trimmed to 20 messages and kept under a size cap.
- **Cost limits.** Each IP gets 100 questions an hour, and the whole site gets 500 a day (Upstash Redis). Follow-up suggestions have their own, cheaper limit (120 an hour per IP, 1,500 a day) and are cached in the browser per answer. Answers are capped at 2,000 output tokens. A monthly spending cap is set on the OpenAI project.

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
| `pnpm eval [url]` | Asks 12 questions with known answers against a running app and prints pass/fail |
| `pnpm exec playwright test` | Browser smoke test (uses your installed Chrome; skipped without `OPENAI_API_KEY`) |
| `pnpm prepare:data <folder>` | Rebuilds `data/olist/*.parquet` from the raw Olist CSVs |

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
