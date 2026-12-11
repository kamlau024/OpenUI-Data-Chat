import type { Theme } from "@openuidev/intelligent-ui-library";

/** Kokonut's palette for OpenUI's charts and cards: indigo, then fuchsia, then cooler accents. */
const CHARTS = {
  intelligentChart1: "#6366f1", // indigo-500
  intelligentChart2: "#d946ef", // fuchsia-500
  intelligentChart3: "#38bdf8", // sky-400
  intelligentChart4: "#f59e0b", // amber-500
  intelligentChart5: "#10b981", // emerald-500
  intelligentChart6: "#a1a1aa", // zinc-400
};
const RADII = { intelligentRadiusLg: "14px", intelligentRadiusXl: "14px" };

export const lightTheme: Theme = {
  ...CHARTS,
  ...RADII,
  intelligentCanvas: "#ffffff",
  intelligentSurface: "#fafafa", // zinc-50
  intelligentSurfaceStrong: "#f4f4f5", // zinc-100
  intelligentInk: "#18181b", // zinc-900
  intelligentMuted: "#71717a", // zinc-500
  intelligentFaint: "#a1a1aa", // zinc-400
  intelligentBorder: "#e4e4e7", // zinc-200
  intelligentBorderStrong: "#d4d4d8", // zinc-300
};

export const darkTheme: Theme = {
  ...CHARTS,
  ...RADII,
  intelligentChart1: "#818cf8", // indigo-400 reads better on near-black
  intelligentChart2: "#e879f9", // fuchsia-400
  intelligentCanvas: "#09090b", // zinc-950
  intelligentSurface: "#18181b", // zinc-900
  intelligentSurfaceStrong: "#27272a", // zinc-800
  intelligentInk: "#fafafa",
  intelligentMuted: "#a1a1aa",
  intelligentFaint: "#71717a",
  intelligentBorder: "#27272a",
  intelligentBorderStrong: "#3f3f46",
};
