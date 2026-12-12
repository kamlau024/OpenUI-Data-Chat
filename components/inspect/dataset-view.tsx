"use client";

import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { DATASET } from "@/lib/data/dataset";
import type { TableSchema } from "@/lib/data/types";

export function DatasetView() {
  const [schema, setSchema] = useState<TableSchema[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    fetch("/api/schema")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(setSchema)
      .catch(() => setFailed(true));
  }, []);

  if (failed) return <p className="text-[12.5px] text-zinc-500">The dataset description couldn&apos;t be loaded.</p>;
  if (!schema) return <p className="text-[12.5px] text-zinc-400">Loading…</p>;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[12.5px] text-zinc-600 dark:text-zinc-300">
        {schema.length} linked tables from the{" "}
        <a className="underline underline-offset-2 hover:text-zinc-900 dark:hover:text-zinc-100" href={DATASET.url} rel="noreferrer" target="_blank">
          {DATASET.title}
        </a>
      </p>
      {schema.map((t, i) => (
        <details
          className="group overflow-hidden rounded-[10px] border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-950"
          key={t.table}
          open={i === 0}
        >
          <summary className="flex cursor-pointer list-none items-center gap-1.5 px-2.5 py-2 text-[12.5px] hover:bg-zinc-50 dark:hover:bg-zinc-900 [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden className="size-3.5 shrink-0 text-zinc-400 transition-transform group-open:rotate-90" />
            <b className="font-medium text-zinc-900 dark:text-zinc-100">{t.table}</b>
            <span className="ml-auto text-[11.5px] text-zinc-500">{t.rowCount.toLocaleString("en-US")} rows</span>
          </summary>
          {t.description ? <p className="px-2.5 pb-2 text-[11.5px] text-zinc-500 leading-relaxed">{t.description}</p> : null}
          <table className="w-full text-[12px]">
            <thead className="sr-only">
              <tr>
                <th>Column</th>
                <th>Type</th>
              </tr>
            </thead>
            <tbody>
              {t.columns.map((c) => (
                <tr className="border-zinc-100 border-t dark:border-zinc-800" key={c.name} title={c.sampleValues?.join(", ")}>
                  <td className="px-2.5 py-1">{c.name}</td>
                  <td className="px-2.5 py-1 text-right font-mono text-[11px] text-zinc-400">{c.type.toLowerCase()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ))}
    </div>
  );
}
