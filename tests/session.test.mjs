import { split, splitOptions } from "../dist/split.js";
import { findPage } from "../dist/find.js";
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
  git("config", "core.autocrlf", "false");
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
  act(
    "extract",
    "1",
    "picked",
    `node -e "require('node:fs').accessSync('extra')"`,
  );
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
test("three-way replay keeps nearby outside changes out, even for partial selection", (t) => {
  const { turn, s } = repo(t);
  write("a", lines.replace("line 1\n", "personal\n"));
  turn(() =>
    write(
      "a",
      read("a")
        .replace("line 3\n", "selected\n")
        .replace("line 40", "unwanted"),
    ),
  );
  const req = { action: "extract", selection: ["1.1.1"], branch: "topic" };
  const result = s.plan(req, "cli");
  assert.deepEqual(result.merged, [1]);
  assert.equal(
    git("show", "topic:a"),
    lines.replace("line 3\n", "selected\n").trimEnd(),
  );
  assert.match(read("a"), /personal/);
  assert.doesNotMatch(result.diff, /personal|unwanted/);
});
test("missing dependency offers only a verified file addition and no side effects", (t) => {
  const { s, turn } = repo(t);
  turn(() => {
    write("a", "one");
    write("unrelated", "omit");
  });
  turn(() => write("a", "two"));
  const req = { action: "check", selection: ["2"] };
  assert.throws(
    () => s.plan(req),
    (error) => {
      assert.deepEqual(error.suggestion, ["1.1.1"]);
      const p = s.plan({
        ...req,
        selection: [...req.selection, ...error.suggestion],
      });
      assert.equal(p.files.length, 1);
      assert.match(p.net, /two/);
      return true;
    },
  );
  assert.equal(git("branch", "--format=%(refname:short)"), "main");
  assert.equal(git("diff", "--cached"), "");
  assert.equal(read("a"), "two");
});
test("conflicting unrecorded dependency never gets a false repair suggestion", (t) => {
  const { s, turn } = repo(t);
  turn(() => write("a", "one"));
  write("a", "manual");
  turn(() => write("a", "two"));
  assert.throws(
    () => s.plan({ action: "check", selection: ["2"] }),
    (error) => {
      assert.deepEqual(error.suggestion, []);
      return true;
    },
  );
});
test("saved selections are session-local and pin patch identity", (t) => {
  const { s, turn } = repo(t);
  turn(() => write("a", "one"));
  s.saveSelection("feature", ["1"]);
  assert.throws(() => s.saveSelection("feature", ["1"]));
  const restored = new Session(setup());
  assert.deepEqual(restored.loadSelection("feature"), ["1.1.1"]);
  assert.match(
    restored.plan({ action: "check", selection: ["@feature"] }).diff,
    /one/,
  );
  assert.throws(() => s.switchTo("other", true).loadSelection("feature"));
  restored.state.saved[0].digest = "0".repeat(64);
  assert.throws(() => restored.loadSelection("feature"), /changed/);
  restored.forget("feature");
  assert.throws(() => restored.loadSelection("feature"));
  assert.equal(restored.state.turns.length, 1);
});
test("check tests the rebuilt tree without publishing or altering staged content", (t) => {
  const { s, turn } = repo(t);
  turn(() => write("added", "selected"));
  write("extra", "outside");
  git("add", "extra");
  const index = git("write-tree");
  const req = {
    action: "check",
    selection: ["1"],
    test: `node -e "const fs=require('node:fs');fs.accessSync('added');if(fs.existsSync('extra'))process.exit(1)"`,
  };
  s.plan(req);
  assert.throws(() => s.plan({ ...req, test: "exit 3" }), /Test failed/);
  assert.equal(git("worktree", "list").split("\n").length, 1);
  assert.equal(git("write-tree"), index);
  assert.equal(git("branch", "--format=%(refname:short)"), "main");
});
test("replay onto a local branch pins its commit even when only history moves", (t) => {
  const { s, turn } = repo(t);
  turn(() => write("new", "ok"));
  git("branch", "next");
  const req = {
    action: "extract",
    selection: ["1"],
    branch: "picked",
    onto: "next",
  };
  const p = s.plan(req);
  const commit = git(
    "commit-tree",
    git("write-tree"),
    "-p",
    "HEAD",
    "-m",
    "next",
  );
  git("update-ref", "refs/heads/next", commit);
  assert.throws(() => s.plan(req, p.token), /Preview changed/);
  s.plan(req, "cli");
  assert.equal(git("rev-parse", "picked^"), commit);
  assert.equal(git("show", "picked:new"), "ok");
  assert.throws(() =>
    s.plan({ action: "undo", selection: ["1"], onto: "next" }),
  );
  assert.throws(() => s.plan({ ...req, onto: "../bad" }));
});
test("peek leaves marker and index alone", (t) => {
  const { s } = repo(t);
  s.start("inspect");
  write("new", "recorded");
  assert.match(s.inspect().toString(), /recorded/);
  assert.equal(git("diff", "--cached"), "");
  assert.equal(s.state.turns.length, 0);
  s.checkpoint();
  assert.throws(() => s.inspect(), /No open/);
});
test("three-way mixed turn includes separate additions and excludes human lines", (t) => {
  const { s, turn } = repo(t);
  write("a", lines.replace("line 12", "outside"));
  turn(() => {
    write("a", read("a").replace("line 14", "inside"));
    write("new", "ok");
  });
  const p = s.plan({ action: "check", selection: ["1"] });
  assert.deepEqual(p.merged, [1]);
  assert.deepEqual(
    p.files.map((f) => f.title),
    ["a", "new"],
  );
  assert.match(p.net, /inside/);
  assert.doesNotMatch(p.net, /outside/);
});
test("repair prefers one earlier hunk over an entire file and omits raw Git output", (t) => {
  const { s, turn } = repo(t);
  turn(() =>
    write(
      "a",
      lines.replace("line 12", "private-first").replace("line 40", "unrelated"),
    ),
  );
  turn(() => write("a", read("a").replace("private-first", "second")));
  assert.throws(
    () => s.plan({ action: "check", selection: ["2"] }),
    (e) => {
      assert.doesNotMatch(e.message, /private-first/);
      assert.deepEqual(e.suggestion, ["1.1.1"]);
      return true;
    },
  );
});
test("dashboard history cache contains counts without source text", (t) => {
  const { s, turn } = repo(t);
  turn(() => write("file", "sensitive data"));
  const cache = new Map();
  const h = s.history(cache);
  assert.doesNotMatch(JSON.stringify(h), /sensitive data/);
  assert.equal(h.turns[0].files[0].hunks[0].added, 1);
  assert.match(s.details(0)[0].hunks[0].text, /sensitive data/);
  assert.deepEqual(s.history(cache), h);
});
test("renaming a turn updates local history and preserves saved patches", (t) => {
  const { s, turn } = repo(t);
  turn(() => write("a", "hello"));
  s.saveSelection("keep", ["1"]);
  const req = { action: "check", selection: ["@keep"] };
  const before = s.plan(req).diff;
  const revision = s.revision();
  for (const label of [" ", "x".repeat(241), "one\ntwo", "one\0two"])
    assert.throws(() => s.renameTurn(1, label));
  assert.throws(() => s.renameTurn(2, "missing"));
  assert.equal(s.revision(), revision);
  s.renameTurn(1, "  Private label  ");
  const reopened = new Session(setup());
  assert.notEqual(reopened.revision(), revision);
  assert.equal(reopened.history().turns[0].label, "Private label");
  assert.equal(reopened.plan(req).diff, before);
  assert.equal(read("a"), "hello");
});

const pair = () => ({
  destinations: [
    { branch: "topic/first", selection: ["1"] },
    { branch: "topic/second", selection: ["2"] },
  ],
});

test("split replays independent named and partial changes from one base", (t) => {
  const { s, turn } = repo(t);
  write("old", "user staged");
  git("add", "old");
  turn(() =>
    write(
      "a",
      lines.replace("line 2\n", "first\n").replace("line 44\n", "second\n"),
    ),
  );
  write("personal", "between turns");
  turn(() => write("later", "later"));
  s.saveSelection("half", ["1.1.1"]);
  const start = git("status", "--porcelain");
  const request = pair();
  request.destinations[0].selection = ["@half", "2"];
  request.destinations[0].squash = "One topic";
  request.destinations[1].selection = ["1.1.2"];
  request.onto = "main";
  const preview = split(s, request);
  assert.equal(preview.applied, false);
  assert.equal(git("branch", "--list", "topic/*"), "");
  assert.equal(preview.shared.length, 0);
  const result = split(s, request, preview.token);
  assert.equal(result.applied, true);
  for (const { branch, tip } of result.branches) {
    assert.equal(git("rev-parse", branch), tip);
    assert.equal(git("rev-parse", branch + "^"), s.state.base);
    assert.equal(git("show", branch + ":old"), "old");
    assert.throws(() => git("show", branch + ":personal"));
  }
  assert.equal(
    git("show", "topic/first:a"),
    lines.replace("line 2\n", "first\n").trimEnd(),
  );
  assert.equal(
    git("show", "topic/second:a"),
    lines.replace("line 44\n", "second\n").trimEnd(),
  );
  assert.equal(git("log", "-1", "--format=%s", "topic/first"), "One topic");
  assert.equal(git("show", "topic/first:later"), "later");
  assert.throws(() => git("show", "topic/second:later"));
  assert.equal(git("status", "--porcelain"), start);
  assert.equal(git("branch", "--show-current"), "main");
});
test("split rejects dependent, invalid, sensitive and stale destinations without publishing any branch", (t) => {
  const { s, turn } = repo(t);
  turn(() => write("a", "first"));
  turn(() => write("a", "second"));
  turn(() => write(".env", "private"));
  const request = pair();
  assert.throws(() => split(s, request, "cli"), /topic\/second.*overlapping/);
  request.destinations[1].selection = ["3"];
  assert.throws(() => split(s, request, "cli"), /Potential secrets/);
  request.destinations[1].selection = ["1", "2"];
  const preview = split(s, request);
  assert.deepEqual(preview.shared, [
    { id: "1.1.1", branches: ["topic/first", "topic/second"] },
  ]);
  request.destinations[1].squash = "Updated subject";
  assert.throws(() => split(s, request, preview.token), /Preview changed/);
  for (const branch of [
    "topic/first",
    "topic",
    "topic/first/nested",
    "TOPIC/first",
    "bad name",
    "-bad",
  ]) {
    request.destinations[1].branch = branch;
    assert.throws(() => split(s, request, "cli"));
  }
  assert.equal(git("branch", "--list", "topic/*"), "");
  assert.equal(read("a"), "second");
});
test("late ref collision rolls back the entire split transaction", (t) => {
  const { s, turn } = repo(t);
  turn(() => write("one", "1"));
  turn(() => write("two", "2"));
  const publish = s.publish.bind(s);
  s.publish = (...args) => {
    git("branch", "topic/second", "main");
    publish(...args);
  };
  assert.throws(
    () => split(s, pair(), "cli"),
    /already exists|cannot lock|reference/,
  );
  assert.equal(git("branch", "--list", "topic/first"), "");
  assert.equal(git("rev-parse", "topic/second"), s.state.base);
});
test("a failing test on the second destination leaves no split branches or test worktrees", (t) => {
  const { s, turn } = repo(t);
  turn(() => write("one", "1"));
  turn(() => write("two", "2"));
  const initial = git("worktree", "list", "--porcelain");
  const request = {
    ...pair(),
    test: `node -e "if(require('node:fs').existsSync('two'))process.exit(5)"`,
  };
  const preview = split(s, request);
  assert.throws(
    () => split(s, request, preview.token),
    /topic\/second.*Test failed/,
  );
  assert.equal(git("worktree", "list", "--porcelain"), initial);
  assert.equal(git("branch", "--list", "topic/*"), "");
});
test("split parses CLI destinations, named selections and optional verification", () => {
  const parsed = splitOptions([
    "a=1,3",
    "b=@saved",
    "--onto",
    "main",
    "--test",
    "echo ok",
    "--apply",
  ]);
  assert.equal(parsed.apply, true);
  assert.deepEqual(parsed.request.destinations, [
    { branch: "a", selection: ["1", "3"] },
    { branch: "b", selection: ["@saved"] },
  ]);
  assert.equal(parsed.request.onto, "main");
  assert.throws(() =>
    splitOptions(["a=1", "b=2", "--expect", "cli", "--apply"]),
  );
  assert.throws(() =>
    splitOptions(["a=1", "b=2", "--json", "--test", "echo ok"]),
  );
  assert.throws(() => splitOptions(["a=1", "b=2", "--branch", "oops"]));
});
test("find matches changed lines only and reports old and new line numbers", (t) => {
  const { s, turn } = repo(t);
  turn(() =>
    write(
      "a",
      lines
        .replace("line 2\n", "My WORD\nword\n")
        .replace("line 40\n", "word\n"),
    ),
  );
  write("private", "word outside");
  turn(() => write("other", "WORD\n"));
  const find = (q) => findPage(s, q).results;
  const matches = find({ text: "word", side: "added" });
  assert.deepEqual(
    matches.map((m) => [m.key, m.line, m.hits]),
    [
      ["1.1.1", 3, 2],
      ["1.1.2", 42, 1],
      ["2.1.1", 1, 1],
    ],
  );
  assert.equal(
    find({ text: "WORD", path: "other", exactCase: true }).length,
    1,
  );
  assert.equal(find({ text: "Word", exactCase: true }).length, 0);
  assert.equal(find({ text: "line 2", side: "removed" })[0].line, 3);
  assert.equal(find({ text: "line 3" }).length, 0);
  assert.equal(find({ text: "word outside" }).length, 0);
  assert.equal(find({ text: "@@" }).length, 0);
  assert.throws(() => find({ text: "", side: "added" }));
});
test("search pagination returns every block once, even across large turns", (t) => {
  const { s, turn } = repo(t);
  turn(() => {
    for (let i = 0; i < 105; i++) write("change" + i, "target");
  });
  const q = { text: "target" };
  const first = findPage(s, q),
    second = findPage(s, q, first.next);
  assert.equal(first.results.length, 100);
  assert.equal(second.results.length, 5);
  assert.equal(
    new Set([...first.results, ...second.results].map((m) => m.key)).size,
    105,
  );
  assert.equal(second.next, undefined);
});

test("split refuses an existing branch prefix and a target that moves after tests", (t) => {
  const { s, turn } = repo(t);
  turn(() => write("first", "one"));
  turn(() => write("second", "two"));
  const request = { ...pair(), onto: "stable" };
  git("branch", "stable");
  request.destinations[0].branch = "main/chore";
  assert.throws(() => split(s, request), /conflicts with main/);
  request.destinations[0].branch = "topic/first";
  const preview = split(s, request);
  const publish = s.publish.bind(s);
  s.publish = (...args) => {
    const moved = git(
      "commit-tree",
      git("rev-parse", "HEAD^{tree}"),
      "-p",
      "HEAD",
      "-m",
      "new base",
    );
    git("update-ref", "refs/heads/stable", moved);
    publish(...args);
  };
  assert.throws(
    () => split(s, request, preview.token),
    /expected|lock ref|verify/,
  );
  assert.equal(git("branch", "--list", "topic/*"), "");
});

test("a staged removal followed by an ignored replacement stays private", (t) => {
  const { s } = repo(t);
  s.start("Remove tracked file");
  git("rm", "--cached", "old");
  write(".gitignore", "secret\nold\n");
  write("old", "private replacement");
  s.checkpoint();
  assert.doesNotMatch(JSON.stringify(s.history()), /private replacement/);
  assert.equal(read("old"), "private replacement");
  assert.equal(git("ls-files", "old"), "");
});
