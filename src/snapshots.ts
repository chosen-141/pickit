import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { git } from "./git.js";
import type { Session } from "./session.js";
import { files } from "./patch.js";

export function point(s: Session, id: string) {
  if (id === "base") return s.cmd("rev-parse", s.state.base + "^{tree}");
  if (typeof id !== "string" || !/^(before:)?[1-9]\d*$/.test(id))
    throw Error("Choose base, a turn number, or before:N.");
  const turn = s.state.turns[Number(id.replace(/^before:/, "")) - 1];
  if (!turn) throw Error("Turn not found. Run pickit history.");
  return id.startsWith("before:") ? turn.before : turn.after;
}

function describe(s: Session, start: string, end: string) {
  const patch = s.diff(start, end);
  const rows = files(patch, 0);
  // Use Git's literal NUL-separated paths for file retrieval, never parsed diff headings.
  const names = s
    .raw([
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--no-renames",
      "--name-only",
      "-z",
      start,
      end,
    ])
    .toString()
    .split("\0")
    .slice(0, -1);
  if (names.length !== rows.length)
    throw Error("Cannot match diff headers with file names.");
  return {
    files: rows.map((f, i) => ({
      title: names[i],
      status: f.status,
      hunks: f.hunks.map((h) => h.text),
    })),
    stat: s
      .cmd(
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        "--shortstat",
        start,
        end,
      )
      .trim(),
  };
}
export function compare(s: Session, from: string, to: string) {
  return describe(s, point(s, from), point(s, to));
}

export function readVersion(
  s: Session,
  id: string,
  path: string,
  browser = false,
) {
  if (
    typeof path !== "string" ||
    !path ||
    path.includes("\0") ||
    path.split("/").some((p) => !p || p === "." || p === "..")
  )
    throw Error(
      "Use the exact repository-relative path shown by pickit compare.",
    );
  const row = s.raw([
    "--literal-pathspecs",
    "ls-tree",
    "-z",
    "--full-tree",
    point(s, id),
    "--",
    path,
  ]);
  const tab = row.indexOf(9);
  const match = row
    .subarray(0, tab)
    .toString()
    .match(/^100(?:644|755) blob ([a-f0-9]+)$/);
  if (!match || !row.subarray(tab + 1, -1).equals(Buffer.from(path)))
    throw Error(
      "No regular file at that path and snapshot. Links and folders cannot be copied.",
    );
  if (browser && Number(s.cmd("cat-file", "-s", match[1])) > 16 * 1024 * 1024)
    throw Error("Over 16 MiB. Use pickit copy in the terminal.");
  return s.raw(["cat-file", "blob", match[1]]);
}

// Capture one observable state without assigning previous edits to an AI prompt.
export function capture(
  s: Session,
  source: "working" | "staged",
  confirm?: string,
) {
  if (!["working", "staged"].includes(source))
    throw Error("Choose working or staged changes.");
  if (s.state.active || s.state.turns.length)
    throw Error(
      "Capture needs an empty session. Finish any open recording and use pickit new NAME.",
    );
  if (git("rev-parse", "HEAD") !== s.state.base)
    throw Error("HEAD changed. Start a new session first.");
  const before = point(s, "base"),
    after = s.snapshot(source === "staged");
  if (before === after)
    throw Error(
      source === "staged"
        ? "No staged changes to capture."
        : "No changes to capture. Start a new turn before editing.",
    );
  const token = createHash("sha256")
    .update(JSON.stringify([s.revision(), source, before, after]))
    .digest("hex");
  const result = describe(s, before, after);
  if (confirm !== undefined) {
    if (confirm !== "cli" && confirm !== token)
      throw Error("Changes no longer match the preview. Review them again.");
    if (git("rev-parse", "HEAD") !== s.state.base)
      throw Error("HEAD changed. Review your session.");
    const time = new Date().toISOString();
    s.state.turns.push({
      capture: source,
      before,
      after,
      start: time,
      end: time,
      label:
        source === "staged"
          ? "Captured staged changes"
          : "Captured working changes",
    });
    s.save();
  }
  return { ...result, token, source, applied: confirm !== undefined };
}

export function snapshotCli(
  s: Session,
  cmd: string,
  args: string[],
  cwd: string,
) {
  if (cmd === "copy") {
    const [id, path, flag, output] = args;
    if (args.length !== 4 || flag !== "--output" || !output)
      throw Error("Use pickit copy POINT PATH --output NEW_FILE");
    const target = resolve(cwd, output);
    writeFileSync(target, readVersion(s, id, path), {
      flag: "wx",
      mode: 0o600,
    });
    return console.log("Saved", target);
  }
  if (cmd === "compare") {
    const [from, to, flag] = args;
    if (args.length < 2 || args.length > 3 || (flag && flag !== "--json"))
      throw Error("Use pickit compare FROM TO [--json]");
    if (flag) return console.log(JSON.stringify(compare(s, from, to)));
    return process.stdout.write(s.diff(point(s, from), point(s, to)));
  }
  const flags = new Set<string>();
  let expected: string | undefined;
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (
      flags.has(flag) ||
      !["--staged", "--json", "--apply", "--expect"].includes(flag)
    )
      throw Error(
        "Use pickit capture [--staged] [--apply] [--expect TOKEN] [--json]",
      );
    flags.add(flag);
    if (flag === "--expect") {
      expected = args[++i];
      if (!/^[0-9a-f]{64}$/.test(expected))
        throw Error("Invalid preview token.");
    }
  }
  if (expected && !flags.has("--apply"))
    throw Error("--expect requires --apply");
  const result = capture(
    s,
    flags.has("--staged") ? "staged" : "working",
    flags.has("--apply") ? (expected ?? "cli") : undefined,
  );
  if (flags.has("--json")) return console.log(JSON.stringify(result));
  console.log("Existing " + result.source + " edits · " + result.stat);
  for (const file of result.files)
    console.log(file.status, JSON.stringify(file.title));
  console.log(
    result.applied
      ? "Saved as turn 1 with no prompt attribution. Files and index unchanged."
      : "One local snapshot without prompt attribution. To save this exact preview add --apply --expect " +
          result.token,
  );
}
