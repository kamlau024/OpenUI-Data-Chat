/** The app version: v1.0.0 plus the number of the newest merged pull request, such as v1.0.0.40. Worked out at build time. */
import { execFileSync } from "node:child_process";

export const BASE_VERSION = "v1.0.0";

/** From a squash merge ("title (#40)") or a merge commit. A number that is only mentioned doesn't count. */
function prNumber(subject: string): string | undefined {
  return (/\(#(\d+)\)\s*$/.exec(subject) ?? /^Merge pull request #(\d+)\b/.exec(subject))?.[1];
}

const gitSubjects = () =>
  execFileSync("git", ["log", "--format=%s", "-500"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n");

type Sources = { env?: Record<string, string | undefined>; subjects?: () => string[] };

export function resolveVersion({ env = process.env, subjects = gitSubjects }: Sources = {}): string {
  // Uploads to Vercel carry no git history, so scripts/deploy.ts passes the version in.
  if (env.NEXT_PUBLIC_APP_VERSION) return env.NEXT_PUBLIC_APP_VERSION;
  try {
    for (const subject of subjects()) {
      const number = prNumber(subject);
      if (number) return `${BASE_VERSION}.${number}`;
    }
  } catch {
    // no git here
  }
  return BASE_VERSION;
}
