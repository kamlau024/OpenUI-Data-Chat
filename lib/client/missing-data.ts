/**
 * The model sometimes names a data variable in a chart or table and never
 * writes it, so the component drops out and its Card shows only a title.
 * Once the answer has finished, a name the parser still can't resolve was
 * never written: drop the Card around whatever uses it (or the statement
 * itself, when no Card holds it), so the visitor sees no empty card.
 */

type Statement = { name: string; text: string };

const STATEMENT_START = /^([A-Za-z_]\w*)\s*=/;

/** Split an answer into its statements; a line that doesn't start one continues the one before. */
function statements(content: string): Statement[] {
  const out: Statement[] = [];
  for (const line of content.split("\n")) {
    const m = line.match(STATEMENT_START);
    if (m) out.push({ name: m[1], text: line });
    else if (out.length) out[out.length - 1].text += `\n${line}`;
  }
  return out;
}

/** The statement's expression with its quoted strings blanked, so words inside text never count as names. */
function code(s: Statement): string {
  return s.text.slice(s.text.indexOf("=") + 1).replace(/"(?:[^"\\]|\\.)*"/g, '""');
}

const uses = (s: Statement, name: string) => new RegExp(`(?<![\\w.$@])${name}(?![\\w])`).test(code(s));
const isCard = (s: Statement) => /^\s*Card\s*\(/.test(code(s));

export function dropMissingData(content: string, unresolved: readonly string[]): string {
  if (unresolved.length === 0) return content;
  const all = statements(content);
  if (all.length === 0) return content;
  const root = all[0].name;
  const drop = new Set<string>();

  for (const missing of unresolved) {
    for (const user of all.filter((s) => uses(s, missing))) {
      // Climb from the statement that uses the missing data to the nearest Card holding it.
      let target: Statement | undefined;
      for (let s: Statement | undefined = user, seen = new Set<string>(); s && !seen.has(s.name); ) {
        seen.add(s.name);
        if (isCard(s)) { target = s; break; }
        const current: Statement = s;
        s = all.find((p) => p.name !== current.name && uses(p, current.name));
      }
      target ??= user;
      if (target.name !== root) drop.add(target.name);
    }
  }

  if (drop.size === 0) return content;
  return all.filter((s) => !drop.has(s.name)).map((s) => s.text).join("\n");
}

/** Split text into quoted strings and the code between them, so edits never land inside text. */
function segments(text: string): { code: boolean; text: string }[] {
  const out: { code: boolean; text: string }[] = [];
  const re = /"(?:[^"\\]|\\.)*"/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    out.push({ code: true, text: text.slice(last, m.index) }, { code: false, text: m[0] });
    last = m.index + m[0].length;
  }
  out.push({ code: true, text: text.slice(last) });
  return out;
}

const word = (name: string) => new RegExp(`(?<![\\w.$@])${name}(?![\\w])`);

/** Replace a name in the code of a statement, never inside its quoted text. */
function renameIn(text: string, from: string, to: string): string {
  return segments(text).map((s) => (s.code ? s.text.replace(new RegExp(word(from).source, "g"), to) : s.text)).join("");
}

/** Add names to the end of the statement's first list, e.g. Col([a, b], 4) → Col([a, b, c], 4). */
function appendToList(text: string, names: string[]): string {
  let depth = 0;
  let pos = 0;
  for (const s of segments(text)) {
    if (s.code) {
      for (let i = 0; i < s.text.length; i++) {
        const ch = s.text[i];
        if (ch === "[") depth++;
        else if (ch === "]" && --depth === 0) {
          const at = pos + i;
          const before = text.slice(0, at);
          const sep = /\[\s*$/.test(before) ? "" : ", ";
          return `${before}${sep}${names.join(", ")}${text.slice(at)}`;
        }
      }
    }
    pos += s.text.length;
  }
  return text;
}

const STEM = /(Card|Chart|Table|Section|Panel|Block|Widget|View|Box)$/i;
const stem = (name: string) => name.replace(STEM, "").toLowerCase();
const isVisual = (s: Statement) => /^\s*(Chart|Table|Card)\s*\(/.test(code(s));

/**
 * The model sometimes lists a name in the page layout and writes the chart
 * under another name (stateTrendCard in the layout, stateTrendChart written),
 * so the chart is fetched and written but never shown. When the finished
 * root lists names that were never written, put the unused charts, tables
 * and cards back: in place of the name with the same stem, or at the end.
 */
export function reattachOrphans(content: string, unresolved: readonly string[], orphaned: readonly string[]): string {
  const all = statements(content);
  if (all.length === 0) return content;
  const root = all[0];
  const missing = unresolved.filter((n) => uses(root, n));
  if (missing.length === 0) return content;
  const spare = all.filter((s) => s !== root && orphaned.includes(s.name) && isVisual(s)).map((s) => s.name);
  if (spare.length === 0) return content;

  let rootText = root.text;
  const left = [...spare];
  for (const name of missing) {
    const i = left.findIndex((o) => stem(o) === stem(name));
    if (i >= 0) rootText = renameIn(rootText, name, left.splice(i, 1)[0]);
  }
  if (left.length) rootText = appendToList(rootText, left);
  return [rootText, ...all.slice(1).map((s) => s.text)].join("\n");
}
