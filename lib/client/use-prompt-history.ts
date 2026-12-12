import { type KeyboardEvent, useRef } from "react";
import { startWalk, stepHistory } from "./prompt-history";

/**
 * Up and Down walk through earlier prompts, like a terminal.
 * Returns a key handler that says whether it used the key.
 */
export function usePromptHistory(getPrompts: (() => string[]) | undefined, setValue: (value: string) => void) {
  const walk = useRef(startWalk);

  return (event: KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>): boolean => {
    if (!getPrompts || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return false;
    // Leave selecting, jumping and picking characters (IME) to the browser.
    if (event.shiftKey || event.altKey || event.metaKey || event.ctrlKey || event.nativeEvent.isComposing) return false;
    const el = event.currentTarget;
    const next = stepHistory({
      key: event.key === "ArrowUp" ? "up" : "down",
      value: el.value,
      caret: el.selectionStart ?? el.value.length,
      walk: walk.current,
      prompts: getPrompts(),
    });
    if (!next) return false;
    event.preventDefault();
    walk.current = next.walk;
    setValue(next.value);
    // Once React has drawn the new text, put the caret at its end.
    requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length));
    return true;
  };
}
