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
