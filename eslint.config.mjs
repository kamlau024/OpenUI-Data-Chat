import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored Kokonut UI components (copied in by the shadcn CLI, kept close to upstream).
    "components/kokonutui/**",
    // Local tooling, not part of the app.
    ".remember/**",
    ".superpowers/**",
    "lib/ai/generated/**",
  ]),
]);

export default eslintConfig;
