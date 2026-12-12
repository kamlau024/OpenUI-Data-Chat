import { describe, expect, it } from "vitest";
import { createPromptHistory, MAX_PROMPTS, startWalk, stepHistory } from "@/lib/client/prompt-history";

const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};

describe("createPromptHistory", () => {
  it("remembers prompts, oldest first, across instances", () => {
    const store = memory();
    createPromptHistory(store).add("one");
    createPromptHistory(store).add("two");
    expect(createPromptHistory(store).list()).toEqual(["one", "two"]);
  });

  it("skips blanks and immediate repeats, such as a retry", () => {
    const h = createPromptHistory(memory());
    for (const p of ["one", "one", "  ", "two", "one"]) h.add(p);
    expect(h.list()).toEqual(["one", "two", "one"]);
  });

  it("keeps only the latest prompts", () => {
    const h = createPromptHistory(memory());
    for (let i = 0; i < MAX_PROMPTS + 5; i++) h.add(`p${i}`);
    expect(h.list()).toHaveLength(MAX_PROMPTS);
    expect(h.list()[0]).toBe("p5");
  });

  it("ignores damaged data and survives a full store", () => {
    const store = memory();
    const h = createPromptHistory(store);
    h.add("one");
    const [key] = store.data.keys();
    for (const bad of ["{oops", '{"a":1}', "[1,2]"]) {
      store.data.set(key, bad);
      expect(h.list()).toEqual([]);
    }
    const full = createPromptHistory({ ...memory(), setItem: () => { throw new Error("quota"); } });
    expect(() => full.add("one")).not.toThrow();
  });
});

describe("stepHistory", () => {
  const prompts = ["first", "second", "third"];
  /** Presses keys in order, as an input would, and returns what it shows after each. */
  const press = (keys: ("up" | "down")[], typed = "", caret = typed.length) => {
    let walk = startWalk;
    let value = typed;
    let at = caret;
    return keys.map((key) => {
      const next = stepHistory({ key, value, caret: at, walk, prompts });
      if (next) {
        ({ walk, value } = next);
        at = value.length;
      }
      return next ? value : null;
    });
  };

  it("walks back one prompt per press and stops at the oldest", () => {
    expect(press(["up", "up", "up", "up"])).toEqual(["third", "second", "first", "first"]);
  });

  it("walks forward again and gives back the unsent draft", () => {
    expect(press(["up", "up", "down", "down"], "my draft")).toEqual(["third", "second", "third", "my draft"]);
  });

  it("leaves Down alone when not walking, and Up alone with no history", () => {
    expect(press(["down"])).toEqual([null]);
    expect(stepHistory({ key: "up", value: "", caret: 0, walk: startWalk, prompts: [] })).toBeNull();
  });

  it("lets Up move the caret inside multi-line text until it reaches the first line", () => {
    expect(press(["up"], "line 1\nline 2")).toEqual([null]);
    expect(press(["up"], "line 1\nline 2", 3)).toEqual(["third"]);
  });

  it("keeps walking past a recalled multi-line prompt", () => {
    const multi = ["first", "a\nb"];
    const one = stepHistory({ key: "up", value: "", caret: 0, walk: startWalk, prompts: multi })!;
    expect(one.value).toBe("a\nb");
    expect(stepHistory({ key: "up", value: one.value, caret: 3, walk: one.walk, prompts: multi })?.value).toBe("first");
  });

  it("treats an edited recall as a new draft", () => {
    const one = stepHistory({ key: "up", value: "", caret: 0, walk: startWalk, prompts })!;
    const two = stepHistory({ key: "up", value: "third, edited", caret: 13, walk: one.walk, prompts })!;
    expect(two.value).toBe("third");
    expect(stepHistory({ key: "down", value: two.value, caret: 5, walk: two.walk, prompts })?.value).toBe("third, edited");
  });
});
