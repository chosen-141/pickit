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
test("named sessions survive a base change without losing history or permitting cross-base undo", (t) => {
  const { s, turn, act } = repo(t);
  turn(() => write("a", "saved"));
  git("commit", "-qam", "new base");
  assert.throws(() => act("undo", "1"), /HEAD changed/);
  assert.throws(() => s.switchTo("../escape", true));
  const next = s.switchTo("topic-2", true);
  assert.equal(next.state.turns.length, 0);
  assert.equal(new Session(setup()).name, "topic-2");
  assert.deepEqual(next.history().sessions, ["default", "topic-2"]);
  assert.throws(() => next.switchTo("topic-2", true));
  next.start("working");
  assert.throws(() => next.switchTo("default"));
  next.checkpoint();
  const previous = next.switchTo("default");
  assert.equal(previous.state.turns.length, 1);
  previous.plan(
    { action: "extract", selection: ["1"], branch: "original" },
    "cli",
  );
  assert.equal(git("show", "original:a"), "saved");
});
test("ranges, redundant selections, squash and custom commit subjects", (t) => {
  const { s, turn } = repo(t);
  for (const n of [1, 2, 3]) turn(() => write("f" + n, String(n)));
  const req = {
    action: "extract",
    branch: "combined",
    selection: ["1-2", "1.1", "2", "3.1.1"],
    squash: "One change",
  };
  s.plan(req, "cli");
  assert.equal(git("log", "--format=%s", "main..combined"), "One change");
  s.plan(
    { ...req, branch: "multi", squash: undefined, messages: { 2: "Second" } },
    "cli",
  );
  assert.equal(
    git("log", "--reverse", "--format=%s", "main..multi"),
    "Pickit turn 1\nSecond\nPickit turn 3",
  );
  assert.equal(git("diff", "combined", "multi"), "");
  for (const id of ["1-4", "3-1", "0", "1.4", "2.1.1.2", "1-999999999999"])
    assert.throws(() => s.plan({ ...req, branch: "bad", selection: [id] }));
});
test("binary export is byte-preserving, includes selected changes only, and makes no branch", (t) => {
  const { s, turn } = repo(t);
  const bytes = Buffer.from([0, 254, 255]);
  turn(() => write("café.bin", bytes));
  turn(() => write("unwanted", "skip"));
  const result = s.plan({ action: "export", selection: ["1"] });
  const patch = Buffer.from(result.patch, "base64");
  assert.doesNotMatch(patch.toString(), /unwanted/);
  run(["apply", "--cached"], patch);
  assert.deepEqual(run(["show", ":café.bin"]), bytes);
  assert.equal(git("branch", "--format=%(refname:short)"), "main");
});
test("sensitive paths require explicit consent for export and extraction", (t) => {
  const { turn, s } = repo(t);
  turn(() => write(".env.local", "FAKE=demo"));
  for (const action of ["export", "extract"]) {
    const req = { action, selection: ["1"], branch: "review" };
    assert.throws(() => s.plan(req), /Potential secrets/);
    assert.match(s.plan({ ...req, allowSensitive: true }).diff, /FAKE/);
  }
});
test("refuse to undo against a different copy of a repeated block", (t) => {
  const { turn, act } = repo(t);
  const block = "one\ntwo\nthree\nTARGET\nfour\nfive\nsix\n";
  write("a", "top\n" + block.replace("TARGET", "before") + block + "end\n");
  turn(() => write("a", "top\n" + block + block + "end\n"));
  const human = "top\n" + block.replace("TARGET", "human") + block + "end\n";
  write("a", human);
  assert.throws(() => act("undo", "1"), /moved|Conflict/);
  assert.equal(read("a"), human);
});
test("preview identity includes intermediate commits and subjects", (t) => {
  const { s, turn } = repo(t);
  turn(() => write("a", "first"));
  const req = { action: "extract", branch: "topic", selection: ["1"] };
  const { token } = s.plan(req);
  assert.throws(
    () => s.plan({ ...req, messages: { 1: "changed" } }, token),
    /Preview changed/,
  );
  assert.equal(git("branch", "--list", "topic"), "");
});
test("distinguish prior and between-turn edits from recorded changes", (t) => {
  const { s, turn } = repo(t);
  write("notes", "preexisting");
  turn(() => write("a", "one"));
  write("notes", "between");
  turn(() => write("b", "two"));
  assert.deepEqual(
    s.history().turns.map((x) => x.outside),
    [["notes"], ["notes"]],
  );
  assert.match(s.diff(...s.outside(1)).toString(), /between/);
  assert.doesNotMatch(
    s.plan({ action: "export", selection: ["1-2"] }).diff,
    /notes/,
  );
});
