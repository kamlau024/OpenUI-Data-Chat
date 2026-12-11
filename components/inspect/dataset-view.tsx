"use client";

import { useEffect, useState } from "react";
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
    <div className="flex flex-col gap-4">
      {schema.map((t) => (
        <div className="flex flex-col gap-2" key={t.table}>
          <p className="text-[12.5px] text-zinc-600 dark:text-zinc-300">
            One table, <b className="text-zinc-900 dark:text-zinc-100">{t.table}</b> · {t.rowCount.toLocaleString("en-US")} rows ·{" "}
            {t.columns.length} columns
          </p>
          <div className="overflow-hidden rounded-[10px] border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-950">
            <table className="w-full text-[12px]">
              <thead className="bg-zinc-50 dark:bg-zinc-900">
                <tr>
                  <th className="px-2.5 py-1.5 text-left font-medium text-zinc-500">Column</th>
                  <th className="px-2.5 py-1.5 text-left font-medium text-zinc-500">Type</th>
                </tr>
              </thead>
              <tbody>
                {t.columns.map((c) => (
                  <tr className="border-zinc-100 border-t dark:border-zinc-800" key={c.name} title={c.sampleValues?.join(", ")}>
                    <td className="px-2.5 py-1">{c.name}</td>
                    <td className="px-2.5 py-1 font-mono text-[11px] text-zinc-400">{c.type.toLowerCase()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
