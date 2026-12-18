import { describe, expect, it } from "vitest";
import { createChartStyleStore } from "@/lib/client/chart-style";
import { STORAGE_PREFIX, type KeyValueStore } from "@/lib/client/threads-storage";

function memoryStore(seed: Record<string, string> = {}): KeyValueStore {
  const data = new Map(Object.entries(seed));
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
}
const KEY = `${STORAGE_PREFIX}:chart-style`;

describe("createChartStyleStore", () => {
  it("starts on Recharts", () => {
    expect(createChartStyleStore(memoryStore()).get()).toBe("recharts");
  });

  it("remembers the choice", () => {
    const store = memoryStore();
    createChartStyleStore(store).set("openui");
    expect(createChartStyleStore(store).get()).toBe("openui");
    expect(store.getItem(KEY)).toBe("openui");
  });

  it("reads an unknown value as Recharts", () => {
    expect(createChartStyleStore(memoryStore({ [KEY]: "plotly" })).get()).toBe("recharts");
  });

  it("keeps working when storage throws", () => {
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {},
    };
    const styles = createChartStyleStore(broken);
    expect(styles.get()).toBe("recharts");
    styles.set("openui");
    expect(styles.get()).toBe("openui");
  });
});
