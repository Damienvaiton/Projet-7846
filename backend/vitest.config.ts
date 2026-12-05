import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    coverage: {
      reporter: ["text-summary", "text"],
      // The build fails if the tests cover less than this.
      thresholds: { statements: 93, branches: 78, functions: 95, lines: 95 },
    },
  },
});
