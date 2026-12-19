"use client";

import { createContext, useContext } from "react";

/**
 * selectedId: the answer the visitor clicked (marked in the chat).
 * activeId: the answer the "How this was answered" panel is on: the clicked
 * one, or the one the chat has scrolled to. null for both = follow the newest.
 * select() sets both; view() (from chat scrolling) sets only activeId.
 */
export type Selection = {
  selectedId: string | null;
  select: (id: string | null) => void;
  activeId: string | null;
  view: (id: string | null) => void;
};

export const SelectionContext = createContext<Selection>({ selectedId: null, select: () => {}, activeId: null, view: () => {} });
export const useSelection = () => useContext(SelectionContext);
