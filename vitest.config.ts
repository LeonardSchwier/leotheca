import { defineConfig } from "vitest/config";
import { configDefaults } from "vitest/config";

export const nodeEnvironmentTests = [
  "scripts/lineEndings.test.js",
  "scripts/verifyApkNotDebugSigned.test.js",
  "src/assetProtocolScope.test.ts",
  "src/styles/mermaid.test.ts",
  "src/styles/nordic.test.ts",
  "src/styles/theme.test.ts",
  "src/tidyRepoHygiene.test.ts",
];

export default defineConfig({
  test: {
    setupFiles: ["./src/test/setup-jsdom.ts"],
    exclude: [
      ...configDefaults.exclude,
      "**/node_modules/**",
      ".agents/control-*/**",
      ".agents/*/control-*/**",
      "control-*/**",
      ".claude/**",
      "**/control-opencode-*/**",
    ],
    testTimeout: 10000,
    projects: [
      {
        extends: true,
        test: {
          name: "jsdom",
          environment: "jsdom",
          include: ["**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}"],
          exclude: nodeEnvironmentTests,
        },
      },
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          include: nodeEnvironmentTests,
        },
      },
    ],
  },
});
