@AGENTS.md

# OpenUI Data Chat

## How changes ship

- Every change goes on a branch with a pull request that has a summary and test results. Never push to `main`.
- Merge only when the owner approves. Deploying needs the owner's separate OK.
- Deploy with `pnpm deploy:prod`, from `main`, after pulling.

## Every deploy updates the change log, the README and the screenshots

The version is `v1.0.0` plus the number of the newest merged pull request (`lib/app-version.ts`). Merging pull request #N makes the next deploy `v1.0.0.N`. So the release notes and screenshots belong in **the same pull request that will be deployed**, written for that pull request's own number, not the version that is live now.

Before asking to merge a pull request that will be deployed:

1. **Find the number.** Open the pull request first, then use its number N. The version to deploy is `v1.0.0.N`.
2. **Update `CHANGELOG.md`:**
   - Add a `## v1.0.0.N (YYYY-MM-DD)` section at the top, above the previous release, dated the day it deploys. Leave earlier sections as they are.
   - List every pull request merged since the last deploy, with full links, and each change a visitor or developer would notice, in plain words.
   - Release notes go only in `CHANGELOG.md`, never in the README.
3. **Update `README.md`:**
   - Fix every part of the README that the changes made out of date: limits and numbers (steps, tokens, rate limits, eval count), the architecture steps, the path table, the commands table.
4. **Record the screenshot and demo GIF for `v1.0.0.N`** from a production build stamped with that version, so no dev badges show:

   ```bash
   NEXT_PUBLIC_APP_VERSION=v1.0.0.N pnpm build
   NEXT_PUBLIC_APP_VERSION=v1.0.0.N pnpm exec next start -p 3100
   pnpm exec tsx scripts/capture-media.mts http://localhost:3100
   ```

5. **Look at both images before committing.** The header badge must read `v1.0.0.N`, and the answers must be complete and correct: no empty cards or tables, no zeros or doubled currency signs, no failed queries in view. If a take is flawed, record again, and report the flaw as an issue to fix.
6. Commit `CHANGELOG.md`, `README.md`, `docs/screenshot.png` and `docs/demo.gif` to the same pull request, and say in its description that they match `v1.0.0.N`.

Don't deploy if the change log's newest heading or the screenshot's badge doesn't match the version `pnpm deploy:prod` prints.

## Testing

- Write the failing test first and watch it fail.
- Run `pnpm vitest run` without `.env.local` loaded: with the keys loaded, the chat route tests fail.
- For anything that runs the model (evals, captures, repeated runs), use a production build on port 3100, not the dev server.
- `pnpm eval http://localhost:3100` needs `.env.local` loaded.
