/** Deploys main to production with its version stamped in. Usage: pnpm deploy:prod [--dry-run] */
import { execFileSync, spawnSync } from "node:child_process";
import { BASE_VERSION, resolveVersion } from "@/lib/app-version";

const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8" }).trim();
const dryRun = process.argv.includes("--dry-run");
const version = resolveVersion({ env: {} });

git("fetch", "--quiet", "origin", "main");
const problems = [
  git("rev-parse", "--abbrev-ref", "HEAD") !== "main" && "not on main",
  git("status", "--porcelain") && "uncommitted changes",
  git("rev-parse", "HEAD") !== git("rev-parse", "origin/main") && "not the same as main on GitHub",
  version === BASE_VERSION && "no merged pull request in the git history",
].filter(Boolean);

console.log(`Version ${version}`);
if (problems.length) console.log(`Problems: ${problems.join(", ")}`);
const args = ["deploy", "--prod", "--yes", "--build-env", `NEXT_PUBLIC_APP_VERSION=${version}`];
if (dryRun) {
  console.log(`Would run: vercel ${args.join(" ")}`);
} else if (problems.length) {
  console.error("Not deploying. Merge the pull request, switch to main, pull, and try again.");
  process.exitCode = 1;
} else {
  process.exitCode = spawnSync("vercel", args, { stdio: "inherit" }).status ?? 1;
}
