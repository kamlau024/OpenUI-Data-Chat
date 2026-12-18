/** A line that assigns an OpenUI statement, such as `root = Col([...])`. */
const STATEMENT = /^\s*[A-Za-z_]\w*\s*=/m;
/** A first line that may still turn into a statement or a code fence as more text streams in. */
const MAY_BECOME_CODE = /^\s*([A-Za-z_]\w*\s*=?\s*|`{1,3}.*)$/;

/**
 * True when the model answered in plain sentences instead of OpenUI Lang.
 * OpenUI's renderer shows nothing for such an answer, so the app shows the
 * text itself rather than a blank space.
 */
export function isProseAnswer(content: string): boolean {
  const firstLine = content.trimStart().split("\n")[0] ?? "";
  if (!firstLine.trim()) return false;
  if (STATEMENT.test(content)) return false;
  return !MAY_BECOME_CODE.test(firstLine);
}
