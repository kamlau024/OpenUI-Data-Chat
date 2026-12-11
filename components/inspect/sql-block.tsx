import { tokenizeSql, type SqlToken } from "@/lib/client/sql-tokens";

const COLOR: Record<SqlToken["type"], string> = {
  keyword: "text-indigo-300",
  function: "text-fuchsia-300",
  string: "text-emerald-300",
  number: "text-amber-200",
  comment: "text-zinc-500 italic",
  plain: "",
};

export function SqlBlock({ sql }: { sql: string }) {
  return (
    <pre className="overflow-x-auto whitespace-pre-wrap rounded-[10px] bg-zinc-900 px-3 py-2.5 font-mono text-[11.5px] text-zinc-200 leading-relaxed">
      <code>
        {tokenizeSql(sql).map((t, i) => (
          <span className={COLOR[t.type]} key={i}>
            {t.text}
          </span>
        ))}
      </code>
    </pre>
  );
}
