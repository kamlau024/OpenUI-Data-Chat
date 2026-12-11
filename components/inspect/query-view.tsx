import type { QueryActivity } from "@/lib/client/chat-view";
import { ResultTable } from "./result-table";
import { SqlBlock } from "./sql-block";

const Pill = ({ children }: { children: React.ReactNode }) => (
  <span className="rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[11.5px] text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
    {children}
  </span>
);

export function QueryView({ query, index, total }: { query: QueryActivity; index: number; total: number }) {
  const v = query.view;
  return (
    <section className="flex flex-col gap-2">
      {total > 1 ? (
        <p className="text-[12px] text-zinc-500">
          Query {index + 1} of {total}
          {query.purpose ? ` · ${query.purpose}` : ""}
        </p>
      ) : query.purpose ? (
        <p className="text-[12px] text-zinc-500">{query.purpose}</p>
      ) : null}
      {query.sql ? <SqlBlock sql={query.sql} /> : null}
      {v?.kind === "result" ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            <Pill>{v.rowCount} rows</Pill>
            <Pill>{v.durationMs} ms</Pill>
            <Pill>DuckDB</Pill>
          </div>
          {v.truncated ? (
            <p className="text-[11.5px] text-amber-600">Showing the first {v.rowCount} rows; the result was cut off.</p>
          ) : null}
          <p className="mt-1 text-[11px] text-zinc-400 uppercase tracking-wider">Raw result</p>
          <ResultTable columns={v.columns} rows={v.rows} />
        </>
      ) : v?.kind === "error" ? (
        <p className="rounded-md bg-rose-50 px-2.5 py-1.5 text-[12px] text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
          The query failed: {v.error}
        </p>
      ) : (
        <p className="text-[12px] text-zinc-400">Running…</p>
      )}
    </section>
  );
}
