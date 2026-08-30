/**
 * Cross-platform production entry, for the same reason as `dev.mjs`:
 * `NODE_ENV=production node dist/index.js` is POSIX shell syntax and does not
 * run under cmd.exe.
 */

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
process.env.NODE_ENV ??= "production";

const child = spawn(process.execPath, [join(root, "dist", "index.js")], {
  cwd: root,
  stdio: "inherit",
  env: process.env,
});

child.on("exit", code => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
