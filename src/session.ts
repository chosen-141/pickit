import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { join } from "node:path";
import { Store, git } from "./git.js";
import { files } from "./patch.js";
import { createHash } from "node:crypto";

type Marker = {
  hook?: string;
  blocked?: boolean;
  before: string;
  label: string;
  start: string;
};
type Turn = Marker & { after: string; end: string };
type Backup = { before: string; after: string; date: string; action: string };
type State = {
  version: 1;
  base: string;
  active?: Marker;
  turns: Turn[];
  backups: Backup[];
};
const now = () => new Date().toISOString();
export type Request = {
  action: "extract" | "commit" | "undo" | "restore";
  selection: string[];
  branch?: string;
  test?: string;
};
export class Session extends Store {
  state: State;
  path: string;
  constructor(dir: string, init = false) {
    super(dir);
    this.path = join(dir, "session.json");
    if (!existsSync(this.path)) {
      if (!init) throw Error("Run pickit init first");
      this.state = {
        version: 1,
        base: git("rev-parse", "HEAD"),
        turns: [],
        backups: [],
      };
      this.save();
    } else {
      const s = JSON.parse(readFileSync(this.path, "utf8"));
      const hash = (v: unknown) =>
        typeof v === "string" && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(v);
      const marker = (m: Marker) =>
        hash(m.before) &&
        typeof m.label === "string" &&
        typeof m.start === "string";
      if (
        s.version !== 1 ||
        !hash(s.base) ||
        !Array.isArray(s.turns) ||
        !Array.isArray(s.backups) ||
        (s.active && !marker(s.active)) ||
        !s.turns.every(
          (t: Turn) => marker(t) && hash(t.after) && typeof t.end === "string",
        ) ||
        !s.backups.every((b: Backup) => hash(b.before) && hash(b.after))
      )
        throw Error("Invalid session metadata");
      this.state = s;
    }
  }
  save() {
    writeFileSync(this.path + ".tmp", JSON.stringify(this.state), {
      mode: 0o600,
    });
    renameSync(this.path + ".tmp", this.path);
  }
  hook(
    event: {
      session_id?: string;
      turn_id?: string;
      hook_event_name?: string;
      agent_id?: string;
      prompt?: string;
    },
    includePrompt = false,
  ) {
    if (
      event.agent_id ||
      typeof event.session_id !== "string" ||
      !event.session_id ||
      !["UserPromptSubmit", "Stop"].includes(event.hook_event_name || "")
    )
      throw Error("Unsupported hook payload");
    const id = createHash("sha256")
      .update(JSON.stringify([event.session_id, event.turn_id]))
      .digest("hex");
    const active = this.state.active;
    if (event.hook_event_name === "UserPromptSubmit") {
      if (active) {
        active.blocked = true;
        this.save();
        throw Error("Overlapping turns. Use cancel to discard the marker.");
      }
      this.start(
        includePrompt && event.prompt?.trim()
          ? event.prompt
          : "Agent turn " + (this.state.turns.length + 1),
        id,
      );
    } else {
      if (!active?.hook || active.hook !== id)
        throw Error("Unmatched Stop event");
      this.checkpoint();
    }
  }
  start(label: string, hook?: string) {
    if (this.state.active) throw Error("A turn is already open");
    if (!label.trim()) throw Error("Supply a short prompt label");
    if (this.state.base !== git("rev-parse", "HEAD"))
      throw Error(
        "HEAD changed. Return to the original base or use a fresh worktree.",
      );
    this.state.active = { hook, before: this.snapshot(), label, start: now() };
    this.save();
  }
  checkpoint() {
    const active = this.state.active;
    if (active?.blocked) throw Error("Ambiguous turn. Use cancel.");
    if (!active) throw Error("No open turn. Use start before editing.");
    if (this.state.base !== git("rev-parse", "HEAD"))
      throw Error("HEAD changed during recording");
    this.state.turns.push({ ...active, after: this.snapshot(), end: now() });
    delete this.state.active;
    this.save();
  }
  changes(t: Turn, i: number) {
    return files(this.diff(t.before, t.after), i + 1);
  }
  history() {
    return {
      ...this.state,
      repo: process.cwd().split("/").pop(),
      turns: this.state.turns.map((t, i) => ({
        ...t,
        id: i + 1,
        files: this.changes(t, i).map((f) => ({
          ...f,
          hunks: f.hunks.map(({ key, text }) => ({ key, text })),
        })),
      })),
    };
  }
  plan(req: Request, confirm?: string) {
    const { action, selection, branch } = req;
    if (this.state.active) throw Error("Checkpoint the open turn first");
    if (
      !["extract", "commit", "undo", "restore"].includes(action) ||
      !Array.isArray(selection) ||
      !selection.length
    )
      throw Error("Select at least one change");
    const live = action === "undo" || action === "restore";
    const base = this.state.base;
    if (!live) {
      if (
        typeof branch !== "string" ||
        !branch ||
        branch.startsWith("-") ||
        git("check-ref-format", "--branch", branch) !== branch ||
        git("branch", "--list", branch)
      )
        throw Error("Choose a valid new branch name");
    }
    const before = live
      ? this.snapshot()
      : this.cmd("rev-parse", base + "^{tree}");
    this.cmd("read-tree", before);
    let head = base;
    const commits: string[] = [];
    const previews: string[] = [];
    if (action === "restore") {
      const b = this.state.backups[Number(selection[0]) - 1];
      if (!b || selection.length !== 1) throw Error("Choose one backup number");
      this.apply(this.diff(b.after, b.before));
    } else {
      const pending = new Set(selection);
      const steps = this.state.turns
        .map((t, i) => {
          const chunks: Buffer[] = [];
          for (const f of this.changes(t, i)) {
            const chosen = f.hunks.filter((h) =>
              selection.some((k) => {
                if (k === h.key || h.key.startsWith(k + ".")) {
                  pending.delete(k);
                  return true;
                }
                return false;
              }),
            );
            // Each file needs one patch header even when selecting disjoint hunks.
            for (const [j, h] of chosen.entries()) {
              const offset = h.bytes.indexOf("\n@@ ") + 1;
              chunks.push(j ? h.bytes.subarray(offset) : h.bytes);
            }
          }
          return { id: i + 1, patch: Buffer.concat(chunks), label: t.label };
        })
        .filter((s) => s.patch.length);
      if (pending.size || !steps.length)
        throw Error("Unknown or empty selection: " + [...pending]);
      for (const step of live ? steps.reverse() : steps) {
        this.apply(step.patch, live);
        if (!live) {
          previews.push(step.patch.toString());
          const message = "Pickit turn " + step.id;
          commits.push(message);
          head = this.raw([
            "commit-tree",
            this.cmd("write-tree"),
            "-p",
            head,
            "-m",
            message,
          ])
            .toString()
            .trim();
        }
      }
    }
    const after = this.cmd("write-tree");
    const patch = this.diff(before, after);
    if (!patch.length && live) throw Error("No changes to apply");
    const token = createHash("sha256")
      .update(JSON.stringify([req, this.state, before, after]))
      .digest("hex");
    if (confirm) {
      if (confirm !== token && confirm !== "cli")
        throw Error("Preview changed. Review again.");
      if (live) {
        if (this.snapshot() !== before) throw Error("Working tree changed");
        this.state.backups.push({
          before,
          after,
          date: now(),
          action: action + " " + selection.join(","),
        });
        this.save();
        this.apply(patch, false, true);
      } else {
        if (req.test) this.test(head, req.test);
        this.publish(head, base, branch!);
      }
    }
    return {
      token,
      commits,
      diff: live
        ? patch.toString()
        : previews.map((p, i) => commits[i] + "\n" + p).join("\n"),
      branch,
      applied: !!confirm,
    };
  }
}
