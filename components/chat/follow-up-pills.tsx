"use client";

import { CornerDownRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";

/** Suggested next questions, shown above the input once an answer has finished. */
export function FollowUpPills({ suggestions, onPick }: { suggestions: string[]; onPick: (text: string) => void }) {
  return (
    <AnimatePresence mode="wait">
      {suggestions.length > 0 ? (
        <motion.div
          animate={{ opacity: 1, y: 0 }}
          aria-label="Suggested follow-up questions"
          className="flex flex-wrap items-center gap-1.5 px-3 pt-2"
          exit={{ opacity: 0, y: 4 }}
          initial={{ opacity: 0, y: 6 }}
          key={suggestions.join("|")}
          role="group"
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        >
          <CornerDownRight aria-hidden className="size-3.5 shrink-0 text-zinc-400" />
          {suggestions.map((text, i) => (
            <motion.button
              animate={{ opacity: 1, y: 0 }}
              className="rounded-full border border-zinc-200 bg-white px-3 py-1 text-[13px] text-zinc-700 shadow-[0_1px_1px_rgb(0_0_0/0.03)] transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-indigo-500/50 dark:hover:bg-indigo-500/10 dark:hover:text-indigo-300"
              initial={{ opacity: 0, y: 4 }}
              key={text}
              onClick={() => onPick(text)}
              transition={{ delay: 0.05 * i, duration: 0.2 }}
              type="button"
            >
              {text}
            </motion.button>
          ))}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
