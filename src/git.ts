import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, delimiter } from "node:path";
import { tmpdir } from "node:os";

export function run(
  args: string[],
  input?: Buffer | string,
  env: NodeJS.ProcessEnv = {},
  cwd = process.cwd(),
) {
  const r = spawnSync(
    "git",
    ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", ...args],
    {
      cwd,
      env: { ...process.env, ...env },
      input,
      maxBuffer: 128 * 1024 * 1024,
    },
  );
  if (r.error) throw r.error;
  if (r.status !== 0)
    throw Error(
      r.stderr.toString().trim() || "Git operation failed: " + args[0],
    );
  return r.stdout;
}
export const git = (...args: string[]) => run(args).toString().trimEnd();
export function setup() {
  for (const k of [
    "GIT_INDEX_FILE",
    "GIT_DIR",
    "GIT_WORK_TREE",
    "GIT_OBJECT_DIRECTORY",
    "GIT_COMMON_DIR",
  ])
    if (process.env[k]) throw Error("Unset " + k + " first");
  process.chdir(git("rev-parse", "--show-toplevel"));
  git("rev-parse", "--verify", "HEAD");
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
  snapshot() {
    if (git("ls-files", "-u")) throw Error("Resolve Git conflicts first");
    if (git("ls-files", "-t").match(/^S /m))
      throw Error("Sparse checkouts are unsupported");
    if (git("ls-files", "--stage").match(/^160000 /m))
      throw Error("Submodules are unsupported");
    this.cmd("read-tree", "HEAD");
    this.raw(
      ["update-index", "-z", "--index-info"],
      run(["ls-files", "--stage", "-z"]),
    );
    this.cmd("add", "-A", "--", ".");
    return this.cmd("write-tree");
  }
  diff(a: string, b: string) {
    return this.raw([
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--binary",
      "--full-index",
      "--no-renames",
      "--no-color",
      "--src-prefix=a/",
      "--dst-prefix=b/",
      "-U3",
      a,
      b,
    ]);
  }
  apply(patch: Buffer, reverse = false, live = false) {
    const args = ["apply", "--whitespace=nowarn", ...(reverse ? ["-R"] : [])];
    try {
      if (live) {
        run([...args, "--check"], patch);
        run(args, patch);
      } else this.raw([...args, "--cached"], patch);
    } catch (e) {
      throw Error(
        "Conflict or missing dependency. Include earlier edits or review the current files. " +
          String(e),
      );
    }
  }
  publish(head: string, base: string, name: string) {
    const pack = this.raw(
      ["pack-objects", "--stdout", "--revs"],
      head + "\n^" + base + "\n",
    );
    run(["index-pack", "--stdin"], pack);
    git("update-ref", "refs/heads/" + name, head, "");
  }
  test(head: string, command: string) {
    const dir = mkdtempSync(join(tmpdir(), "pickit-"));
    const env = { ...this.env };
    delete env.GIT_INDEX_FILE;
    try {
      run(["worktree", "add", "--detach", dir, head], undefined, env);
      const r = spawnSync(command, {
        cwd: dir,
        shell: true,
        env: { ...process.env, ...env },
        stdio: "inherit",
      });
      if (r.status !== 0) throw Error("Test failed. No branch created.");
    } finally {
      try {
        run(["worktree", "remove", "--force", dir], undefined, env);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  }
}
