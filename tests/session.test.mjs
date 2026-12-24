import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
  renameSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { git, setup, run } from "../dist/git.js";
import { Session } from "../dist/session.js";

const write = writeFileSync;
const read = (p) => readFileSync(p, "utf8");
const lines = Array.from({ length: 50 }, (_, i) => "line " + i + "\n").join("");
function repo(t) {
  const cwd = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), "pickit-test-"));
  process.chdir(dir);
  t.after(() => {
    process.chdir(cwd);
    rmSync(dir, { recursive: true, force: true });
  });
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Tester");
  git("config", "user.email", "test@example.org");
  write("a", lines);
  write("old", "old");
  write(".gitignore", "secret\n");
  git("add", ".");
  git("commit", "-qm", "base");
  const s = new Session(setup(), true);
  const turn = (fn) => {
    s.start("private prompt");
    fn();
    s.checkpoint();
  };
  const act = (action, list, branch = "picked", test) =>
    s.plan({ action, selection: list.split(","), branch, test }, "cli");
  return { s, act, turn };
}
test("same-line dependency and conflict fail closed", (t) => {
  const { turn, act } = repo(t);
  turn(() => write("a", "one\n"));
  turn(() => write("a", "two\n"));
  assert.throws(() => act("extract", "2"), /dependency/);
  assert.throws(() => act("undo", "1"), /Conflict/);
  assert.equal(read("a"), "two\n");
  act("commit", "1,2");
  assert.equal(git("show", "picked:a"), "two");
  assert.equal(git("rev-list", "--count", "main..picked"), "2");
  assert.doesNotMatch(git("log", "picked", "--format=%s"), /private/);
});
test("preexisting staged and unstaged work, human edits between turns and unrelated hunks", (t) => {
  const { turn, act } = repo(t);
  write("old", "staged");
  git("add", "old");
  write("old", "unstaged");
  write("secret", "ignored");
  turn(() => {
    write("a", lines.replace("line 1\n", "first\n").replace("line 49", "last"));
    write("other", "skip");
  });
  write("a", read("a").replace("line 20", "human"));
  turn(() => write("b", "second"));
  const status = git("status", "--porcelain");
  act("extract", "1.1.2,2");
  assert.equal(git("status", "--porcelain"), status);
  assert.equal(git("show", ":old"), "staged");
  assert.equal(git("show", "picked:old"), "old");
  assert.equal(
    git("show", "picked:a"),
    lines.replace("line 49", "last").trimEnd(),
  );
  assert.equal(git("diff", "--name-only", "main", "picked"), "a\nb");
  act("undo", "1.1");
  assert.equal(read("a"), lines.replace("line 20", "human"));
  act("restore", "1");
  assert.match(read("a"), /first[\s\S]*human[\s\S]*last/);
});
test("binary, rename, creation, deletion and spaces", (t) => {
  const { act, turn } = repo(t);
  const bytes = Buffer.from([0, 255, 10, 22]);
  turn(() => {
    renameSync("old", "new name");
    rmSync("a");
    write("bin", bytes);
  });
  act("extract", "1");
  assert.deepEqual(run(["show", "picked:bin"]), bytes);
  assert.equal(git("show", "picked:new name"), "old");
  assert.throws(() => git("show", "picked:a"));
  act("undo", "1");
  assert.equal(read("a"), lines);
  assert.equal(read("old"), "old");
  act("restore", "1");
  assert.deepEqual(readFileSync("bin"), bytes);
});
test("preview, failing test worktree, retry and existing branch", (t) => {
  const { s, act, turn } = repo(t);
  turn(() => write("extra", "ok"));
  const r = { action: "extract", selection: ["1"], branch: "picked" };
  assert.match(s.plan(r).diff, /extra/);
  assert.equal(git("branch", "--list", "picked"), "");
  assert.throws(() => act("extract", "1", "picked", "exit 1"), /Test failed/);
  assert.equal(git("branch", "--list", "picked"), "");
  assert.equal(git("worktree", "list").split("\n").length, 1);
  act("extract", "1", "picked", "test -f extra");
  assert.throws(() => act("extract", "1"), /branch/);
});
test("stale preview and overlapping human edit cannot overwrite work", (t) => {
  const { s, turn, act } = repo(t);
  turn(() => write("a", "turn"));
  const r = { action: "undo", selection: ["1"] };
  const { token } = s.plan(r);
  write("human", "new");
  assert.throws(() => s.plan(r, token), /Preview changed/);
  write("a", "human");
  assert.throws(() => act("undo", "1"), /Conflict/);
  assert.equal(read("a"), "human");
  assert.equal(read("human"), "new");
});
test("missing and invalid metadata, overlapping markers", (t) => {
  const { s } = repo(t);
  assert.throws(() => s.checkpoint());
  s.start("first");
  assert.throws(() => s.start("second"));
  write(s.path, "{}");
  assert.throws(() => new Session(setup()), /metadata/);
  rmSync(s.path);
  assert.throws(() => new Session(setup()), /init/);
  assert.equal(existsSync(s.path), false);
});
test("large unchanged working set excludes preexisting files", (t) => {
  const { turn, act } = repo(t);
  for (let i = 0; i < 2500; i++) write("file-" + i, "hello");
  turn(() => write("result", "done"));
  act("extract", "1");
  assert.equal(git("diff", "--name-only", "main", "picked"), "result");
});
test("paired hook events guard interruptions and keep prompts private by default", (t) => {
  const { s } = repo(t);
  const begin = {
    hook_event_name: "UserPromptSubmit",
    session_id: "session",
    turn_id: "a",
    prompt: "secret text",
  };
  const stop = { ...begin, hook_event_name: "Stop" };
  s.hook(begin);
  write("hooked", "ok");
  assert.throws(() => s.hook({ ...stop, turn_id: "b" }), /Unmatched/);
  s.hook(stop);
  assert.doesNotMatch(read(s.path), /secret text/);
  s.hook(begin);
  assert.throws(() => s.hook(begin), /Overlapping/);
  assert.throws(() => s.hook(stop), /Ambiguous/);
  assert.equal(s.state.turns.length, 1);
});
test("Git merge conflicts prevent recording", (t) => {
  const { s } = repo(t);
  git("switch", "-qc", "side");
  write("a", "side");
  git("commit", "-qam", "side");
  git("switch", "-q", "main");
  write("a", "main");
  git("commit", "-qam", "main");
  assert.throws(() => git("merge", "side"));
  assert.throws(() => s.snapshot(), /Resolve Git conflicts/);
});
