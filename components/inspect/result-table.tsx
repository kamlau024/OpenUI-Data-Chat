import type { JsonCell } from "@/lib/data/types";

const fmt = (v: JsonCell) =>
  v === null ? "—" : typeof v === "number" ? v.toLocaleString("en-US", { maximumFractionDigits: 2 }) : String(v);

export function ResultTable({ columns, rows }: { columns: string[]; rows: Record<string, JsonCell>[] }) {
  return (
    <div className="max-h-72 overflow-auto rounded-[10px] border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-950">
      <table className="w-full border-collapse text-[12px]">
        <thead className="sticky top-0 bg-zinc-50 dark:bg-zinc-900">
          <tr>
            {columns.map((c) => (
              <th className="border-zinc-200 border-b px-2.5 py-1.5 text-left font-medium text-zinc-500 dark:border-zinc-700" key={c}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr className="border-zinc-100 border-b last:border-0 dark:border-zinc-800" key={i}>
              {columns.map((c) => (
                <td className={`px-2.5 py-1.5 tabular-nums ${typeof r[c] === "number" ? "text-right" : ""}`} key={c}>
                  {fmt(r[c])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
