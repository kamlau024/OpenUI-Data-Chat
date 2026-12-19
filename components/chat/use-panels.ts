"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  clampWidth,
  createPanelStore,
  defaultWidth,
  fitWidths,
  MIN_MIDDLE,
  PANEL_LIMITS,
  type Panels,
  type PanelSide,
} from "@/lib/client/panels";
import type { KeyValueStore } from "@/lib/client/threads-storage";

const windowWidthNow = () => (typeof window === "undefined" ? 1280 : window.innerWidth);

/**
 * The side panels' layout. AppShell renders in the browser only, so the saved
 * layout is read before the first paint and nothing jumps.
 */
export function usePanels(store: KeyValueStore) {
  const panelStore = useMemo(() => createPanelStore(store), [store]);
  const [saved, setSaved] = useState<Panels>(() => panelStore.get());
  const [windowWidth, setWindowWidth] = useState(windowWidthNow);

  useEffect(() => {
    const onResize = () => setWindowWidth(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const shown: Record<PanelSide, boolean> = {
    left: !saved.left.collapsed && windowWidth >= PANEL_LIMITS.left.breakpoint,
    right: !saved.right.collapsed && windowWidth >= PANEL_LIMITS.right.breakpoint,
  };
  const wanted = (side: PanelSide) => (shown[side] ? (saved[side].width ?? defaultWidth(side, windowWidth)) : 0);
  const width = fitWidths({ left: wanted("left"), right: wanted("right") }, windowWidth);

  const update = useCallback(
    (side: PanelSide, change: (p: Panels[PanelSide]) => Panels[PanelSide], save: boolean) => {
      setSaved((prev) => {
        const next = { ...prev, [side]: change(prev[side]) };
        if (save) panelStore.set(next);
        return next;
      });
    },
    [panelStore]
  );

  const resize = useCallback(
    (side: PanelSide, px: number) => update(side, (p) => ({ ...p, width: clampWidth(side, px) }), false),
    [update]
  );
  const commit = useCallback(
    (side: PanelSide, px: number) => update(side, (p) => ({ ...p, width: clampWidth(side, px) }), true),
    [update]
  );
  const reset = useCallback((side: PanelSide) => update(side, (p) => ({ collapsed: p.collapsed }), true), [update]);
  const toggle = useCallback((side: PanelSide) => update(side, (p) => ({ ...p, collapsed: !p.collapsed }), true), [update]);

  /** Whether this window is wide enough to show the panel beside the chat (otherwise it opens as a drawer). */
  const fits = (side: PanelSide) => windowWidth >= PANEL_LIMITS[side].breakpoint;
  /** The most a panel can be drawn at now, so the chat keeps MIN_MIDDLE. */
  const room = (side: PanelSide) => windowWidth - width[side === "left" ? "right" : "left"] - MIN_MIDDLE;

  return { saved, shown, width, windowWidth, fits, room, resize, commit, reset, toggle };
}
