import { describe, expect, it } from "vitest";
import { resolveVersion } from "@/lib/app-version";

describe("resolveVersion", () => {
  it("uses the newest merged pull request, squashed or merged", () => {
    expect(resolveVersion({ env: {}, subjects: () => ["docs: tweak", "feat: x (#40)", "feat: y (#39)"] })).toBe("v1.0.0.40");
    expect(resolveVersion({ env: {}, subjects: () => ["Merge pull request #7 from me/branch", "feat: y (#6)"] })).toBe("v1.0.0.7");
  });

  it("ignores a number that only mentions something", () => {
    expect(resolveVersion({ env: {}, subjects: () => ["fix: follow up on #12 again", "feat: x (#3)"] })).toBe("v1.0.0.3");
  });

  it("prefers the version the deploy script passes in: uploads to Vercel carry no git history", () => {
    expect(resolveVersion({ env: { NEXT_PUBLIC_APP_VERSION: "v1.0.0.9" }, subjects: () => ["a (#2)"] })).toBe("v1.0.0.9");
  });

  it("falls back to v1.0.0 with no pull request or no git", () => {
    expect(resolveVersion({ env: {}, subjects: () => ["first commit"] })).toBe("v1.0.0");
    expect(
      resolveVersion({
        env: {},
        subjects: () => {
          throw new Error("no git");
        },
      }),
    ).toBe("v1.0.0");
  });
});
