import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { basename } from "node:path";
import { Store, git } from "./git.js";
import {
  current,
  metadata,
  sessions,
  activate,
  expandSelection,
} from "./library.js";
import { selectSteps, replay } from "./replay.js";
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
  messages?: Record<number, string>;
  squash?: string;
  allowSensitive?: boolean;
  action: "export" | "extract" | "commit" | "undo" | "restore";
  selection: string[];
  branch?: string;
  test?: string;
};
export class Session extends Store {
  state: State;
  path: string;
  constructor(
    dir: string,
    init = false,
    public name = current(dir),
  ) {
    super(dir);
    this.path = metadata(dir, name);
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
  switchTo(name: string, create = false) {
    if (this.state.active)
      throw Error(
        "Finish or cancel the current turn before switching sessions.",
      );
    if (create && existsSync(metadata(this.dir, name)))
      throw Error("Session already exists. Use pickit use " + name);
    const next = new Session(this.dir, create, name);
    activate(this.dir, next.name);
    return next;
  }
  revision() {
    return createHash("sha256")
      .update(
        JSON.stringify([
          this.name,
          this.state,
          git("rev-parse", "HEAD"),
          sessions(this.dir),
        ]),
      )
      .digest("hex");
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
        "HEAD changed. Return to the original base or start another session with pickit new <name>.",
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
  outside(i: number) {
    const turn = this.state.turns[i];
    if (!turn) throw Error("Turn not found");
    return [
      i === 0 ? this.state.base : this.state.turns[i - 1].after,
      turn.before,
    ] as const;
  }
  history() {
    return {
      ...this.state,
      repo: basename(process.cwd()),
      name: this.name,
      sessions: sessions(this.dir),
      revision: this.revision(),
      head: git("rev-parse", "HEAD"),
      turns: this.state.turns.map((t, i) => ({
        ...t,
        id: i + 1,
        outside:
          i > 0 && this.state.turns[i - 1].after === t.before
            ? []
            : this.cmd(
                "diff",
                "--no-ext-diff",
                "--no-textconv",
                "--no-renames",
                "--name-only",
                "-z",
                ...this.outside(i),
              )
                .split("\0")
                .filter(Boolean),
        files: this.changes(t, i).map((f) => ({
          ...f,
          hunks: f.hunks.map(({ key, text }) => ({ key, text })),
        })),
      })),
    };
  }
  plan(req: Request, confirm?: string) {
    const { action, branch } = req;
    if (this.state.active) throw Error("Finish recording first.");
    if (
      !["undo", "restore", "extract", "commit", "export"].includes(action) ||
      !Array.isArray(req.selection) ||
      !req.selection.every((k) => typeof k === "string")
    )
      throw Error("Choose an action and changes.");
    const base = this.state.base;
    const live = action === "undo" || action === "restore";
    const publish = !live && action !== "export";
    const count = this.state.turns.length;
    const selection = expandSelection(req.selection.join(","), count);
    if (live && git("rev-parse", "HEAD") !== base)
      throw Error(
        "HEAD changed. Return to the session base before changing files.",
      );
    if (!publish && (req.test || req.squash || req.messages))
      throw Error("Commit and test options require extraction.");
    if (publish) {
      if (
        typeof branch !== "string" ||
        !branch ||
        branch.startsWith("-") ||
        git("check-ref-format", "--branch", branch) !== branch ||
        git("branch", "--list", branch)
      )
        throw Error("Choose a valid new branch name.");
    }
    const before = live
      ? this.snapshot()
      : this.cmd("rev-parse", base + "^{tree}");
    this.cmd("read-tree", before);
    const load = (i: number) => this.changes(this.state.turns[i], i);
    const steps =
      action === "restore" ? [] : selectSteps(selection, count, load);
    const sensitive = [
      ...new Set(
        steps
          .flatMap((s) => s.paths)
          .filter((p) =>
            /(^|\/)(\.env(\..*)?|\.npmrc|credentials(\.json)?|id_(rsa|ed25519)|[^/]+\.(pem|key|p12))$/i.test(
              p,
            ),
          ),
      ),
    ];
    if (!live && sensitive.length && req.allowSensitive !== true)
      throw Error(
        "Potential secrets: " +
          sensitive.join(", ") +
          ". Review these files before using --allow-sensitive.",
      );
    if (action === "restore") {
      if (!/^[1-9]\d*$/.test(req.selection.join(",")))
        throw Error("Choose one backup number.");
      const b = this.state.backups[Number(selection[0]) - 1];
      if (!b || selection.length !== 1)
        throw Error("Choose one backup number.");
      this.apply(this.diff(b.after, b.before), false, false, true);
    }
    const planned = replay(this, req, steps, before, load, count);
    const after = this.cmd("write-tree");
    const patch = this.diff(before, after);
    if (!patch.length && !publish) throw Error("No net changes.");
    const token = createHash("sha256")
      .update(
        JSON.stringify([req, this.name, this.state, before, after, planned]),
      )
      .digest("hex");
    if (confirm) {
      if (confirm !== token && confirm !== "cli")
        throw Error("Preview changed. Review again.");
      if (live) {
        if (this.snapshot() !== before || git("rev-parse", "HEAD") !== base)
          throw Error("Working tree changed");
        this.apply(patch, false, true, true);
        const backup = {
          before,
          after,
          date: now(),
          action: action + " " + selection.join(","),
        };
        this.state.backups.push(backup);
        this.save();
        this.apply(patch, false, true);
      } else if (publish) {
        let head = base;
        for (const { message, tree } of planned)
          head = this.cmd("commit-tree", tree, "-p", head, "-m", message);
        if (req.test) this.test(head, req.test);
        this.publish(head, base, branch!);
      }
    }
    return {
      token,
      commits: planned.map((c) => c.message),
      diff: publish
        ? planned.map((c) => c.message + "\n" + c.diff).join("\n")
        : patch.toString(),
      branch,
      applied: !!confirm,
      patch: action === "export" ? patch.toString("base64") : undefined,
      stat: this.cmd(
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--shortstat",
        before,
        after,
      ).trim(),
    };
  }
}
