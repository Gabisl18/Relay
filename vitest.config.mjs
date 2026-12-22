import { defineConfig } from "vitest/config";

export default defineConfig({
  // Edge Functions name packages the Deno way ("npm:..."). Point the tests at the same package in node_modules.
  resolve: { alias: { "npm:pdf-lib@1.17.1": "pdf-lib" } },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 30_000, hookTimeout: 60_000 },
});
