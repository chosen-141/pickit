import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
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
  assert.equal(pick("label", "1", "Write output").status, 0);
  assert.equal(
    JSON.parse(pick("history", "--json").stdout).turns[0].label,
    "Write output",
  );
  assert.equal(pick("label", "1", "").status, 1);
  assert.equal(pick("find", "ok", "--ids").stdout.trim(), "1.1.1");
  assert.equal(pick("find", "ok", "--removed", "--ids").stdout.trim(), "");
  assert.equal(
    JSON.parse(pick("find", "OK", "--path", "out", "--json").stdout)[0].file,
    "out",
  );
  assert.equal(pick("find", "ok", "--ids", "--json").status, 1);
  const raw = pick("export", "1").stdout;
  assert.match(raw, /^diff --git/);
  assert.equal(pick("export", "1", "--output", "saved.patch").status, 0);
  assert.equal(readFileSync(join(cwd, "saved.patch"), "utf8"), raw);
  assert.equal(pick("export", "1", "--output", "out").status, 1);
  assert.equal(readFileSync(join(cwd, "out"), "utf8"), "ok");

  assert.match(pick("undo", "1", "--apply", "--bad").stderr, /Unknown option/);
  assert.equal(JSON.parse(pick("undo", "1", "--json").stdout).applied, false);
  assert.match(
    pick("extract", "1", "--branch", "--apply").stderr,
    /Missing value/,
  );
});
test("CLI enforces preview token, resolves names, and guards the demo against Git environment overrides", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "pickit-guard-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
  const run = (...args) =>
    spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
  const git = (...args) => spawnSync("git", args, { cwd, encoding: "utf8" });
  git("init", "-b", "main");
  git("config", "user.name", "Demo");
  git("config", "user.email", "demo@example.org");
  git("commit", "--allow-empty", "-m", "initial");
  const demo = spawnSync(process.execPath, [cli, "demo"], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, GIT_DIR: join(cwd, ".git") },
    timeout: 3000,
  });
  assert.match(demo.stderr, /Unset GIT_DIR/);
  assert.equal(
    run(
      "run",
      "edit",
      "--",
      process.execPath,
      "-e",
      "require('node:fs').writeFileSync('file','ok')",
    ).status,
    0,
  );
  assert.equal(run("save", "ready", "1").status, 0);
  const preview = JSON.parse(
    run("extract", "@ready", "--branch", "topic", "--onto", "main", "--json")
      .stdout,
  );
  assert.equal(
    run(
      "extract",
      "@ready",
      "--branch",
      "topic",
      "--apply",
      "--expect",
      "0".repeat(64),
    ).status,
    1,
  );
  assert.equal(git("branch", "--list", "topic").stdout, "");
  assert.equal(
    run(
      "extract",
      "@ready",
      "--onto",
      "main",
      "--branch",
      "topic",
      "--expect",
      preview.token,
      "--apply",
    ).status,
    0,
  );
  assert.equal(git("show", "topic:file").stdout, "ok");
});
