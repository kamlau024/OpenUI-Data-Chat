"use client";

import { createContext, useContext } from "react";

/** Which answer the inspect panel shows. null = follow the latest answer. */
export type Selection = { selectedId: string | null; select: (id: string | null) => void };

export const SelectionContext = createContext<Selection>({ selectedId: null, select: () => {} });
export const useSelection = () => useContext(SelectionContext);
