"use client";

import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { clampWidth, keyStep, PANEL_LIMITS, type PanelSide } from "@/lib/client/panels";
import { cn } from "@/lib/utils";

/**
 * The drag bar on a side panel's inner edge. It sits inside the panel's
 * (relative) aside: on the right edge of the chat list, the left edge of the
 * "How this was answered" panel. Widths are reported as they change and
 * committed (saved) when the drag or key press ends.
 */
export function ResizeHandle({
  side,
  width,
  room,
  label,
  onResize,
  onCommit,
  onReset,
}: {
  side: PanelSide;
  width: number;
  /** The most the panel can be drawn at now (the chat keeps its minimum); drags and keys stop there. */
  room?: number;
  label: string;
  onResize: (px: number) => void;
  onCommit: (px: number) => void;
  onReset: () => void;
}) {
  const drag = useRef<{ x: number; width: number; last: number; moved: boolean } | null>(null);
  const [dragging, setDragging] = useState(false);
  const { min, max } = PANEL_LIMITS[side];

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault(); // no text selection while dragging
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, width, last: width, moved: false };
    setDragging(true);
  };

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (dx === 0) return;
    d.moved = true;
    d.last = clampWidth(side, side === "left" ? d.width + dx : d.width - dx, room);
    onResize(d.last);
  };

  const up = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    setDragging(false);
    // A click without a drag saves nothing, so a panel squeezed by a narrow
    // window keeps its saved width.
    if (d.moved) onCommit(d.last);
  };

  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = keyStep(side, width, e.key, room);
    if (next === null) return;
    e.preventDefault();
    onResize(next);
    onCommit(next);
  };

  return (
    <div
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemax={max}
      aria-valuemin={min}
      aria-valuenow={width}
      className={cn(
        "group/handle absolute top-0 z-10 flex h-full w-1.5 cursor-col-resize touch-none justify-center outline-hidden",
        side === "left" ? "-right-[3px]" : "-left-[3px]"
      )}
      onDoubleClick={onReset}
      onKeyDown={key}
      onLostPointerCapture={up}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      role="separator"
      tabIndex={0}
      title="Drag to resize, double-click to reset"
    >
      <span
        className={cn(
          "h-full w-px bg-transparent transition-colors group-hover/handle:bg-indigo-400 group-focus-visible/handle:bg-indigo-500",
          dragging && "bg-indigo-500"
        )}
      />
    </div>
  );
}
