import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Playwright fixtures call a function named `use` — that is not React's use() hook.
  { files: ["shared/utils/e2e-fixtures.ts"], rules: { "react-hooks/rules-of-hooks": "off" } },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Folders the tests and the test server write:
    ".next-test/**",
    "playwright-report/**",
    "test-results/**",
  ]),
]);

export default eslintConfig;
