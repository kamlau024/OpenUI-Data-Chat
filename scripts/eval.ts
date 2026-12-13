/**
 * Asks the running app each eval question and checks the answer. With Langfuse
 * keys in .env.local, the run is saved there too.
 * Usage: pnpm dev (in another terminal), then: pnpm eval [baseUrl]
 */
import { isRecordingOn } from "@/lib/observability/is-recording-on";
import { evalCases, parseUiStream } from "./eval-cases";
import { describeApp, loadLocalEnv, runName, saveRun, withLangfuse } from "./langfuse-run";

loadLocalEnv();
const base = process.argv[2] ?? process.env.EVAL_URL ?? "http://localhost:3000";
const DATASET = "olist-known-answers";

type Answer = ReturnType<typeof parseUiStream>;
type Result = { verdict: string | null; seconds: number; answer: Answer | null };

async function ask(question: string): Promise<Answer> {
  const res = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages: [{ id: "u1", role: "user", parts: [{ type: "text", text: question }] }] }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return parseUiStream(await res.text());
}

async function save(results: Result[], passed: number, startedAt: Date) {
  const app = describeApp(base);
  const run = await withLangfuse((client) =>
    saveRun(client, {
      dataset: DATASET,
      runName: runName({ ...app, now: startedAt }),
      metadata: { ...app, app: base },
      items: evalCases.map(({ id, question, expected }, i) => {
        const { verdict, seconds, answer } = results[i];
        return {
          id,
          input: question,
          expectedOutput: expected,
          output: { answer: answer?.text ?? null, queries: answer?.queries ?? [], seconds },
          scores: [{ name: "pass", value: verdict === null ? 1 : 0, dataType: "BOOLEAN", ...(verdict && { comment: verdict }) }],
        };
      }),
      runScores: [{ name: "pass_rate", value: passed / results.length, dataType: "NUMERIC" }],
    }),
  );
  console.log(`Saved to Langfuse: ${run.experimentUrl ?? run.runName}`);
}

async function main() {
  const startedAt = new Date();
  const results: Result[] = [];
  console.log(`Evaluating against ${base}\n`);
  for (const [i, c] of evalCases.entries()) {
    const started = Date.now();
    let verdict: string | null;
    let answer: Answer | null = null;
    try {
      answer = await ask(c.question);
      verdict = c.expect(answer.text, answer.queries, answer.toolCalls);
    } catch (err) {
      verdict = err instanceof Error ? err.message : String(err);
    }
    const seconds = (Date.now() - started) / 1000;
    results.push({ verdict, seconds, answer });
    console.log(
      `${String(i + 1).padStart(2)}. ${verdict === null ? "PASS" : "FAIL"} ${seconds.toFixed(1).padStart(5)}s  ${c.question}${verdict ? `\n      → ${verdict}` : ""}`,
    );
  }
  const passed = results.filter((r) => r.verdict === null).length;
  console.log(`\n${passed}/${evalCases.length} passed`);
  process.exitCode = passed === evalCases.length ? 0 : 1;

  if (!isRecordingOn()) return;
  try {
    await save(results, passed, startedAt);
  } catch (err) {
    console.warn(`Could not save this run to Langfuse: ${err instanceof Error ? err.message.slice(0, 300) : "unknown error"}`);
  }
}

void main();
