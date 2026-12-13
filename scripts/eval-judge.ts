/**
 * Tests the judge: Langfuse grades 12 saved answers that are known to be right
 * or wrong, with the prompt in this checkout. Exits 1 if the judge isn't good enough.
 * Usage: pnpm eval:judge
 */
import type { LangfuseClient } from "@langfuse/client";
import { JUDGE_MODEL, JUDGE_SCORE } from "@/lib/evals/judge";
import { isRecordingOn } from "@/lib/observability/is-recording-on";
import { judgeCases, meetsBar } from "./judge-cases";
import { applyTestResult, CALIBRATION_DATASET, langfuseJudgeApi, syncJudge } from "./judge-sync";
import { loadLocalEnv, localVersion, runName, saveRun, withLangfuse } from "./langfuse-run";

const WAIT_MS = 180_000;
const POLL_MS = 5_000;

type Verdict = { verdict: string; comment: string };

/** Langfuse grades in the background, so ask until every answer has a verdict or time is up. */
async function waitForVerdicts(client: LangfuseClient, traceIds: string[]): Promise<Map<string, Verdict>> {
  const verdicts = new Map<string, Verdict>();
  const deadline = Date.now() + WAIT_MS;
  while (verdicts.size < traceIds.length && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    const { data } = await client.api.scores.getMany({ name: JUDGE_SCORE, traceId: traceIds.join(","), fields: "details,subject", limit: 100 });
    for (const score of data) {
      const subject = score.subject;
      const traceId = subject?.kind === "observation" ? subject.traceId : subject?.id;
      if (traceId) verdicts.set(traceId, { verdict: String(score.value), comment: score.comment ?? "" });
    }
  }
  return verdicts;
}

async function main() {
  loadLocalEnv();
  if (!isRecordingOn()) throw new Error("Set the three LANGFUSE_* variables in .env.local first (see .env.example).");

  const { results, good, live } = await withLangfuse(async (client) => {
    const api = langfuseJudgeApi(client);
    const { wasLive } = await syncJudge(api, { live: "keep" });
    const run = await saveRun(client, {
      dataset: CALIBRATION_DATASET,
      runName: runName({ model: JUDGE_MODEL, commit: localVersion().commit, now: new Date() }),
      metadata: { judge: JUDGE_MODEL },
      items: judgeCases.map(({ id, right, why, record }) => ({
        id,
        input: record.input,
        output: record.output,
        metadata: record.metadata, // where the judge reads the SQL and rows
        expectedOutput: { right, why }, // never mapped into the judge's prompt
      })),
    });
    console.log(`Saved to Langfuse: ${run.experimentUrl ?? run.runName}\nWaiting for ${judgeCases.length} verdicts (up to ${WAIT_MS / 60_000} minutes)…\n`);

    const traces = new Map(run.itemResults.map((r) => [(r.item as { id: string }).id, r.traceId ?? ""]));
    const verdicts = await waitForVerdicts(client, [...traces.values()]);
    const results = judgeCases.map((c) => ({ ...c, graded: verdicts.get(traces.get(`${CALIBRATION_DATASET}-${c.id}`) ?? "") }));
    const good = meetsBar(results.map(({ right, graded }) => ({ right, verdict: graded?.verdict ?? null })));
    return { results, good, live: await applyTestResult(api, { passed: good, wasLive }) };
  });

  for (const { id, right, graded } of results) {
    const ok = meetsBar([{ right, verdict: graded?.verdict ?? null }]);
    console.log(`${ok ? "PASS" : "FAIL"}  ${id.padEnd(24)} ${graded?.verdict ?? "no verdict"}${graded?.comment ? `\n      ${graded.comment}` : ""}`);
  }
  console.log(good ? "\nThe judge is good enough to grade live answers." : "\nThe judge is not good enough yet.");
  console.log(`Live grading is ${live ? "ON" : "off"}.${good && !live ? " To start it: pnpm judge:sync --live on" : ""}`);
  process.exitCode = good ? 0 : 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : "Unknown error");
  process.exitCode = 1;
});
