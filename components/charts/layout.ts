/**
 * Sizes for charts that must fit any card, from a full-width answer down to one
 * of three charts side by side (about 200px). Pure, so it can be tested without a browser.
 */

/** The width assumed before the card has been measured: the roomy, full-width layout. */
const ASSUMED_WIDTH = 800;
/** Bars always get this share of the card. */
const MIN_PLOT_SHARE = 0.4;
const LEFT_MARGIN = 8;
const MAX_LABEL_WIDTH = 130;
/** About one character of 12px axis text. */
const CHAR_WIDTH = 7;
/** Value labels beside the bars ("R$ 1.19M") need this much room on the right. */
const VALUE_LABEL_ROOM = 72;
const NARROW_RIGHT = 16;
/** Below this width there's no room for value labels next to the bars. */
const VALUE_LABELS_FROM = 320;
/** Below this width a pie's outside labels run past the card's edges. */
const PIE_LABELS_FROM = 300;

export type BarLayout = {
  /** Width of the category labels' column. */
  labelWidth: number;
  rightMargin: number;
  /** Whether each bar's value is written beside it. */
  valueLabels: boolean;
  /** Names longer than this are cut short with "…"; null keeps them whole (they wrap). */
  maxLabelChars: number | null;
};

/** Layout for horizontal bars in a card `width` px wide, with names up to `longestName` characters. */
export function barLayout({ width, longestName, valueLabels }: { width: number | undefined; longestName: number; valueLabels: boolean }): BarLayout {
  const w = width ?? ASSUMED_WIDTH;
  const labelsFit = valueLabels && w >= VALUE_LABELS_FROM;
  const rightMargin = labelsFit ? VALUE_LABEL_ROOM : NARROW_RIGHT;
  const wanted = Math.min(MAX_LABEL_WIDTH, longestName * CHAR_WIDTH + 16);
  const room = Math.floor(w - rightMargin - LEFT_MARGIN - Math.ceil(w * MIN_PLOT_SHARE));
  const labelWidth = Math.max(0, Math.min(wanted, room));
  const squeezed = labelWidth < wanted;
  return {
    labelWidth,
    rightMargin,
    valueLabels: labelsFit,
    maxLabelChars: squeezed ? Math.max(3, Math.floor((labelWidth - 16) / CHAR_WIDTH)) : null,
  };
}

/** Cuts `name` to `max` characters, ending in "…", when it is longer. */
export function truncateLabel(name: string, max: number): string {
  return name.length > max ? `${name.slice(0, Math.max(1, max - 1))}…` : name;
}

/** Whether a pie in a card `width` px wide has room for its slice labels. */
export function pieLayout(width: number | undefined): { labels: boolean } {
  return { labels: (width ?? ASSUMED_WIDTH) >= PIE_LABELS_FROM };
}

/** Below this width a value axis can't show "R$ 140K" legibly, so it's hidden; hover cards still give values. */
const MIN_VALUE_AXIS = 48;
/** A value axis takes at most this share of the card. */
const MAX_VALUE_AXIS_SHARE = 0.4;

/** The value axis of line, area, scatter and upright bar charts in a card `width` px wide. */
export function valueAxis(width: number | undefined, format: string | undefined): { width: number; hide: boolean } {
  // Wide enough that "R$ 1.26M" stays on one line; Recharts wraps tick text that doesn't fit.
  const full = format === "currency" ? 80 : 56;
  const cap = Math.floor((width ?? ASSUMED_WIDTH) * MAX_VALUE_AXIS_SHARE);
  if (full <= cap) return { width: full, hide: false };
  return cap >= MIN_VALUE_AXIS ? { width: cap, hide: false } : { width: 0, hide: true };
}
