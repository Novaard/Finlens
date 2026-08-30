/**
 * Cross-platform dev-server entry.
 *
 * `NODE_ENV=development tsx watch ...` is POSIX shell syntax. On Windows npm
 * runs scripts through cmd.exe, which reads `NODE_ENV=development` as a command
 * name rather than an assignment and exits before tsx ever starts — so the dev
 * server simply could not be launched from PowerShell or from the editor's
 * run configuration.
 *
 * Setting the variable in Node and spawning tsx ourselves works identically on
 * every platform and needs no extra dependency.
 */

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// Respect an explicitly set NODE_ENV so `NODE_ENV=test node scripts/dev.mjs`
// still behaves as asked; default to development otherwise.
process.env.NODE_ENV ??= "development";

const child = spawn(
  process.execPath,
  [join(root, "node_modules", "tsx", "dist", "cli.mjs"), "watch", join(root, "server", "_core", "index.ts")],
  { cwd: root, stdio: "inherit", env: process.env },
);

child.on("exit", code => process.exit(code ?? 0));
// Forward interrupts so Ctrl+C stops the watcher rather than orphaning it.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => child.kill(signal));
}
