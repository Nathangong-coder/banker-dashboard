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
    // Agent skills installed by `vercel integration add` (vendored docs, not app code).
    ".agents/**",
    ".claude/**",
    // Built by `npm run build:plugin` (bundled, minified).
    "plugin/recruitify/server/**",
    // The phone app (Expo): its own package, typecheck and lint (mobile/package.json).
    "mobile/**",
  ]),
]);

export default eslintConfig;
