// Builds the pages that the phone apps carry, and copies them into the Android and iPhone projects.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

const env = { ...process.env, NEXT_PUBLIC_STORE_APP: "1" };
// The app's address and public key for Supabase, from the same file as the website on this computer.
if (!env.NEXT_PUBLIC_SUPABASE_URL && !["", ".local", ".production", ".production.local"].some((end) =>
  existsSync(`.env${end}`) && readFileSync(`.env${end}`, "utf8").includes("NEXT_PUBLIC_SUPABASE_URL="))) {
  console.error("Fill in .env.local first (docs/installation-guide.md, step 3).");
  process.exit(1);
}
for (const command of ["node scripts/copy-listening-files.mjs", "npx next build", ...(process.argv.includes("--pages") ? []
  // Windows can't prepare the iPhone project. A Mac does it, also the one that GitHub uses.
  : process.platform === "darwin" ? ["npx cap sync"] : ["npx cap sync android"])]) {
  const { status } = spawnSync(command, { stdio: "inherit", shell: true, env });
  if (status) process.exit(status);
}
