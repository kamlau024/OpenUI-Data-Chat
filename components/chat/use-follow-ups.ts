"use client";

import { useEffect, useState } from "react";
import type { FollowUpTarget } from "@/lib/client/chat-view";
import { fetchSuggestions, type SuggestionCache } from "@/lib/client/suggestions";

/**
 * Follow-up suggestions for the latest answer: from the cache when this answer
 * already has some, otherwise one request to /api/suggest.
 */
export function useFollowUps(target: FollowUpTarget | null, cache: SuggestionCache): string[] {
  const [fetched, setFetched] = useState<Record<string, string[]>>({});
  const key = target?.key;
  const current = key ? (fetched[key] ?? cache.get(key)) : undefined;
  const question = target?.question;
  const queries = target?.queries.join("\n");
  const findings = target?.findings ?? "";

  useEffect(() => {
    if (!key || !question || current) return;
    let live = true;
    void fetchSuggestions({ question, queries: queries ? queries.split("\n") : [], findings }).then((list) => {
      // Empty results stay in memory only, so a later visit can try again.
      if (list.length) cache.set(key, list);
      if (live) setFetched((f) => ({ ...f, [key]: list }));
    });
    return () => {
      live = false;
    };
  }, [key, question, queries, findings, current, cache]);

  return current ?? [];
}
