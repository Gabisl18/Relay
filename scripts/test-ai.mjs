// Runs the tests in tests/ai with promptfoo. It is downloaded when needed, because it's too big to install for everyone.
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";

const keys = "supabase/functions/.env";
if (!process.env.GEMINI_API_KEY && !existsSync(keys)) {
  console.error(`These tests need a Gemini key. Copy ${keys}.example to ${keys} and fill in GEMINI_API_KEY. Git ignores that file.`);
  process.exit(1);
}
const args = ["--yes", "promptfoo@0.128.0", "eval", "-c", "tests/ai/promptfooconfig.yaml", "--no-cache", "--no-share"];
if (existsSync(keys)) args.push("--env-file", keys);
const result = spawnSync("npx", args, {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: { ...process.env, PROMPTFOO_DISABLE_TELEMETRY: "1", PROMPTFOO_DISABLE_UPDATE: "1" },
});
process.exit(result.status ?? 1);
