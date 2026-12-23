import { defineConfig } from "@playwright/test";

// Opens the built app in a real browser, with a pretend Supabase (tests/browser/pretend.ts). No keys, no cost.
// It uses a browser you already have: Edge on Windows, Chrome elsewhere.
const PORT = 3210;
export default defineConfig({
  testDir: "tests/browser",
  fullyParallel: true,
  workers: 2,
  timeout: 30_000,
  reporter: process.env.GITHUB_ACTIONS ? [["list"], ["github"]] : "list", // On GitHub, a failed test is named on the commit.
  use: { baseURL: `http://localhost:${PORT}`, channel: process.platform === "win32" ? "msedge" : "chrome", trace: "off" },
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    port: PORT,
    timeout: 120_000,
    env: { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54999", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_pretend" },
  },
});
