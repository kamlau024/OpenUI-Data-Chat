import { describe, expect, it } from "vitest";
import { answerInView, applyView, nextActive } from "@/lib/client/answer-in-view";

describe("answerInView", () => {
  const boxes = [
    { id: "a", top: -300, bottom: 40 },
    { id: "b", top: 60, bottom: 500 },
    { id: "c", top: 520, bottom: 900 },
  ];

  it("picks the last answer that starts above the reading line", () => {
    expect(answerInView(boxes, 240)).toBe("b");
  });

  it("picks the first visible answer when none starts above the line", () => {
    expect(answerInView([{ id: "c", top: 520, bottom: 900 }], 240)).toBe("c");
  });

  it("ignores answers scrolled fully above the viewport", () => {
    expect(answerInView([{ id: "a", top: -500, bottom: -10 }], 240)).toBeNull();
  });

  it("finds nothing in an empty chat", () => {
    expect(answerInView([], 240)).toBeNull();
  });
});

describe("nextActive", () => {
  it("nothing in view keeps the current answer", () => {
    expect(nextActive(null, "c", "a")).toBeUndefined();
  });

  it("the latest answer in view means follow the newest", () => {
    expect(nextActive("c", "c", "a")).toBeNull();
  });

  it("the latest answer in view while already following changes nothing", () => {
    expect(nextActive("c", "c", null)).toBeUndefined();
  });

  it("an older answer in view becomes active", () => {
    expect(nextActive("a", "c", null)).toBe("a");
  });

  it("the same answer again changes nothing", () => {
    expect(nextActive("a", "c", "a")).toBeUndefined();
  });
});

describe("applyView", () => {
  it("keeps following the newest answer while a reply is running, whatever scrolls past", () => {
    // The chat smooth-scrolls a new question to the top, passing older answers on the way.
    let active: string | null = null;
    for (const inView of ["a", "b", null, "c"]) active = applyView(active, inView, "c", true);
    expect(active).toBeNull();
  });

  it("follows the chat when no reply is running", () => {
    expect(applyView(null, "a", "c", false)).toBe("a");
    expect(applyView("a", "c", "c", false)).toBeNull();
    expect(applyView("a", null, "c", false)).toBe("a");
  });

  it("lets the chat move off an older answer even while a reply runs", () => {
    // Only "follow the newest" is protected; a chosen older answer still tracks the chat.
    expect(applyView("a", "b", "c", true)).toBe("b");
  });
});
