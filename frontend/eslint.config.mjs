import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Fetch effects intentionally manage loading/error state; retain the compiler's advice as warnings.
    rules: { "react-hooks/set-state-in-effect": "warn" },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "app/**/*backup*.tsx", "app/**/*bacup*.tsx", "app/**/*b4*.tsx",
    "app/**/27-8-26page.tsx", "app/**/page.optionA.tsx",
  ]),
]);

export default eslintConfig;
