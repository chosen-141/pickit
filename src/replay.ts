import { files } from "./patch.js";
import type { Store } from "./git.js";
import type { Request } from "./session.js";

export type Changes = ReturnType<typeof files>;
export function selectSteps(
  selection: string[],
  count: number,
  load: (i: number) => Changes,
) {
  const pending = new Set(selection),
    requested = new Set(selection);
  const ids = new Set(selection.map((k) => Number(k.split(".")[0])));
  const steps = [];
  for (let i = 0; i < count; i++) {
    if (!ids.has(i + 1)) continue;
    const keys: string[] = [],
      chunks: Buffer[] = [],
      paths: string[] = [];
    for (const f of load(i)) {
      let first = true;
      for (const h of f.hunks) {
        const [turn, file] = h.key.split(".");
        const match = [turn, turn + "." + file, h.key].find((k) =>
          requested.has(k),
        );
        if (!match) continue;
        pending.delete(match);
        keys.push(h.key);
        if (first) paths.push(f.title);
        // Multiple selected hunks need exactly one file header.
        chunks.push(
          first ? h.bytes : h.bytes.subarray(h.bytes.indexOf("\n@@ ") + 1),
        );
        first = false;
      }
    }
    if (chunks.length)
      steps.push({ id: i + 1, patch: Buffer.concat(chunks), paths, keys });
  }
  if (pending.size || !steps.length)
    throw Error(
      "Unknown or empty selection: " + [...pending] + ". Check pickit history.",
    );
  return steps;
}
export class ReplayConflict extends Error {
  constructor(
    message: string,
    public turn: number,
    public paths: string[],
    public suggestion: string[] = [],
  ) {
    super(message);
  }
}

// Test a limited number of file-level additions in the private index. A hint
// is only offered if the *entire* revised selection replays against the target.
export function suggest(
  error: ReplayConflict,
  selected: string[],
  load: (i: number) => Changes,
  verify: (keys: string[]) => void,
) {
  const chosen = new Set(selected),
    extras: string[] = [];
  let attempts = 0;
  for (
    let i = error.turn - 2;
    i >= 0 && i >= error.turn - 41 && attempts < 8;
    i--
  ) {
    for (const file of load(i)) {
      if (!error.paths.includes(file.title)) continue;
      const add = file.hunks
        .map((h) => h.key)
        .filter((key) => !chosen.has(key));
      if (!add.length) continue;
      extras.push(...add);
      const trials = add.length > 1 ? add.slice(0, 4).map((key) => [key]) : [];
      trials.push(add);
      if (extras.length !== add.length) trials.push(extras);
      for (const candidate of trials) {
        if (++attempts > 8) return;
        try {
          verify([...selected, ...candidate]);
        } catch {
          continue;
        }
        error.suggestion = [...candidate];
        error.message +=
          " Verified replay with additional hunks: " +
          candidate.join(", ") +
          ". Review before including them.";
        return;
      }
    }
  }
}

export function replay(
  store: Store,
  req: Request,
  steps: ReturnType<typeof selectSteps>,
  before: string,
  load: (i: number) => Changes,
  count: number,
) {
  const undo = req.action === "undo";
  const commits: { message: string; tree: string; diff: string }[] = [];
  let previous = before;
  const merged: number[] = [];
  for (const step of undo ? steps.reverse() : steps) {
    try {
      if (undo) store.apply(step.patch, true);
      else if (store.forward(step.patch, previous)) merged.push(step.id);
    } catch (error) {
      const related = [];
      for (
        let i = undo ? step.id + 1 : step.id - 1;
        i > 0 &&
        i <= count &&
        related.length < 4 &&
        Math.abs(i - step.id) <= 40;
        i += undo ? 1 : -1
      ) {
        if (load(i - 1).some((f) => step.paths.includes(f.title)))
          related.push("#" + i);
      }
      const hint = related.length
        ? "Review overlapping turns " + related.join(", ") + "."
        : "Check for edits made outside recorded turns.";
      throw new ReplayConflict(
        "Turn #" +
          step.id +
          " (" +
          step.paths.slice(0, 4).join(", ") +
          "). " +
          hint +
          " " +
          (error instanceof Error ? error.message : String(error)),
        step.id,
        step.paths,
      );
    }
    if (undo) continue;
    const tree = store.cmd("write-tree");
    if (tree === previous)
      throw Error(
        "Turn #" +
          step.id +
          " is already present on the target. Remove it from this selection.",
      );
    if (!req.squash && req.action !== "export") {
      const message = req.messages?.[step.id] ?? "Pickit turn " + step.id;
      commits.push({
        message,
        tree,
        diff: store.diff(previous, tree).toString(),
      });
    }
    previous = tree;
  }
  if (req.squash) {
    const tree = store.cmd("write-tree");
    if (tree === before)
      throw Error(
        "Selected changes cancel each other out. No net changes to squash.",
      );
    commits.push({
      message: req.squash,
      tree,
      diff: store.diff(before, tree).toString(),
    });
  }
  for (const { message } of commits)
    if (
      typeof message !== "string" ||
      !message.trim() ||
      message.length > 240 ||
      /[\r\n\0]/.test(message)
    )
      throw Error("Use a single commit subject of 1–240 characters.");
  return { commits, merged };
}
