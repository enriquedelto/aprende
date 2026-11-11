// Fresh embedded database for each E2E run: wipe the folder and apply the migrations.
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
rmSync(join(here, "..", ".data"), { recursive: true, force: true });
execFileSync("pnpm", ["--filter", "@aprende/db", "migrate"], { stdio: "inherit", shell: true, env: process.env });
