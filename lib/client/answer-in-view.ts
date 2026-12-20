/**
 * Which answer the visitor is reading in the chat, so the "How this was
 * answered" panel can follow it. Only the chat drives the panel.
 */

/** An answer's edges, in pixels from the top of the chat viewport. */
export type AnswerBox = { id: string; top: number; bottom: number };

/**
 * The last answer starting above the reading line, or else the first one on
 * screen. Answers scrolled fully above the viewport don't count, so a new
 * question pinned to the top (with every older answer above it) finds nothing.
 */
export function answerInView(boxes: AnswerBox[], line: number): string | null {
  const visible = boxes.filter((b) => b.bottom > 0);
  return visible.findLast((b) => b.top <= line)?.id ?? visible[0]?.id ?? null;
}

/**
 * The panel's next active answer: undefined for no change, null to follow the
 * newest answer (so it keeps following as new answers arrive), or an id.
 */
export function nextActive(inView: string | null, latestId: string | null, current: string | null): string | null | undefined {
  if (inView === null) return undefined;
  const next = inView === latestId ? null : inView;
  return next === current ? undefined : next;
}

/**
 * The panel's active answer after the chat reports what is in view. While a
 * reply is running and the panel follows the newest answer, scrolling is
 * ignored: the chat smooth-scrolls the new question to the top and passes
 * older answers on the way, which must not pull the panel back to them.
 * Written as an update of the previous value so it never reads a stale one.
 */
export function applyView(prev: string | null, inView: string | null, latestId: string | null, running: boolean): string | null {
  if (running && prev === null) return null;
  const next = nextActive(inView, latestId, prev);
  return next === undefined ? prev : next;
}
