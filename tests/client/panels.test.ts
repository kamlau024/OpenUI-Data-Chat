import { describe, expect, it } from "vitest";
import { clampWidth, createPanelStore, defaultWidth, fitWidths, keyStep, parsePanels } from "@/lib/client/panels";
import { STORAGE_PREFIX, type KeyValueStore } from "@/lib/client/threads-storage";

function memoryStore(seed: Record<string, string> = {}): KeyValueStore {
  const data = new Map(Object.entries(seed));
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}
const KEY = `${STORAGE_PREFIX}:panels`;
const open = { left: { collapsed: false }, right: { collapsed: false } };

describe("clampWidth", () => {
  it("keeps widths inside each panel's limits, in whole pixels", () => {
    expect(clampWidth("left", 100)).toBe(160);
    expect(clampWidth("left", 999)).toBe(400);
    expect(clampWidth("right", 300.6)).toBe(301);
    expect(clampWidth("right", 600, 340)).toBe(340);
    expect(clampWidth("right", 200, 100)).toBe(260); // the minimum wins
  });
});

describe("defaultWidth", () => {
  it("matches today's widths, wider on 2xl screens", () => {
    expect(defaultWidth("left", 1280)).toBe(200);
    expect(defaultWidth("left", 1536)).toBe(260);
    expect(defaultWidth("right", 1280)).toBe(300);
    expect(defaultWidth("right", 1600)).toBe(400);
  });
});

describe("parsePanels", () => {
  it("falls back to open panels at default widths for missing or broken data", () => {
    expect(parsePanels(null)).toEqual(open);
    expect(parsePanels("not json")).toEqual(open);
    expect(parsePanels("[]")).toEqual(open);
    expect(parsePanels('{"left":{"width":"wide"},"right":7}')).toEqual(open);
  });

  it("clamps saved widths and keeps the collapsed flags", () => {
    expect(parsePanels('{"left":{"width":20,"collapsed":true},"right":{"width":5000}}')).toEqual({
      left: { width: 160, collapsed: true },
      right: { width: 640, collapsed: false },
    });
  });
});

describe("fitWidths", () => {
  it("leaves widths alone when the middle column has room", () => {
    expect(fitWidths({ left: 200, right: 300 }, 1280)).toEqual({ left: 200, right: 300 });
  });

  it("trims the right panel first so the middle keeps 360px", () => {
    expect(fitWidths({ left: 400, right: 640 }, 1100)).toEqual({ left: 400, right: 340 });
  });

  it("then trims the left panel once the right one is at its minimum", () => {
    expect(fitWidths({ left: 400, right: 640 }, 900)).toEqual({ left: 280, right: 260 });
  });

  it("ignores a hidden panel", () => {
    expect(fitWidths({ left: 400, right: 0 }, 700)).toEqual({ left: 340, right: 0 });
  });

  it("never goes below a panel's minimum", () => {
    expect(fitWidths({ left: 400, right: 0 }, 400)).toEqual({ left: 160, right: 0 });
  });
});

describe("createPanelStore", () => {
  it("saves and reads back the panels under one key", () => {
    const store = memoryStore();
    const saved = { left: { width: 240, collapsed: false }, right: { collapsed: true } };
    createPanelStore(store).set(saved);
    expect(JSON.parse(store.getItem(KEY)!)).toEqual(saved);
    expect(createPanelStore(store).get()).toEqual(saved);
  });

  it("still works for the visit when storage is blocked", () => {
    const blocked: KeyValueStore = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {},
    };
    const panels = createPanelStore(blocked);
    expect(panels.get()).toEqual(open);
    panels.set({ left: { collapsed: true }, right: { collapsed: false } });
    expect(panels.get().left.collapsed).toBe(true);
  });
});

describe("keyStep", () => {
  it("moves 16px with the arrows, toward the chat growing the panel", () => {
    expect(keyStep("left", 200, "ArrowRight")).toBe(216);
    expect(keyStep("left", 200, "ArrowLeft")).toBe(184);
    expect(keyStep("right", 300, "ArrowLeft")).toBe(316);
  });

  it("stops at the limits", () => {
    expect(keyStep("right", 270, "ArrowRight")).toBe(260);
  });

  it("jumps to the limits with Home and End", () => {
    expect(keyStep("left", 200, "Home")).toBe(160);
    expect(keyStep("left", 200, "End")).toBe(400);
  });

  it("stops at the room left on screen when that is below the limit", () => {
    expect(keyStep("right", 340, "ArrowLeft", 340)).toBe(340);
    expect(keyStep("right", 300, "End", 340)).toBe(340);
  });

  it("ignores other keys", () => {
    expect(keyStep("left", 200, "a")).toBeNull();
  });
});
