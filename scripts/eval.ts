/**
 * Asks the running app each eval question and checks the answer.
 * Usage: pnpm dev (in another terminal), then: pnpm eval [baseUrl]
 */
import { evalCases, parseUiStream } from "./eval-cases";

const base = process.argv[2] ?? process.env.EVAL_URL ?? "http://localhost:3000";

async function ask(question: string) {
  const res = await fetch(`${base}/api/chat`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ messages: [{ id: "u1", role: "user", parts: [{ type: "text", text: question }] }] }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return parseUiStream(await res.text());
}

async function main() {
  let passed = 0;
  console.log(`Evaluating against ${base}\n`);
  for (const [i, c] of evalCases.entries()) {
    const started = Date.now();
    let verdict: string | null;
    try {
      const { text, queries, toolCalls } = await ask(c.question);
      verdict = c.expect(text, queries, toolCalls);
    } catch (err) {
      verdict = err instanceof Error ? err.message : String(err);
    }
    if (verdict === null) passed++;
    const secs = ((Date.now() - started) / 1000).toFixed(1).padStart(5);
    console.log(`${String(i + 1).padStart(2)}. ${verdict === null ? "PASS" : "FAIL"} ${secs}s  ${c.question}${verdict ? `\n      → ${verdict}` : ""}`);
  }
  console.log(`\n${passed}/${evalCases.length} passed`);
  process.exitCode = passed === evalCases.length ? 0 : 1;
}

void main();
