import { validReport, type TraceReport } from "./trace.js";
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { basename } from "node:path";
import { Store, git } from "./git.js";
import { current, metadata, sessions, activate } from "./library.js";
import { selectionStore, type Saved } from "./selection.js";
import {
  selectSteps,
  replay,
  ReplayConflict,
  suggest,
  type Changes,
} from "./replay.js";
import { files } from "./patch.js";
import { createHash } from "node:crypto";

type Marker = {
  hook?: string;
  blocked?: boolean;
  before: string;
  label: string;
  start: string;
};
type Turn = Marker & {
  capture?: "working" | "staged";
  after: string;
  end: string;
};
type Backup = { before: string; after: string; date: string; action: string };
type State = {
  version: 1;
  trace?: TraceReport;
  saved?: Saved[];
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
  onto?: string;
  action: "check" | "export" | "extract" | "commit" | "undo" | "restore";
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
        (s.trace !== undefined && !validReport(s.trace, s.turns.length)) ||
        (s.saved !== undefined &&
          (!Array.isArray(s.saved) ||
            !s.saved.every(
              (v: Saved) =>
                typeof v?.name === "string" &&
                Array.isArray(v.ids) &&
                v.ids.every((id) => typeof id === "string") &&
                hash(v.digest),
            ))) ||
        (s.active && !marker(s.active)) ||
        !s.turns.every(
          (t: Turn) =>
            marker(t) &&
            (t.capture === undefined ||
              ["working", "staged"].includes(t.capture)) &&
            hash(t.after) &&
            typeof t.end === "string",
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
  renameTurn(id: number, label: string) {
    const turn = this.state.turns[id - 1];
    if (!Number.isSafeInteger(id) || !turn)
      throw Error("Choose a recorded turn number.");
    if (
      typeof label !== "string" ||
      !label.trim() ||
      label.length > 240 ||
      /[\r\n\0]/.test(label)
    )
      throw Error("Use a single line with 1–240 characters.");
    turn.label = label.trim();
    this.save();
  }
  revision() {
    return createHash("sha256")
      .update(
        JSON.stringify([
          this.name,
          this.state,
          git("rev-parse", "HEAD"),
          git("branch", "--show-current"),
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
    provider?: string,
  ) {
    if (
      !event ||
      event.agent_id ||
      (event.turn_id !== undefined && typeof event.turn_id !== "string") ||
      typeof event.session_id !== "string" ||
      !event.session_id ||
      !["UserPromptSubmit", "Stop"].includes(event.hook_event_name || "")
    )
      throw Error("Unsupported hook payload");
    const id = createHash("sha256")
      .update(
        JSON.stringify(
          provider
            ? [provider, event.session_id, event.turn_id]
            : [event.session_id, event.turn_id],
        ),
      )
      .digest("hex");
    const active = this.state.active;
    if (event.hook_event_name === "UserPromptSubmit") {
      if (active) {
        active.blocked = true;
        this.save();
        throw Error(
          "Overlapping turns. Stop editing and run pickit recover or pickit cancel.",
        );
      }
      this.start(
        includePrompt && typeof event.prompt === "string" && event.prompt.trim()
          ? event.prompt
              .replace(/\p{Cc}/gu, " ")
              .trim()
              .slice(0, 240) || "Agent turn"
          : "Agent turn " + (this.state.turns.length + 1),
        id,
      );
    } else {
      if (!active?.hook || active.hook !== id)
        throw Error("Unmatched Stop event");
      this.checkpoint(undefined, !!provider);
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
  recovery() {
    const active = this.state.active;
    if (!active) throw Error("No open turn to recover.");
    if (this.state.base !== git("rev-parse", "HEAD"))
      throw Error(
        "HEAD changed during recording. Return to the original base or cancel the marker.",
      );
    const after = this.snapshot();
    const token = createHash("sha256")
      .update(JSON.stringify([this.revision(), after]))
      .digest("hex");
    return { token, after, diff: this.diff(active.before, after).toString() };
  }
  checkpoint(recovered?: string, skipEmpty = false) {
    const active = this.state.active;
    if (active?.blocked && !recovered)
      throw Error("Ambiguous turn. Run pickit recover or pickit cancel.");
    if (!active) throw Error("No open turn. Use start before editing.");
    if (this.state.base !== git("rev-parse", "HEAD"))
      throw Error("HEAD changed during recording");
    const after = recovered ?? this.snapshot();
    if (!skipEmpty || active.before !== after)
      this.state.turns.push({
        ...active,
        ...(recovered
          ? {
              label: "Recovered interval " + (this.state.turns.length + 1),
              blocked: false,
              hook: undefined,
            }
          : {}),
        after,
        end: now(),
      });
    delete this.state.active;
    this.save();
  }
  changes(t: Turn, i: number) {
    return t.before === t.after
      ? []
      : files(this.diff(t.before, t.after), i + 1);
  }
  outside(i: number) {
    const turn = this.state.turns[i];
    if (!turn) throw Error("Turn not found");
    return [
      i === 0 ? this.state.base : this.state.turns[i - 1].after,
      turn.before,
    ] as const;
  }
  saveSelection(name: string, keys: string[]) {
    this.state.saved ??= [];
    const saved = this.state.saved;
    if (saved.some((s) => s.name === name))
      throw Error("Selection name is taken. Use a different name.");
    const store = selectionStore(
      this.state.turns.length,
      (i) => this.changes(this.state.turns[i], i),
      saved,
    );
    const item = store.capture(name, store.resolve(keys));
    saved.push(item);
    this.save();
    return item;
  }
  loadSelection(name: string) {
    return selectionStore(
      this.state.turns.length,
      (i) => this.changes(this.state.turns[i], i),
      this.state.saved ?? [],
    ).resolve(["@" + name]);
  }
  forget(name: string) {
    const saved = this.state.saved ?? [];
    if (!saved.some((x) => x.name === name)) throw Error("Selection not found");
    this.state.saved = saved.filter((x) => x.name !== name);
    this.save();
  }
  inspect() {
    const active = this.state.active;
    if (!active) throw Error("No open turn. Start recording first.");
    return this.diff(active.before, this.snapshot());
  }
  details(i: number) {
    const t = this.state.turns[i];
    if (!t) throw Error("Turn not found");
    return this.changes(t, i).map((f) => ({
      ...f,
      hunks: f.hunks.map(({ key, text }) => ({ key, text })),
    }));
  }
  summary(i: number) {
    return this.details(i).map((f) => ({
      ...f,
      hunks: f.hunks.map(({ key, text }) => ({
        key,
        added: text.match(/^\+/gm)?.length ?? 0,
        removed: text.match(/^-/gm)?.length ?? 0,
      })),
    }));
  }
  cachedSummary(cache: Map<string, ReturnType<Session["summary"]>>, i: number) {
    const t = this.state.turns[i],
      id = [i, t.before, t.after].join(":");
    const prior = cache.get(id);
    if (prior) return prior;
    const summary = this.summary(i);
    if (cache.size >= 512) cache.delete(cache.keys().next().value!);
    cache.set(id, summary);
    return summary;
  }
  history(
    cache?: Map<string, ReturnType<Session["summary"]>>,
    gaps?: Map<string, string[]>,
  ) {
    const outsidePaths = (i: number) => {
      const [a, b] = this.outside(i);
      if (a === b) return [];
      const key = a + ":" + b;
      const cached = gaps?.get(key);
      if (cached) return cached;
      const names = this.cmd(
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        "--name-only",
        "-z",
        a,
        b,
      )
        .split("\0")
        .filter(Boolean);
      if (gaps && gaps.size >= 512) gaps.delete(gaps.keys().next().value!);
      gaps?.set(key, names);
      return names;
    };
    return {
      ...this.state,
      repo: basename(process.cwd()),
      branches: git(
        "for-each-ref",
        "--format=%(refname:strip=2)",
        "refs/heads/",
      )
        .split("\n")
        .filter(Boolean),
      name: this.name,
      sessions: sessions(this.dir),
      revision: this.revision(),
      head: git("rev-parse", "HEAD"),
      branch: git("branch", "--show-current"),
      turns: this.state.turns.map((t, i) => ({
        ...t,
        id: i + 1,
        outside: outsidePaths(i),
        files: cache ? this.cachedSummary(cache, i) : this.details(i),
      })),
    };
  }
  plan(req: Request, confirm?: string, diagnose = true) {
    return this.prepare(req, confirm, diagnose).output;
  }
  buildHead(base: string, planned: { message: string; tree: string }[]) {
    let head = base;
    for (const { message, tree } of planned)
      head = this.cmd("commit-tree", tree, "-p", head, "-m", message);
    return head;
  }
  prepare(req: Request, confirm?: string, diagnose = true) {
    const { action, branch } = req;
    if (this.state.active) throw Error("Finish recording first.");
    if (
      !["check", "undo", "restore", "extract", "commit", "export"].includes(
        action,
      ) ||
      !Array.isArray(req.selection) ||
      !req.selection.every((k) => typeof k === "string")
    )
      throw Error("Choose an action and changes.");
    let base = this.state.base;
    const live = action === "undo" || action === "restore";
    const check = action === "check";
    const publish = !live && action !== "export" && !check;
    if (req.onto !== undefined) {
      if (
        live ||
        typeof req.onto !== "string" ||
        !req.onto ||
        req.onto.startsWith("-")
      )
        throw Error(
          "Choose a local target branch for check, extract or export.",
        );
      const target = req.onto === "HEAD" ? "HEAD" : "refs/heads/" + req.onto;
      if (target !== "HEAD") git("check-ref-format", target);
      base = git(
        "rev-parse",
        "--verify",
        "--end-of-options",
        target + "^{commit}",
      );
    }
    const count = this.state.turns.length;
    const cache = new Map<number, Changes>();
    const load = (i: number) => {
      if (!cache.has(i)) cache.set(i, this.changes(this.state.turns[i], i));
      return cache.get(i)!;
    };
    const selection = selectionStore(
      count,
      load,
      this.state.saved ?? [],
    ).resolve(req.selection);
    if (live && git("rev-parse", "HEAD") !== base)
      throw Error(
        "HEAD changed. Return to the session base before changing files.",
      );
    if (!publish && !check && (req.test || req.squash || req.messages))
      throw Error("Commit and test options require extraction.");
    if (publish) {
      if (
        typeof branch !== "string" ||
        !branch ||
        branch.startsWith("-") ||
        git("check-ref-format", "--branch", branch) !== branch
      )
        throw Error("Choose a valid new branch name.");
      const conflicts = git(
        "for-each-ref",
        "--format=%(refname:strip=2)",
        "refs/heads/",
      )
        .split("\n")
        .find(
          (existing) =>
            existing &&
            (existing === branch ||
              existing.startsWith(branch + "/") ||
              branch.startsWith(existing + "/")),
        );
      if (conflicts)
        throw Error(
          "Choose a valid new branch name. This name conflicts with " +
            conflicts +
            ".",
        );
    }
    const before = live
      ? this.snapshot()
      : this.cmd("rev-parse", base + "^{tree}");
    this.cmd("read-tree", before);

    const steps =
      action === "restore" ? [] : selectSteps(selection, count, load);
    const sensitive = [
      ...new Set(
        steps
          .flatMap((s) => s.paths)
          .filter((p) =>
            /(^|\/)(\.env(\..*)?|\.npmrc|\.claude\/settings\.local\.json|\.codex\/hooks\.json|credentials(\.json)?|id_(rsa|ed25519)|[^/]+\.(pem|key|p12))$/i.test(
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
    let result: ReturnType<typeof replay>;
    try {
      result = replay(this, req, steps, before, load, count);
    } catch (error) {
      if (diagnose && !live && error instanceof ReplayConflict) {
        const keys = steps.flatMap((s) => s.keys);
        suggest(error, keys, load, (ids) => {
          this.plan(
            { action: "check", selection: ids, onto: req.onto },
            undefined,
            false,
          );
        });
      }
      throw error;
    }
    const { commits: planned, merged } = result;
    const after = this.cmd("write-tree");
    const patch = this.diff(before, after);
    if (!patch.length && !publish && !check) throw Error("No net changes.");
    const token = createHash("sha256")
      .update(
        JSON.stringify([
          Object.entries(req)
            .filter(([, v]) => v !== undefined)
            .sort(([a], [b]) => a.localeCompare(b)),
          this.name,
          this.state,
          base,
          before,
          after,
          planned,
        ]),
      )
      .digest("hex");
    if (check && req.test) {
      const tip = this.cmd(
        "-c",
        "user.name=Pickit",
        "-c",
        "user.email=check@example.invalid",
        "commit-tree",
        after,
        "-p",
        base,
        "-m",
        "Pickit verification",
      );
      this.test(tip, req.test);
    }
    let tip: string | undefined;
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
        const head = this.buildHead(base, planned);
        if (req.test) this.test(head, req.test);
        this.publish([{ head, branch: branch! }], base, req.onto);
        tip = head;
      }
    }
    return {
      planned,
      ids: steps.flatMap((s) => s.keys),
      output: {
        token,
        base,
        merged,
        net: patch.toString(),
        files: files(patch, 0).map((f) => ({
          title: f.title,
          status: f.status,
        })),
        commits: planned.map((c) => c.message),
        diff:
          publish || check
            ? planned.map((c) => c.message + "\n" + c.diff).join("\n")
            : patch.toString(),
        branch,
        applied: !!confirm,
        tip,
        patch: action === "export" ? patch.toString("base64") : undefined,
        stat: this.cmd(
          "diff",
          "--no-ext-diff",
          "--no-textconv",
          "--shortstat",
          before,
          after,
        ).trim(),
      },
    };
  }
}
