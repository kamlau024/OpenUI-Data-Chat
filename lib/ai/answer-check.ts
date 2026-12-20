import { createParser, type LibraryJSONSchema } from "@openuidev/lang-core";
import { reattachOrphans } from "@/lib/client/missing-data";
import { isProseAnswer } from "@/lib/client/prose";
import spec from "./generated/spec.json";

export type AnswerCheck = { ok: true } | { ok: false; problems: string[] };

let parser: ReturnType<typeof createParser> | undefined;
const parse = (content: string) => {
  parser ??= createParser(spec.schema as unknown as LibraryJSONSchema, spec.root);
  return parser.parse(content).meta;
};

const MONEY = /^R\$\s?([\d.,]+)$/;

/** The number a cell stands for, or null for text, dashes, nulls and blanks. */
function numberIn(cell: unknown): number | null {
  if (typeof cell === "number") return cell;
  if (typeof cell !== "string") return null;
  const m = cell.trim().match(MONEY);
  return m ? Number(m[1].replace(/[.,]/g, "")) : null;
}

/** Every number in a data literal: rows as objects or as lists of cells. */
function numbersIn(data: unknown): number[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((row) => {
    const cells = Array.isArray(row) ? row : row && typeof row === "object" ? Object.values(row) : [];
    return cells.map(numberIn).filter((n): n is number => n !== null);
  });
}

/**
 * Checks a finished answer for data the model never fetched: names it uses
 * but never wrote (after the same repair the browser applies), and data whose
 * numbers are all 0, which the model writes as placeholders. The server sends
 * a failing answer back to be queried and rewritten.
 */
export function checkAnswer(content: string): AnswerCheck {
  if (!content.trim() || isProseAnswer(content)) return { ok: true };
  const first = parse(content);
  const repaired = reattachOrphans(content, first.unresolved, first.orphaned);
  const problems = parse(repaired).unresolved.map((name) => `${name}: used but never written`);

  for (const line of repaired.split("\n")) {
    const m = line.match(/^([A-Za-z_]\w*)\s*=\s*(\[.*)$/);
    if (!m) continue;
    let data: unknown;
    try {
      data = JSON.parse(m[2]);
    } catch {
      continue; // Not plain data (it builds components or calls functions).
    }
    const numbers = numbersIn(data);
    if (numbers.length > 0 && numbers.every((n) => n === 0)) problems.push(`${m[1]}: every value is 0`);
  }
  return problems.length ? { ok: false, problems } : { ok: true };
}
