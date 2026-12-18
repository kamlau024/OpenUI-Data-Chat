"use client";

import { X } from "lucide-react";
import { useEffect } from "react";
import { cn } from "@/lib/utils";

/** A slide-out panel for phones. Closes on the backdrop, the X button, or Escape. */
export function Drawer({
  open,
  side,
  label,
  onClose,
  children,
}: {
  open: boolean;
  side: "left" | "right";
  label: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <div aria-hidden={!open} className={cn("fixed inset-0 z-50", !open && "pointer-events-none")}>
      <div
        className={cn("absolute inset-0 bg-zinc-950/40 transition-opacity", open ? "opacity-100" : "opacity-0")}
        onClick={onClose}
      />
      <div
        aria-label={label}
        aria-modal="true"
        className={cn(
          "absolute top-0 bottom-0 flex w-[85vw] max-w-[380px] flex-col overflow-y-auto bg-zinc-50 shadow-xl transition-transform duration-200 dark:bg-zinc-900",
          side === "left" ? "left-0" : "right-0",
          open ? "translate-x-0" : side === "left" ? "-translate-x-full" : "translate-x-full"
        )}
        role="dialog"
      >
        <button
          aria-label="Close"
          className="absolute top-2.5 right-2.5 rounded-md p-1 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800"
          onClick={onClose}
          type="button"
        >
          <X className="size-4" />
        </button>
        {open ? children : null}
      </div>
    </div>
  );
}
