import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, delimiter } from "node:path";
import { tmpdir } from "node:os";

export function run(
  args: string[],
  input?: Buffer | string,
  env: NodeJS.ProcessEnv = {},
  cwd = process.cwd(),
  rejectOffset = false,
) {
  const r = spawnSync(
    "git",
    ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", ...args],
    {
      cwd,
      env: { ...process.env, ...env, LC_ALL: "C" },
      input,
      maxBuffer: 128 * 1024 * 1024,
    },
  );
  if (r.error) throw r.error;
  if (r.status !== 0)
    throw Error(
      r.stderr.toString().trim() || "Git operation failed: " + args[0],
    );
  // Git can silently find a different copy of a repeated block on undo.
  if (rejectOffset && /\(offset -?\d+ lines?\)/.test(r.stderr.toString()))
    throw Error(
      "Patch moved from its recorded lines. Review intervening edits before undoing.",
    );
  return r.stdout;
}
export const git = (...args: string[]) => run(args).toString().trimEnd();
export function checkEnvironment() {
  for (const k of [
    "GIT_INDEX_FILE",
    "GIT_DIR",
    "GIT_WORK_TREE",
    "GIT_OBJECT_DIRECTORY",
    "GIT_COMMON_DIR",
  ])
    if (process.env[k]) throw Error("Unset " + k + " first");
}
export function setup() {
  checkEnvironment();
  process.chdir(git("rev-parse", "--show-toplevel"));
  try {
    git("rev-parse", "--verify", "HEAD");
  } catch {
    throw Error(
      "Make your first Git commit before recording, or try pickit demo.",
    );
  }
  const dir = join(git("rev-parse", "--absolute-git-dir"), "pickit");
  mkdirSync(join(dir, "objects"), { recursive: true, mode: 0o700 });
  return dir;
}
export class Store {
  env: NodeJS.ProcessEnv;
  constructor(public dir: string) {
    this.env = {
      GIT_OBJECT_DIRECTORY: join(dir, "objects"),
      GIT_ALTERNATE_OBJECT_DIRECTORIES: [
        git("rev-parse", "--path-format=absolute", "--git-path", "objects"),
        process.env.GIT_ALTERNATE_OBJECT_DIRECTORIES,
      ]
        .filter(Boolean)
        .join(delimiter),
      GIT_INDEX_FILE: join(dir, "index"),
    };
  }
  raw(args: string[], input?: Buffer | string) {
    return run(args, input, this.env);
  }
  cmd(...args: string[]) {
    return this.raw(args).toString().trimEnd();
  }
  snapshot(stagedOnly = false) {
    const entries = run(["ls-files", "--stage", "-z"]);
    const index = entries.toString("latin1");
    if (/(?:^|\0)\d+ [a-f0-9]+ [123]\t/.test(index))
      throw Error("Resolve Git conflicts first");
    if (git("ls-files", "-t").match(/^S /m))
      throw Error("Sparse checkouts are unsupported");
    if (/(?:^|\0)160000 /.test(index))
      throw Error("Submodules are unsupported");
    if (stagedOnly) {
      // Keep index flags (including intent-to-add) without letting write-tree
      // update the user's cache-tree extension.
      copyFileSync(
        git("rev-parse", "--git-path", "index"),
        join(this.dir, "index"),
      );
      return this.cmd("write-tree");
    }
    this.cmd("read-tree", "--empty");
    this.raw(["update-index", "-z", "--index-info"], entries);
    this.cmd("add", "-A", "--", ".");
    if (this.cmd("ls-files", "--stage").match(/^160000 /m))
      throw Error(
        "Nested Git repositories are unsupported. Ignore the nested directory first.",
      );
    return this.cmd("write-tree");
  }
  diff(a: string, b: string) {
    return this.raw([
      "-c",
      "core.quotePath=false",
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--binary",
      "--full-index",
      "--no-renames",
      "--no-relative",
      "--diff-algorithm=myers",
      "--inter-hunk-context=0",
      "--no-color",
      "--src-prefix=a/",
      "--dst-prefix=b/",
      "-U3",
      a,
      b,
    ]);
  }
  apply(patch: Buffer, reverse = false, live = false, check = false) {
    const args = [
      "-c",
      "apply.ignoreWhitespace=no",
      "apply",
      "--whitespace=nowarn",
      ...(reverse ? ["-R"] : []),
    ];
    try {
      if (live) {
        if (check) {
          run([...args, "--check"], patch);
          return;
        }
        run(args, patch);
      } else if (reverse || check)
        run(
          [...args, "--cached", "--verbose"],
          patch,
          this.env,
          process.cwd(),
          true,
        );
      else this.raw([...args, "--cached"], patch);
    } catch (e) {
      // Git --verbose may include sensitive preimage lines in its errors.
      if (String(e).includes("Patch moved from its recorded lines."))
        throw Error(
          "Conflict: patch moved from its recorded lines. Review intervening changes.",
        );
      throw Error(
        "Conflict or missing dependency. Review the selected changes and target files.",
      );
    }
  }
  // Never use three-way fallback on live files, deletions or binary patches.
  // An offset match may be the wrong copy of a repeated block. Try the
  // recorded blob as the merge base instead of guessing from nearby lines.
  forward(patch: Buffer, previous: string) {
    try {
      this.apply(patch, false, false, true);
      return false;
    } catch (strict) {
      this.cmd("read-tree", "--reset", previous);
      // Only ordinary text files can be merged. A separate, cleanly
      // applicable addition in the same turn should not block the fallback.
      const groups = [[], []] as Buffer[][];
      for (const file of patch
        .toString("latin1")
        .split(/(?<=\n)(?=diff --git )/)) {
        const header = file.split("\n@@ ", 1)[0];
        const ordinary =
          !/^GIT binary patch$/m.test(header) &&
          /^index [0-9a-f]+\.\.[0-9a-f]+ 100(644|755)$/m.test(header);
        groups[ordinary ? 1 : 0].push(Buffer.from(file, "latin1"));
      }
      const [atomic, text] = groups;
      if (!text.length) throw strict;
      try {
        if (atomic.length)
          this.apply(Buffer.concat(atomic), false, false, true);
        this.raw(
          [
            "-c",
            "apply.ignoreWhitespace=no",
            "apply",
            "--cached",
            "--3way",
            "--whitespace=nowarn",
          ],
          Buffer.concat(text),
        );
        if (this.cmd("ls-files", "--unmerged")) throw strict;
        return true;
      } catch {
        this.cmd("read-tree", "--reset", previous);
        throw strict;
      }
    }
  }
  publish(
    tips: { head: string; branch: string }[],
    base: string,
    onto?: string,
  ) {
    // Copy reachable objects first, then create every new ref in one transaction.
    // "create" fails if another writer created any destination since preview.
    const pack = this.raw(
      ["pack-objects", "--stdout", "--revs"],
      [...tips.map((t) => t.head), "^" + base, ""].join("\n"),
    );
    run(["index-pack", "--stdin"], pack);
    const commands = ["start"];
    if (onto)
      commands.push(
        "verify " +
          (onto === "HEAD" ? "HEAD" : "refs/heads/" + onto) +
          " " +
          base,
      );
    for (const { branch, head } of tips) {
      const ref = "refs/heads/" + branch;
      git("check-ref-format", ref);
      commands.push("option no-deref", "create " + ref + " " + head);
    }
    commands.push("prepare", "commit", "");
    run(["update-ref", "--stdin"], commands.join("\n"));
  }
  test(head: string, command: string) {
    if (this.runCheck(head, command) !== 0)
      throw Error("Test failed. No branch created.");
  }
  runCheck(head: string, command: string, quiet = false) {
    const dir = mkdtempSync(join(tmpdir(), "pickit-"));
    const env = { ...this.env };
    delete env.GIT_INDEX_FILE;
    try {
      run(["worktree", "add", "--detach", dir, head], undefined, env);
      const r = spawnSync(command, {
        cwd: dir,
        shell: true,
        env: { ...process.env, ...env },
        stdio: quiet ? "ignore" : "inherit",
      });
      if (r.error) throw r.error;
      if (r.status === null)
        throw Error("Test interrupted. No result recorded.");
      return r.status;
    } finally {
      try {
        run(["worktree", "remove", "--force", dir], undefined, env);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  }
}
