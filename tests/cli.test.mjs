import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

test("record a subprocess, preserve failures and parse CLI output safely", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "pickit-cli-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
  const pick = (...args) =>
    spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
  assert.match(pick("--version").stdout, /^\d+\.\d+\.\d+/);
  spawnSync("git", ["init", "-b", "main"], { cwd });
  spawnSync(
    "git",
    [
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.org",
      "commit",
      "--allow-empty",
      "-m",
      "base",
    ],
    { cwd },
  );
  const r = pick(
    "run",
    "Try something",
    "--",
    process.execPath,
    "-e",
    "require('node:fs').writeFileSync('out','ok');process.exit(7)",
  );
  assert.equal(r.status, 7);
  assert.equal(JSON.parse(pick("status", "--json").stdout).turns, 1);
  assert.equal(
    JSON.parse(pick("history", "--json").stdout).turns[0].label,
    "Try something",
  );
  assert.match(pick("export", "1").stdout, /^diff --git/);
  assert.match(pick("undo", "1", "--apply", "--bad").stderr, /Unknown option/);
  assert.equal(JSON.parse(pick("undo", "1", "--json").stdout).applied, false);
  assert.match(
    pick("extract", "1", "--branch", "--apply").stderr,
    /Missing value/,
  );
});
