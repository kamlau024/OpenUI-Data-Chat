# DataChat: chat with four years of store sales

Ask plain-English questions about the [**Superstore** sales dataset](https://www.kaggle.com/datasets/vivek468/superstore-dataset-final) (9,994 orders, 2014–2017) and get answers back as charts, tables and cards, along with the SQL that produced every number.

**Live demo:** https://ai-data-chat-beta.vercel.app

![DataChat answering a two-part question, with the SQL and raw results in the side panel](docs/screenshot.png)

![Clicking a starter question streams in a chart](docs/demo.gif)

## What it shows

- **Generative UI with [OpenUI](https://github.com/thesysdev/openui).** The model writes its answer in OpenUI Lang, and the browser renders it progressively as real components (bar and line charts, tables, stat cards) while it streams.
- **The model never sees the whole dataset.** It sees the table's schema and gets one tool, `run_query`, which runs read-only SQL against an embedded DuckDB. Only the query results (at most 200 rows) go back to the model.
- **Suggested follow-ups.** After each answer, three next questions appear as pills above the input. They come from a separate small model call (`/api/suggest`) that sees the question and the first rows of the result, so it suggests drill-downs instead of repeating the answer.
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
      DS --> DUCK[(DuckDB in-memory<br/>orders.parquet)]
    end
    LLM <--> OAI[OpenAI API]
```

1. The browser posts the chat to `/api/chat`.
2. The route checks input size and the rate limit, then calls the model with the OpenUI system prompt, a description of the `orders` table, and the `run_query` tool.
3. The model can call `run_query({ sql, purpose })` up to 5 times per answer. The results go back to the model and also stream to the browser.
4. The model writes its answer in OpenUI Lang, and the browser renders it as it arrives.

| Path | What's there |
| --- | --- |
| `app/api/chat/route.ts` | Chat endpoint: validation, rate limit, `streamText` |
| `app/api/suggest/route.ts` | Three follow-up questions per answer (`generateText` with a schema) |
| `lib/data/` | `DataSource` interface and the DuckDB implementation |
| `lib/sql/guard.ts` | Checks the model's SQL before it runs |
| `lib/ai/` | System prompt, `run_query` tool, history trimming and validation |
| `components/chat/`, `components/inspect/` | The app shell, the conversation and the inspect panel |
| `components/kokonutui/` | Kokonut UI components, copied in by the shadcn CLI |
| `scripts/prepare-data.ts` | One-off conversion of the CSV to `data/orders.parquet` |

## Guardrails

An open demo that runs model-written SQL needs several layers of protection:

- **The query guard** (`lib/sql/guard.ts`) rejects anything that isn't a single `SELECT`/`WITH`: write and admin keywords, file-reading functions, and stacked statements.
- **A function allowlist.** DuckDB parses each query (`json_serialize_sql`), and every function it calls must be on a short list of aggregate, window, number, date and text functions (`lib/data/duckdb-functions.ts`). Functions that can turn a tiny input into gigabytes, like `repeat` or `range`, never run.
- **DuckDB checks the statement itself.** The query is parsed and must be exactly one `SELECT` statement. It runs wrapped in `LIMIT 201` with a 5-second timeout.
- **DuckDB is locked down.** The table loads from Parquet into memory with a 512 MB memory cap, 2 threads and no spilling to disk. Then `enable_external_access=false` and `lock_configuration=true` stop any query from reading files or URLs or changing settings.
- **Input limits.** Questions are capped at 1,000 characters, and the history is checked, trimmed to 20 messages and kept under a size cap.
- **Cost limits.** Each IP gets 20 questions an hour, and the whole site gets 500 a day (Upstash Redis). Follow-up suggestions have their own, cheaper limit (60 an hour per IP, 1,500 a day) and are cached in the browser per answer. Answers are capped at 2,000 output tokens. A monthly spending cap is set on the OpenAI project.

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
| `pnpm eval [url]` | Asks 10 questions with known answers against a running app and prints pass/fail |
| `pnpm exec playwright test` | Browser smoke test (uses your installed Chrome; skipped without `OPENAI_API_KEY`) |
| `pnpm prepare:data` | Rebuilds `data/orders.parquet` from the CSV |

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

The data is the [Superstore Dataset](https://www.kaggle.com/datasets/vivek468/superstore-dataset-final) published on Kaggle by [vivek468](https://www.kaggle.com/vivek468), based on the Superstore sample that Tableau distributes for learning. Thanks to them for making it available.

The file is in this repo as `data/Sample - Superstore.csv`. It's converted once to `data/orders.parquet` with snake_case columns and real dates.

## License

MIT for the code. See [LICENSE](LICENSE). The dataset belongs to its owners and isn't covered by it; check its Kaggle page for terms.
