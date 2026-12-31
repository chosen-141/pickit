import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "pickit hooks "));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
  const git = (...args) => execFileSync("git", args, { cwd, encoding: "utf8" });
  git("init", "-qb", "main");
  git(
    "-c",
    "user.name=Demo",
    "-c",
    "user.email=demo@example.org",
    "commit",
    "--allow-empty",
    "-qm",
    "base",
  );
  const run = (args, input, code = 0) => {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd,
      input: JSON.stringify(input),
      encoding: "utf8",
    });
    assert.equal(result.status, code, result.stderr + result.stdout);
    return code ? result.stderr : result.stdout;
  };
  const write = (path, data) => writeFileSync(join(cwd, path), data);
  const read = (path) => readFileSync(join(cwd, path), "utf8");
  return { cwd, run, git, write, read };
}
for (const [agent, path] of [
  ["claude", ".claude/settings.local.json"],
  ["codex", ".codex/hooks.json"],
]) {
  test(
    agent + " setup merges existing settings and records only changed files",
    (t) => {
      const { cwd, git, run, read, write } = fixture(t);
      mkdirSync(join(cwd, "." + agent));
      const existing = {
        hooks: { Stop: [{ hooks: [{ type: "command", command: "other" }] }] },
        extra: true,
      };
      write(path, JSON.stringify(existing));
      const install = ["hooks", "install", agent];
      run(install);
      const configured = read(path);
      run(install);
      assert.equal(read(path), configured);
      assert.match(run(["hooks", "status", agent]), /2\/2/);
      const config = JSON.parse(configured);
      const event = (name, code = 0) =>
        run(
          config.hooks[name].at(-1).hooks[0].command.split(" ").slice(1),
          {
            hook_event_name: name,
            session_id: "one",
            ...(agent === "codex" ? { turn_id: "turn" } : {}),
            prompt: "secret prompt",
          },
          code,
        );
      event("UserPromptSubmit");
      assert.deepEqual(JSON.parse(event("Stop")), {});
      write("notes", "staged");
      git("add", "notes");
      write("notes", "personal");
      event("UserPromptSubmit");
      run(["hook", "--managed", agent], {
        hook_event_name: "UserPromptSubmit",
        agent_id: "child",
        session_id: "other",
      });
      write("work", "change");
      assert.deepEqual(JSON.parse(event("Stop")), {});
      const history = run(["history", "--json"]);
      assert.doesNotMatch(history, /secret prompt/);
      assert.deepEqual(
        JSON.parse(history).turns.map((t) => t.files.map((f) => f.title)),
        [["work"]],
      );
      assert.equal(git("show", ":notes"), "staged");
      assert.equal(read("notes"), "personal");
      config.later = "keep";
      write(path, JSON.stringify(config));
      run(["hooks", "remove", agent]);
      assert.deepEqual(JSON.parse(read(path)), { ...existing, later: "keep" });
    },
  );
}
test("invalid settings survive installation unchanged", (t) => {
  const { cwd, run, write, read } = fixture(t);
  mkdirSync(join(cwd, ".codex"));
  for (const content of [
    "private-settings",
    '{"hooks":{"Stop":null}}',
    '{"hooks":{"Stop":[{"hooks":[{"command":"pickit hook"}]}]}}',
  ]) {
    write(".codex/hooks.json", content);
    assert.doesNotMatch(
      run(["hooks", "install", "codex"], undefined, 1),
      /private-settings/,
    );
    assert.equal(read(".codex/hooks.json"), content);
  }
});
test("overlap recovery binds the full interval to the reviewed snapshot", (t) => {
  const { run, write, read } = fixture(t);
  run(["init"]);
  const begin = { session_id: "abc", hook_event_name: "UserPromptSubmit" };
  run(["hook"], begin);
  write("one", "first");
  run(["hook"], begin, 1);
  assert.equal(JSON.parse(run(["status", "--json"])).blocked, true);
  const preview = () => run(["recover"]).match(/--expect ([a-f0-9]{64})/)[1];
  const apply = (token) => ["recover", "--apply", "--expect", token];
  const old = preview();
  write("one", "later");
  assert.match(run(apply(old), undefined, 1), /Preview changed/);
  run(apply(preview()));
  assert.equal(read("one"), "later");
  assert.match(run(["diff", "1"]), /later/);
  assert.equal(JSON.parse(run(["status", "--json"])).recording, null);
});
