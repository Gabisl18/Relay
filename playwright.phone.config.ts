import { defineConfig } from "@playwright/test";
import website from "./playwright.config";

// The same as the browser tests, but for the pages inside the phone apps. Run it with: npm run test:phone
const PORT = 3211;
export default defineConfig({
  ...website,
  testDir: "tests/phone",
  use: { ...website.use, baseURL: `http://localhost:${PORT}`, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  webServer: {
    command: `node scripts/build-phone.mjs --pages && node scripts/serve-phone-pages.mjs ${PORT}`,
    port: PORT,
    timeout: 120_000,
    env: { NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54999", NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_pretend" },
  },
});
