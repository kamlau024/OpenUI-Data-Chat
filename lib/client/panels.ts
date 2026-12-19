import { STORAGE_PREFIX, type KeyValueStore } from "./threads-storage";

/**
 * The two side panels' widths and collapsed state, kept per browser
 * (docs/superpowers/specs/2026-12-19-side-panels-design.md).
 */
export type PanelSide = "left" | "right";
/** width is absent until the visitor resizes: the panel then keeps today's responsive default. */
export type PanelState = { width?: number; collapsed: boolean };
export type Panels = Record<PanelSide, PanelState>;

/** Tailwind's 2xl breakpoint, where both panels get wider by default. */
const WIDE = 1536;

export const PANEL_LIMITS: Record<
  PanelSide,
  { min: number; max: number; breakpoint: number; defaults: { base: number; wide: number } }
> = {
  left: { min: 160, max: 400, breakpoint: 768, defaults: { base: 200, wide: 260 } },
  right: { min: 260, max: 640, breakpoint: 1024, defaults: { base: 300, wide: 400 } },
};

/** The chat column never gets narrower than this because of the panels. */
export const MIN_MIDDLE = 360;

const KEY = `${STORAGE_PREFIX}:panels`;

/** room: the most that fits on screen right now, if below the panel's own maximum. The minimum always wins. */
export function clampWidth(side: PanelSide, px: number, room = Number.POSITIVE_INFINITY): number {
  const { min, max } = PANEL_LIMITS[side];
  return Math.round(Math.max(min, Math.min(max, room, px)));
}

export function defaultWidth(side: PanelSide, windowWidth: number): number {
  const { defaults } = PANEL_LIMITS[side];
  return windowWidth >= WIDE ? defaults.wide : defaults.base;
}

const defaults = (): Panels => ({ left: { collapsed: false }, right: { collapsed: false } });

function parseSide(side: PanelSide, value: unknown): PanelState {
  if (!value || typeof value !== "object") return { collapsed: false };
  const { width, collapsed } = value as Record<string, unknown>;
  const state: PanelState = { collapsed: collapsed === true };
  if (typeof width === "number" && Number.isFinite(width)) state.width = clampWidth(side, width);
  return state;
}

/** Anything unreadable falls back to open panels at their default widths. */
export function parsePanels(raw: string | null): Panels {
  if (!raw) return defaults();
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return defaults();
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return defaults();
  const record = data as Record<string, unknown>;
  return { left: parseSide("left", record.left), right: parseSide("right", record.right) };
}

/**
 * The widths to draw, so the chat keeps MIN_MIDDLE: the right panel gives up
 * space first, then the left, neither below its minimum. Widths are what is on
 * screen (0 for a hidden panel); the saved widths are not changed.
 */
export function fitWidths(widths: { left: number; right: number }, windowWidth: number): { left: number; right: number } {
  const fitted = { ...widths };
  let overflow = fitted.left + fitted.right + MIN_MIDDLE - windowWidth;
  for (const side of ["right", "left"] as const) {
    if (overflow <= 0 || fitted[side] === 0) continue;
    const give = Math.min(overflow, Math.max(0, fitted[side] - PANEL_LIMITS[side].min));
    fitted[side] -= give;
    overflow -= give;
  }
  return fitted;
}

/** The visitor's panels, kept in their browser. A blocked store still remembers them for the visit. */
export function createPanelStore(store: KeyValueStore) {
  let current: Panels | null = null;

  return {
    get(): Panels {
      if (current) return current;
      try {
        current = parsePanels(store.getItem(KEY));
      } catch {
        current = defaults();
      }
      return current;
    },
    set(panels: Panels): void {
      current = panels;
      try {
        store.setItem(KEY, JSON.stringify(panels));
      } catch {
        // Storage full or blocked: the layout lasts until the tab closes.
      }
    },
  };
}

const STEP = 16;

/** A keyboard step on a resize handle: arrows move 16px (toward the chat grows the panel), Home and End jump to the limits. */
export function keyStep(side: PanelSide, width: number, key: string, room = Number.POSITIVE_INFINITY): number | null {
  const grow = side === "left" ? "ArrowRight" : "ArrowLeft";
  const shrink = side === "left" ? "ArrowLeft" : "ArrowRight";
  if (key === grow) return clampWidth(side, width + STEP, room);
  if (key === shrink) return clampWidth(side, width - STEP, room);
  if (key === "Home") return PANEL_LIMITS[side].min;
  if (key === "End") return clampWidth(side, PANEL_LIMITS[side].max, room);
  return null;
}

export type PanelStore = ReturnType<typeof createPanelStore>;
