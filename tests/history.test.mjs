import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  existsSync,
  symlinkSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { Session } from "../dist/session.js";
import { git, setup } from "../dist/git.js";
import { capture, point, readVersion, compare } from "../dist/snapshots.js";
import { trace } from "../dist/trace.js";

function project(t) {
  const old = process.cwd(),
    dir = mkdtempSync(join(tmpdir(), "pickit-history-"));
  process.chdir(dir);
  t.after(() => {
    process.chdir(old);
    rmSync(dir, { recursive: true, force: true });
  });
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Tester");
  git("config", "user.email", "test@example.org");
  git("config", "core.autocrlf", "false");
  writeFileSync("app.txt", "start\n");
  writeFileSync(".gitignore", "ignored\n");
  git("add", ".");
  git("commit", "-qm", "Base");
  const s = new Session(setup(), true);
  function turn(text) {
    s.start("private label");
    writeFileSync("app.txt", text);
    s.checkpoint();
  }
  const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
  function pick(...args) {
    return spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  }
  return { s, turn, pick };
}
test("working capture previews the actual disk state and preserves the index", (t) => {
  const { s } = project(t);
  assert.throws(() => capture(s, "working"), /No changes/);
  writeFileSync("app.txt", "index version");
  git("add", "app.txt");
  writeFileSync("app.txt", "on disk");
  writeFileSync("notes", "local");
  writeFileSync("ignored", "private");
  const status = git("status", "--porcelain"),
    index = git("write-tree");
  const preview = capture(s, "working");
  assert.equal(s.state.turns.length, 0);
  assert.deepEqual(
    preview.files.map((f) => f.title),
    ["app.txt", "notes"],
  );
  capture(s, "working", preview.token);
  assert.equal(new Session(setup()).state.turns[0].capture, "working");
  assert.equal(readVersion(s, "1", "app.txt").toString(), "on disk");
  assert.equal(git("status", "--porcelain"), status);
  assert.equal(git("write-tree"), index);
  assert.throws(() => capture(s, "working", "cli"), /empty session/);
  s.plan({ action: "extract", selection: ["1"], branch: "copy" }, "cli");
  assert.equal(git("show", "copy:app.txt"), "on disk");
  assert.throws(() => git("show", "copy:ignored"));
});
test("staged capture handles deleted and partially staged paths without taking later changes", (t) => {
  const { s } = project(t);
  writeFileSync("staged", "first");
  git("add", "staged");
  git("rm", "--cached", "app.txt");
  writeFileSync("staged", "second");
  writeFileSync("extra", "unstaged");
  writeFileSync("intent", "not staged");
  git("add", "-N", "intent");
  const index = git("write-tree"),
    before = git("status", "--porcelain");
  const preview = capture(s, "staged");
  assert.equal(preview.files.length, 2);
  assert.equal(preview.files[0].status, "Deleted");
  assert.throws(() => capture(s, "working", preview.token), /no longer match/);
  capture(s, "staged", preview.token);
  assert.equal(point(s, "1"), index);
  assert.equal(readVersion(s, "1", "staged").toString(), "first");
  assert.equal(git("status", "--porcelain"), before);
  assert.equal(readFileSync("staged", "utf8"), "second");
  assert.equal(readFileSync("app.txt", "utf8"), "start\n");
});
test("capture rejects stale file contents, active recordings and mismatched HEAD", (t) => {
  const { s } = project(t);
  writeFileSync("app.txt", "one");
  const p = capture(s, "working");
  writeFileSync("app.txt", "two");
  assert.throws(() => capture(s, "working", p.token), /preview/);
  s.start("open");
  assert.throws(() => capture(s, "working", "cli"), /empty session/);
  delete s.state.active;
  git("commit", "--allow-empty", "-qm", "Other base");
  assert.throws(() => capture(s, "working", "cli"), /HEAD/);
  assert.equal(s.state.turns.length, 0);
});
test("compare in either direction includes intervening edits while individual turn diffs exclude them", (t) => {
  const { s, turn, pick } = project(t);
  turn("one\n");
  writeFileSync("human", "between\n");
  turn("two\n");
  assert.deepEqual(
    compare(s, "1", "before:2").files.map((f) => f.title),
    ["human"],
  );
  assert.equal(compare(s, "2", "1").files[1].status, "Deleted");
  assert.equal(compare(s, "2", "2").files.length, 0);
  assert.deepEqual(
    JSON.parse(pick("compare", "before:2", "2", "--json").stdout).files.map(
      (f) => f.title,
    ),
    ["app.txt"],
  );
  assert.match(pick("compare", "base", "2").stdout, /between/);
  for (const id of ["HEAD", "0", "before:0", "1:foo", "-1", "3", "1^{}"])
    assert.throws(() => point(s, id));
});
test("copy preserves binary bytes, treats pathspecs literally and refuses overwrites", (t) => {
  const { s, pick } = project(t);
  const bytes = Buffer.from([0, 1, 2, 0, 255, 10]);
  s.start("binary");
  writeFileSync("[one] space.bin", bytes);
  s.checkpoint();
  writeFileSync("[one] space.bin", "later");
  assert.equal(
    pick("copy", "1", "[one] space.bin", "--output", "rescue").status,
    0,
  );
  assert.deepEqual(readFileSync("rescue"), bytes);
  assert.equal(
    pick("copy", "1", "[one] space.bin", "--output", "app.txt").status,
    1,
  );
  assert.equal(readFileSync("app.txt", "utf8"), "start\n");
  for (const path of [
    "../outside",
    "*.bin",
    "/app.txt",
    "./app.txt",
    "missing",
    "app.txt\0x",
  ])
    assert.throws(() => readVersion(s, "1", path));
  assert.equal(pick("copy", "1", "missing", "--output", "never").status, 1);
  assert.equal(existsSync("never"), false);
});
test(
  "copy never follows repository symlinks",
  { skip: process.platform === "win32" },
  (t) => {
    const { s } = project(t);
    s.start("link");
    symlinkSync("app.txt", "link");
    s.checkpoint();
    assert.throws(() => readVersion(s, "1", "link"), /regular file/);
  },
);
const command = `node -e "const fs=require('node:fs');const v=fs.readFileSync('app.txt','utf8').trim();fs.writeFileSync('scratch','test');process.exit(v==='skip'?125:v==='bad'?1:0)"`;
test("trace isolates test output, checks gaps and detects regressions even after a later fix", (t) => {
  const { s, turn } = project(t);
  turn("good");
  writeFileSync("app.txt", "bad");
  turn("repaired");
  turn("bad");
  turn("fixed");
  git("add", "app.txt");
  writeFileSync("app.txt", "latest");
  const before = git("status", "--porcelain"),
    worktrees = git("worktree", "list", "--porcelain");
  const report = trace(s, command);
  assert.deepEqual(
    report.steps.map((step) => [step.point, step.outcome]),
    [
      ["base", "pass"],
      ["1", "pass"],
      ["before:2", "fail"],
      ["2", "pass"],
      ["3", "fail"],
      ["4", "pass"],
    ],
  );
  assert.equal(git("worktree", "list", "--porcelain"), worktrees);
  assert.equal(git("status", "--porcelain"), before);
  assert.equal(existsSync("scratch"), false);
  assert.equal(git("branch", "--list").trim(), "* main");
  assert.equal(readFileSync("app.txt", "utf8"), "latest");
});
test("trace handles skips, identical snapshots, subranges, interrupted setup and stale reports", (t) => {
  const { s, turn, pick } = project(t);
  turn("skip");
  turn("skip");
  turn("good");
  const p = pick(
    "trace",
    "--test",
    command,
    "--from",
    "2",
    "--to",
    "3",
    "--json",
  );
  assert.equal(p.status, 0, p.stderr);
  const traceData = JSON.parse(p.stdout);
  assert.deepEqual(
    traceData.steps.map((step) => [step.point, step.outcome, step.reused]),
    [
      ["before:2", "skip", false],
      ["2", "skip", true],
      ["3", "pass", false],
    ],
  );
  assert.deepEqual(JSON.parse(pick("trace", "--json").stdout), traceData);
  assert.match(pick("trace").stdout, /Last trace/);
  assert.deepEqual(new Session(setup()).state.trace, traceData);
  assert.doesNotMatch(readFileSync(s.path, "utf8"), /writeFileSync/);
  assert.equal(
    pick("trace", "--test", 'node -e "process.exit(127)"').status,
    1,
  );
  assert.deepEqual(new Session(setup()).state.trace, traceData);
  assert.throws(() => trace(s, command, 3, 2));
  assert.equal(pick("trace", "--clear").status, 0);
  assert.equal(new Session(setup()).state.trace, undefined);
});
test("capture CLI checks its preview token and stores only a confirmed turn", (t) => {
  const { pick } = project(t);
  writeFileSync("x", "one");
  const preview = JSON.parse(pick("capture", "--json").stdout);
  assert.equal(pick("capture", "--apply", "--expect", "cli").status, 1);
  assert.equal(pick("capture", "--apply", "--expect", preview.token).status, 0);
  assert.equal(
    JSON.parse(pick("history", "--json").stdout).turns[0].capture,
    "working",
  );
});

test("trace shows output only on request and validates saved step order", (t) => {
  const { s, turn, pick } = project(t);
  turn("changed");
  const args = ["trace", "--test", 'node -e "console.log(987654321)"'];
  assert.doesNotMatch(pick(...args).stdout, /987654321/);
  const result = pick(...args, "--verbose");
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Testing snapshot base[\s\S]*987654321/);
  assert.equal(pick(...args, "--verbose", "--json").status, 1);
  const data = JSON.parse(readFileSync(s.path, "utf8"));
  data.trace.steps[0].point = "999";
  writeFileSync(s.path, JSON.stringify(data));
  assert.throws(() => new Session(setup()));
});
