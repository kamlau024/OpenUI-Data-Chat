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
