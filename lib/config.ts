/**
 * Every tunable limit in one place (spec §5.3, §8). Change a value here,
 * not at the call site.
 */
export const DEFAULT_OPENAI_MODEL = "gpt-5.4-mini";

export const config = {
  MAX_ROWS: 200,
  QUERY_TIMEOUT_MS: 5000,
  /** The last one only writes the answer, so 5 are left for queries (a dashboard needs several, and a failed query uses one up). */
  MAX_TOOL_STEPS: 6,
  MAX_MESSAGE_CHARS: 1000,
  MAX_HISTORY_MESSAGES: 20,
  HISTORY_TOOL_ROWS: 20,
  RATE_PER_IP_PER_HOUR: 100,
  RATE_GLOBAL_PER_DAY: 500,
  /** Follow-up suggestions: one small model call per answer, limited separately. */
  SUGGEST_COUNT: 3,
  SUGGEST_MAX_CHARS: 80,
  SUGGEST_MAX_OUTPUT_TOKENS: 300,
  SUGGEST_PER_IP_PER_HOUR: 120,
  SUGGEST_GLOBAL_PER_DAY: 1500,
  /** Thumbs up/down under an answer. */
  FEEDBACK_PER_IP_PER_HOUR: 120,
  FEEDBACK_GLOBAL_PER_DAY: 1500,
  /** Per step. A dashboard writes its layout first and its data last, so a cap that is too low cuts the data off and leaves empty cards. */
  MAX_OUTPUT_TOKENS: 6000,
  /** What is kept about each answer for the evals (lib/observability/record.ts). */
  RECORD_MAX_ROWS: 50,
  RECORD_EARLIER_QUESTIONS: 3,
  /** The model writes the SQL, so a result can hold cells of any size. These keep a record small and quick to mask. */
  RECORD_MAX_CELL_CHARS: 500,
  RECORD_MAX_TEXT_CHARS: 10_000,
  RECORD_MAX_ROWS_CHARS: 100_000,
  /** DuckDB's own caps, so one query can't take the whole function's memory or CPU. */
  DUCKDB_MEMORY_LIMIT: "512MB",
  DUCKDB_THREADS: 2,
  /** Read lazily so tests and deploys can change it without a rebuild. */
  openaiModel: (): string => process.env.OPENAI_MODEL || DEFAULT_OPENAI_MODEL,
} as const;
