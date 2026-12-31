import { Compare, Capture, type Trace } from "./history.js";
import { GitCompare, FlaskConical } from "lucide-react";
import { Planner, draftFor, type Draft } from "./split.js";
import { CodeSearch } from "./search.js";
import { GitFork } from "lucide-react";

import {
  useWorkspace,
  Guide,
  Lesson,
  Receipt,
  SelectionList,
  Welcome,
} from "./workspace.js";
import {
  ArrowLeft,
  ChevronLeft,
  BookOpen,
  CheckCheck,
  PanelLeft,
  Undo2,
  Redo2,
  SquareCheck,
  Pencil,
  ChevronUp,
  CircleCheck,
  MoreHorizontal,
  FolderOpen,
  Play,
  ArrowDown,
} from "lucide-react";
import {
  Explorer,
  Selections,
  Summary,
  type Saved,
  type Preview,
} from "./explorer.js";
import { FindChange, Diff, stats, Modal, Patch } from "./review.js";
import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  GitBranch,
  FolderGit2,
  History,
  Sun,
  Moon,
  ChevronRight,
  ChevronDown,
  FileCode2,
  RotateCcw,
  ArrowRight,
  RefreshCw,
  Keyboard,
  X,
  GitCommitHorizontal,
  Check,
  AlertTriangle,
  Search,
  Download,
  Plus,
  Square,
  Circle,
  Copy,
  Layers,
  Columns2,
  AlignJustify,
  ListChecks,
  ShieldCheck,
  Bookmark,
  ScanEye,
} from "lucide-react";
import "./style.css";
import "./tools.css";
import "./history.css";

type Hunk = { key: string; text: string; added?: number; removed?: number };
type FileChange = { title: string; status: string; hunks: Hunk[] };
export type Turn = {
  outside: string[];
  capture?: "working" | "staged";
  id: number;
  label: string;
  start: string;
  files: FileChange[];
};
type Data = {
  trace?: Trace;
  branch: string;
  base: string;
  saved?: Saved[];
  branches: string[];
  head: string;
  name: string;
  sessions: string[];
  revision: string;
  demo: boolean;
  repo: string;
  active?: Turn & { blocked?: boolean };
  turns: Turn[];
  backups: { action: string; date: string }[];
};

const auth = location.hash.slice(1) || sessionStorage.getItem("key") || "";
sessionStorage.setItem("key", auth);
history.replaceState(null, "", "/");
async function api(payload: object) {
  const res = await fetch("/api", {
    method: "POST",
    headers: { Authorization: "Bearer " + auth },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok)
    throw Object.assign(Error(data.error.replace(/^Error: /, "")), {
      suggestion: data.suggestion,
      column: data.column,
    });
  return data;
}
const keys = (t: Turn) => t.files.flatMap((f) => f.hunks.map((h) => h.key));
const two = (id: number) => String(id).padStart(2, "0");
const noun = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");
function suggestedBranch(branches: string[]) {
  const taken = new Set(branches);
  let suffix = 1;
  while (taken.has("feature/picked" + (suffix === 1 ? "" : "-" + suffix)))
    suffix++;
  return "feature/picked" + (suffix === 1 ? "" : "-" + suffix);
}
function App() {
  const [suggestedDiff, display] = useState<Hunk[]>([]);
  const [mode, browse] = useState<"Timeline" | "Files" | "Code">("Timeline"),
    [onto, target] = useState(""),
    [net, showNet] = useState(false),
    [suggestion, suggest] = useState<string[]>([]),
    [peek, inspect] = useState<string>(),
    [details, load] = useState<{
      revision: string;
      id: number;
      files: FileChange[];
    }>();
  const pendingPath = useRef("");
  const pendingBlock = useRef("");
  const [draft, design] = useState<Draft>();
  const splitDone = useRef(false);
  const [data, set] = useState<Data>(),
    [receipt, setReceipt] = useState<{ tip: string; base: string }>();
  const [modal, show] = useState(""),
    [branch, name] = useState("feature/picked"),
    [preview, review] = useState<Preview>(),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [light, theme] = useState(localStorage.theme !== "dark"),
    [backup, recover] = useState(""),
    [notice, notify] = useState(""),
    [expanded, expand] = useState(true);
  const [query, search] = useState(""),
    [only, filter] = useState(false),
    [collapsed, fold] = useState<string[]>([]),
    [unified, layout] = useState(localStorage.layout === "unified");
  const [label, describe] = useState(""),
    [messages, edit] = useState<Record<number, string>>({}),
    [squash, combine] = useState(false),
    [subject, title] = useState(""),
    [allow, approve] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const all = data?.turns ?? [];
  const {
    current,
    open,
    selected,
    select,
    reviewed,
    mark,
    move,
    canUndo,
    canRedo,
  } = useWorkspace(
    data
      ? "pickit:" + auth.slice(0, 16) + ":" + data.base + ":" + data.name
      : undefined,
    all.flatMap(keys),
    all.length,
  );
  const [demoTips, tips] = useState(sessionStorage.demoTips !== "hidden"),
    [compact, shrink] = useState(matchMedia("(max-width: 760px)").matches),
    [mobileList, list] = useState(false),
    [sidebar, showSide] = useState(true);
  const turn = all[current];
  const outcomes = new Map(
    data?.trace?.steps.map((item) => [item.point, item.outcome]),
  );
  const firstFail = data?.trace?.steps.find((step) => step.outcome === "fail");

  useEffect(() => {
    if (notice || (error && !modal)) {
      list(false);
      document.querySelector("main")?.scrollTo(0, 0);
    }
  }, [notice, error, modal]);
  useEffect(() => {
    if (!modal) return;
    if (error)
      document
        .querySelector("dialog [role=alert]")
        ?.scrollIntoView({ block: "nearest" });
    else if (preview)
      document
        .querySelector("dialog .resultSummary")
        ?.scrollIntoView({ block: "nearest" });
    else document.querySelector("dialog")?.scrollTo(0, 0);
  }, [modal, error, preview]);
  const split = !(unified || compact);
  const chosen = new Set(selected);
  const filesSelected = new Set(
    all.flatMap((t) =>
      t.files
        .filter((f) => f.hunks.some((h) => chosen.has(h.key)))
        .map((f) => f.title),
    ),
  ).size;
  useEffect(() => {
    const media = matchMedia("(max-width: 760px)");
    const resize = () => shrink(media.matches);
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);
  function nextPending() {
    const next = [...all.slice(current + 1), ...all.slice(0, current + 1)].find(
      (t) => !reviewed.includes(t.id),
    );
    if (next) {
      filter(false);
      search("");
      go(next.id);
    }
  }
  function example(ids: number[]) {
    select(all.filter((t) => ids.includes(t.id)).flatMap(keys));
    search("");
    filter(false);
    browse("Timeline");
    go(ids[0]);
    notify(
      ids.length === 1
        ? "Choose Check to see which earlier edit this turn needs."
        : "Choose Extract branch to preview two commits. The keyboard shortcut stays out.",
    );
  }
  const revision = data?.revision,
    turnId = turn?.id;
  useEffect(() => {
    if (!revision || !turnId) return;
    let cancelled = false;
    api({ action: "details", revision, label: turnId })
      .then((files) => {
        if (!cancelled) load({ revision, id: turnId, files });
      })
      .catch((e) => {
        if (!cancelled) warn(String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [revision, turnId]);
  const activeFiles =
    details && details.revision === revision && details.id === turnId
      ? details.files
      : undefined;
  useEffect(() => {
    if (activeFiles && pendingPath.current) {
      document
        .getElementById("file-" + pendingPath.current)
        ?.scrollIntoView({ block: "nearest" });
      pendingPath.current = "";
    }
  }, [activeFiles]);
  const focusBlock = React.useCallback(() => {
    const item = document.getElementById("block-" + pendingBlock.current);
    if (!item) return;
    pendingBlock.current = "";
    item.focus({ preventScroll: true });
    item.scrollIntoView({ block: "start" });
  }, []);
  useEffect(() => {
    if (activeFiles && pendingBlock.current) focusBlock();
  }, [activeFiles, focusBlock]);
  function jumpTo(id: number, key: string) {
    dialog("");
    go(id);
    pendingBlock.current = key;
    if (turn?.id === id && activeFiles) requestAnimationFrame(focusBlock);
  }
  function visit(id: number, path: string) {
    go(id);
    if (turn?.id === id && activeFiles)
      requestAnimationFrame(() =>
        document
          .getElementById("file-" + path)
          ?.scrollIntoView({ block: "nearest" }),
      );
    else pendingPath.current = path;
  }
  const turns = all.filter((t) => keys(t).some((k) => chosen.has(k)));
  const visible = (only ? turns : all).filter((t) =>
    [t.label, "#" + t.id, ...t.files.map((f) => f.title)].some((value) =>
      value.toLowerCase().includes(query.trim().toLowerCase()),
    ),
  );
  const changedBase = data && data.base !== data.head;
  const blocked = !!data?.active || !selected.length || busy;
  function go(id: number) {
    open(id - 1);
    list(false);
    requestAnimationFrame(() =>
      document
        .getElementById("turn-" + id)
        ?.scrollIntoView({ block: "nearest" }),
    );
    expand(true);
    fold([]);
  }
  function toggle(group: string[]) {
    select((prev) => {
      const picked = new Set(prev);
      if (group.every((k) => picked.has(k))) {
        for (const key of group) picked.delete(key);
      } else {
        for (const key of group) picked.add(key);
      }
      return [...picked];
    });
  }
  function box(group: string[], label: string) {
    const count = group.filter((k) => chosen.has(k)).length;
    return (
      <input
        aria-label={label}
        type="checkbox"
        disabled={!group.length}
        ref={(el) => {
          if (el) el.indeterminate = count > 0 && count < group.length;
        }}
        checked={!!count && count === group.length}
        onChange={() => toggle(group)}
      />
    );
  }
  function planSplit(example = false) {
    if (!all.length || busy || data?.active) return;
    if (!draft || example) design(draftFor(all, selected, example));
    dialog("Split branches");
  }
  function dialog(value: string) {
    if (splitDone.current) {
      design(undefined);
      splitDone.current = false;
    }
    show(value);
    setReceipt(undefined);
    suggest([]);
    inspect(undefined);
    showNet(value === "Check");
    target("");
    review(undefined);
    warn("");
    notify("");
    describe(value === "Label" ? (turn?.label ?? "") : "");
    approve(false);
    combine(false);
    edit({});
    title("");
  }
  function clear() {
    select([]);
    filter(false);
  }
  async function refresh(force = false, latest = false) {
    try {
      const next = await api({
        action: "history",
        revision: force ? undefined : data?.revision,
      });
      if (next.unchanged) return;
      if (data && next.name !== data.name) {
        design(undefined);
        browse("Timeline");
        filter(false);
        search("");
        list(false);
        fold([]);
      }
      if (
        latest ||
        (data?.active && !next.active && next.turns.length > all.length)
      )
        go(Math.max(1, next.turns.length));
      if (!data || data.name !== next.name)
        name(suggestedBranch(next.branches));
      set(next);
      if (force) warn("");
    } catch (e) {
      warn(String(e));
    }
  }
  useEffect(() => {
    if (!data && !error) void refresh();
    const timer = setInterval(() => {
      if (!document.hidden && !busy && !modal) void refresh();
    }, 4000);
    function key(e: KeyboardEvent) {
      if (
        !modal &&
        !busy &&
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "z" &&
        !(e.target instanceof HTMLInputElement && e.target.type !== "checkbox")
      ) {
        e.preventDefault();
        move(!e.shiftKey);
        return;
      }
      if (
        busy ||
        modal ||
        (e.target instanceof HTMLInputElement &&
          e.target.type !== "checkbox") ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      if (e.key === "c" && turn) dialog("Compare snapshots");
      if (e.key === "b") planSplit();
      if (e.key === "/" || e.key === "g") {
        if (e.key === "g") {
          browse("Code");
          search("");
        }
        e.preventDefault();
        showSide(true);
        list(true);
        requestAnimationFrame(() => searchInput.current?.focus());
      }
      if (e.key === "?") dialog("Shortcuts");
      if (mode !== "Code" && (e.key === "j" || e.key === "k")) {
        const index = visible.findIndex((t) => t.id === turn?.id);
        const next = visible[index + (e.key === "j" ? 1 : -1)];
        if (next) {
          go(next.id);
          document
            .getElementById("turn-" + next.id)
            ?.scrollIntoView({ block: "nearest" });
        }
      }
      if (e.key === "f" && turn?.files.length) dialog("Find in turn");
      if (e.key === "r" && turn) mark(turn.id);
      if (e.key === "n") nextPending();
      if (e.key === "Escape") list(false);
      if (e.key === "s" && turn) toggle(keys(turn));
      if (e.key === "e" && !blocked) dialog("Extract");
      if (e.key === "d") switchLayout(!unified);
    }
    document.addEventListener("keydown", key);
    return () => {
      clearInterval(timer);
      document.removeEventListener("keydown", key);
    };
  });
  function switchLayout(value: boolean) {
    layout(value);
    localStorage.layout = value ? "unified" : "split";
  }
  async function submit(action = modal.toLowerCase(), value = label) {
    if (busy) return;
    wait(true);
    suggest([]);
    warn("");
    try {
      const p = await api({
        action,
        onto: ["extract", "check", "export"].includes(action)
          ? onto || undefined
          : undefined,
        revision: data?.revision,
        label: value,
        selection:
          action === "restore"
            ? [backup]
            : action === "label"
              ? [String(turnId)]
              : selected,
        branch: action === "extract" ? branch : undefined,
        messages: action === "extract" && !squash ? messages : undefined,
        squash: squash && action === "extract" ? subject : undefined,
        allowSensitive: allow,
        token: action === "check" ? undefined : preview?.token,
      });
      if (action === "label") {
        dialog("");
        await refresh(true);
        notify("Turn renamed. Existing commits are unchanged.");
      } else if (action === "outside") {
        inspect(p.diff);
      } else if (action === "load") {
        select(p.ids);
        filter(true);
        search("");
        go(Number(p.ids[0].split(".")[0]));
        dialog("");
        notify("Loaded @" + value);
      } else if (
        action === "save" ||
        action === "forget" ||
        action === "cancel"
      ) {
        dialog("");
        await refresh(true);
        notify(
          action === "save"
            ? "Saved @" + value
            : action === "forget"
              ? "Removed @" + value
              : "Marker cleared. Files unchanged.",
        );
      } else if (action === "peek") {
        inspect(p.diff);
      } else if (action === "check") {
        review(p);
      } else if (action === "export") {
        const url = URL.createObjectURL(
          new Blob([Uint8Array.from(atob(p.patch), (c) => c.charCodeAt(0))], {
            type: "application/octet-stream",
          }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = "pickit-" + data?.name + ".patch";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        dialog("");
        notify(
          "Downloaded the combined patch. Apply it against " +
            p.base.slice(0, 7) +
            ".",
        );
      } else if (["start", "checkpoint", "new", "use"].includes(action)) {
        dialog("");
        await refresh(true, action === "checkpoint");
        if (action === "checkpoint") {
          search("");
          filter(false);
          notify("Turn saved. Review the changes below.");
        }
      } else if (!preview) review(p);
      else {
        dialog("");
        notify(
          action === "extract"
            ? "Created " +
                branch +
                " · " +
                noun(p.commits.length, "commit") +
                ". Your checkout is unchanged."
            : "Working tree updated. Find your backup in Recovery.",
        );
        if (action === "extract") {
          setReceipt({ tip: p.tip, base: p.base });
          name(suggestedBranch([...(data?.branches ?? []), branch]));
        }
        select([], true);
        filter(false);
        await refresh(true);
      }
    } catch (e) {
      if (
        e instanceof Error &&
        "suggestion" in e &&
        Array.isArray(e.suggestion)
      ) {
        suggest(e.suggestion);
        display([]);
        if (e.suggestion.length) {
          try {
            display(
              await api({
                action: "suggestion",
                selection: e.suggestion,
                revision: data?.revision,
              }),
            );
          } catch {
            suggest([]);
          }
        }
      }
      warn(e instanceof Error ? e.message : String(e));
      review(undefined);
    } finally {
      wait(false);
    }
  }
  async function copyIds() {
    dialog("");
    const ids = turns
      .flatMap((t) =>
        keys(t).every((k) => chosen.has(k))
          ? [String(t.id)]
          : keys(t).filter((k) => chosen.has(k)),
      )
      .join(",");
    try {
      await navigator.clipboard.writeText(ids);
      notify("Copied selection · " + ids);
    } catch {
      notify("Selection · " + ids);
    }
  }
  const recording = data?.active;
  const conflict = error.includes("Potential secrets");
  return (
    <div
      className={
        "app " +
        (light ? "light" : "dark") +
        (mobileList ? " showList" : "") +
        (sidebar ? "" : " focusMode")
      }
    >
      <header>
        <strong className="brand">
          <svg width="30" height="30" viewBox="0 0 40 40" aria-hidden="true">
            <rect width="40" height="40" rx="11" fill="#70e7bc" />
            <g
              stroke="#102922"
              strokeWidth="3.5"
              strokeLinecap="round"
              fill="none"
            >
              <path d="M12 30V11m0 15c0-7 11-3 11-11" />
              <path d="m19 10 4 4 8-8" />
            </g>
            <circle cx="12" cy="10" r="4" fill="#102922" />
            <circle cx="12" cy="30" r="4" fill="#102922" />
          </svg>
          Pickit
        </strong>
        <div className="repo">
          <FolderGit2 />
          {data?.repo}
          <ChevronRight />
          <span
            className="branchTag"
            title={"Current branch · HEAD " + data?.head}
          >
            <GitBranch />
            {data?.branch || "Detached HEAD"}
          </span>
        </div>
        <button
          type="button"
          title="Manage sessions"
          className="sessions"
          onClick={() => dialog("Sessions")}
        >
          <Layers />
          <span className="sessionLabel">Session </span>
          {data?.name || "Sessions"}
          <ChevronDown />
        </button>
        <div className="spacer" />
        {!!all.length && (
          <button
            type="button"
            className="desktop compareLaunch"
            title="Compare snapshots"
            onClick={() => dialog("Compare snapshots")}
          >
            <GitCompare />
            <span>Compare</span>
          </button>
        )}
        <button
          type="button"
          className="desktop outline splitLaunch"
          title="Split branches"
          disabled={busy || !!recording || !all.length}
          onClick={() => planSplit()}
        >
          <GitFork />
          <span>Split branches</span>
        </button>
        <button
          type="button"
          title="Saved selections"
          onClick={() => dialog("Selections")}
        >
          <Bookmark />
          <span>
            Saved{data?.saved?.length ? " · " + data.saved.length : ""}
          </span>
        </button>
        <button
          type="button"
          title="Recovery"
          onClick={() => dialog("Recovery")}
        >
          <History />
          <span>Recovery</span>
        </button>
        <button
          type="button"
          title="Refresh session"
          onClick={() => refresh(true)}
        >
          <RefreshCw />
        </button>
        <button
          type="button"
          title="Guide and keyboard shortcuts"
          onClick={() => dialog("Shortcuts")}
        >
          <BookOpen />
          <span>Help</span>
        </button>
        <button
          type="button"
          title="Toggle theme"
          onClick={() => {
            localStorage.theme = light ? "dark" : "light";
            theme(!light);
          }}
        >
          {light ? <Moon /> : <Sun />}
        </button>
        {recording ? (
          <button
            type="button"
            className="record"
            disabled={busy}
            onClick={() => {
              if (recording.blocked) dialog("Recording");
              void submit(recording.blocked ? "peek" : "checkpoint");
            }}
          >
            <Square />
            {recording.blocked ? "Review overlap" : "Finish turn"}
          </button>
        ) : (
          <button
            type="button"
            className="record"
            disabled={busy || !data}
            onClick={() => dialog(changedBase ? "Sessions" : "Start")}
          >
            <Plus />
            {changedBase ? "New session" : "New turn"}
          </button>
        )}
      </header>
      <section>
        <aside aria-label="Recorded work">
          <div className="heading">
            <div className="navMode">
              {(["Timeline", "Files", "Code"] as const).map((tab) => (
                <button
                  type="button"
                  key={tab}
                  aria-pressed={tab === mode}
                  onClick={() => {
                    browse(tab);
                    search("");
                    if (tab === "Code")
                      requestAnimationFrame(() => searchInput.current?.focus());
                  }}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="spacer" />
            <button
              className="desktop"
              type="button"
              title="Hide sidebar"
              onClick={() => showSide(false)}
            >
              <PanelLeft />
            </button>
            <button
              className="mobile"
              type="button"
              onClick={() => list(false)}
            >
              Diff
              <ChevronRight />
            </button>
          </div>
          <div className="search">
            <Search />
            <input
              ref={searchInput}
              type="search"
              aria-label={
                mode === "Code"
                  ? "Search changed code"
                  : "Search turns and files"
              }
              placeholder={
                mode === "Code"
                  ? "Search changed code"
                  : mode === "Files"
                    ? "Search filenames"
                    : "Search turns and files"
              }
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <kbd>/</kbd>
          </div>
          {mode === "Code" ? (
            <CodeSearch
              revision={revision ?? ""}
              turns={all}
              request={api}
              query={query}
              box={box}
              current={turn?.id}
              jump={(m) => jumpTo(m.turn, m.key)}
            />
          ) : (
            <>
              <div className="filters">
                {mode === "Timeline" &&
                  box(visible.flatMap(keys), "Select visible turns")}
                <small>
                  {visible.length === all.length
                    ? noun(all.length, "turn")
                    : noun(visible.length, "match").replace(
                        "matchs",
                        "matches",
                      )}
                </small>
                <div className="spacer" />
                <button
                  type="button"
                  aria-pressed={only}
                  onClick={() => filter(!only)}
                >
                  <ListChecks />
                  Selected
                </button>
              </div>
              <div className="turnList">
                {mode === "Files" ? (
                  <Explorer
                    turns={all}
                    query={query}
                    only={only}
                    chosen={chosen}
                    box={box}
                    visit={visit}
                  />
                ) : (
                  <>
                    {!visible.length && (
                      <p>
                        {all.length
                          ? "No matching turns. Clear the search or selection filter."
                          : "Your recorded turns will appear here."}
                      </p>
                    )}
                    {visible.map((t) => (
                      <article
                        id={"turn-" + t.id}
                        key={t.id}
                        className={t === turn ? "active" : ""}
                      >
                        <div className="card">
                          {box(keys(t), "Select turn " + t.id)}
                          <button
                            type="button"
                            aria-expanded={t === turn && expanded}
                            onClick={() => {
                              if (t === turn && !compact) expand(!expanded);
                              else go(t.id);
                            }}
                          >
                            <div>
                              <small>
                                <span className="turnNumber">
                                  Turn {two(t.id)}
                                </span>
                                {reviewed.includes(t.id) && (
                                  <span className="done" title="Reviewed">
                                    <CircleCheck /> Reviewed
                                  </span>
                                )}
                                <span className="spacer" />
                                {new Date(t.start).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </small>
                              <div className="label">{t.label}</div>
                              <small>
                                {noun(t.files.length, "file")}　
                                {stats(t.files.flatMap((f) => f.hunks))}
                                {outcomes.has(String(t.id)) && (
                                  <span
                                    className={
                                      "verdict " + outcomes.get(String(t.id))
                                    }
                                  >
                                    <FlaskConical />
                                    {outcomes.get(String(t.id))}
                                  </span>
                                )}
                              </small>
                            </div>
                            {t === turn && expanded ? (
                              <ChevronDown />
                            ) : (
                              <ChevronRight />
                            )}
                          </button>
                        </div>
                        {t === turn &&
                          expanded &&
                          t.files.map((f) => (
                            <div key={f.title} className="tree">
                              {box(
                                f.hunks.map((h) => h.key),
                                "Select " + f.title,
                              )}
                              <button
                                type="button"
                                onClick={() => visit(t.id, f.title)}
                              >
                                <FileCode2 />
                                {f.title}
                              </button>
                              <span className={f.status}>{f.status[0]}</span>
                            </div>
                          ))}
                      </article>
                    ))}
                  </>
                )}
              </div>
            </>
          )}
          {!!all.length && (
            <div className="progress">
              <div>
                <CheckCheck />
                {reviewed.length} of {all.length} reviewed
                <div className="spacer" />
                <button
                  type="button"
                  disabled={reviewed.length === all.length}
                  onClick={nextPending}
                >
                  Next unreviewed
                  <ArrowRight />
                </button>
              </div>
              <progress
                aria-label="Review progress"
                max={all.length}
                value={reviewed.length}
              />
            </div>
          )}
        </aside>
        <main key={data?.name + String(current)}>
          <div className="mobile mobileNav">
            <button type="button" onClick={() => list(true)}>
              <PanelLeft />
              Browse turns ({all.length})
            </button>
            <div className="spacer" />
            {!!all.length && (
              <button type="button" onClick={() => dialog("Compare snapshots")}>
                Compare
              </button>
            )}
            <button type="button" onClick={() => dialog("Shortcuts")}>
              Help
            </button>
          </div>
          {!sidebar && (
            <button
              className="desktop reveal"
              type="button"
              onClick={() => showSide(true)}
            >
              <PanelLeft />
              Show sidebar
            </button>
          )}
          {data?.demo &&
            data.name === "default" &&
            all.length >= 4 &&
            demoTips && (
              <Lesson
                split={() => planSplit(true)}
                choose={example}
                dismiss={() => {
                  tips(false);
                  sessionStorage.demoTips = "hidden";
                }}
              />
            )}
          {data?.trace && (
            <button
              type="button"
              className="traceRibbon"
              onClick={() => dialog("Compare snapshots")}
            >
              <FlaskConical />
              <span>
                {firstFail
                  ? "First test failure · " +
                    (firstFail.point === "base"
                      ? "Base"
                      : firstFail.point.startsWith("before:")
                        ? "Before turn " + firstFail.point.slice(7)
                        : "Turn " + firstFail.point)
                  : "Test history"}
                {data.trace.through < all.length
                  ? " · Newer turns untested"
                  : ""}
              </span>
              <span className="spacer" />
              <span className="miniTrace">
                {data.trace.steps.slice(0, 24).map((step) => (
                  <i key={step.point} className={step.outcome} />
                ))}
              </span>
              Inspect trace
              <ChevronRight />
            </button>
          )}
          {recording && (
            <button
              type="button"
              className="live"
              onClick={() => {
                dialog("Recording");
                void submit("peek");
              }}
            >
              <Circle />
              Recording · {recording.label}
              <span className="spacer" />
              <ScanEye />
              Inspect
            </button>
          )}
          {changedBase && (
            <p className="guide">
              HEAD changed. Extract from the original base or start a new
              session to record here.
            </p>
          )}
          {notice && (
            <p role="status" className="success">
              <Check />
              {notice}
              <button
                type="button"
                title="Dismiss"
                onClick={() => {
                  notify("");
                  setReceipt(undefined);
                }}
              >
                <X />
              </button>
            </p>
          )}
          {receipt && <Receipt {...receipt} />}
          {error && !modal && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {turn ? (
            <>
              <div className="eyebrow">
                <span className="tag">Turn {two(turn.id)}</span>
                <time dateTime={turn.start}>
                  {new Date(turn.start).toLocaleString(undefined, {
                    month: "short",
                    day: "numeric",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                </time>
                <div className="spacer" />
                <button
                  type="button"
                  className="reviewButton"
                  aria-pressed={reviewed.includes(turn.id)}
                  onClick={() => mark(turn.id)}
                >
                  <CircleCheck />
                  {reviewed.includes(turn.id) ? "Reviewed" : "Mark reviewed"}
                </button>
                <button
                  type="button"
                  className="outline"
                  title="Previous turn"
                  disabled={current === 0}
                  onClick={() => go(turn.id - 1)}
                >
                  <ChevronLeft />
                </button>
                <button
                  type="button"
                  className="outline"
                  title="Next turn"
                  disabled={current === all.length - 1}
                  onClick={() => go(turn.id + 1)}
                >
                  <ChevronRight />
                </button>
              </div>
              <h1>
                {turn.label}
                <button
                  type="button"
                  title="Rename turn"
                  onClick={() => dialog("Label")}
                >
                  <Pencil />
                </button>
              </h1>
              {turn.capture && (
                <p className="guide">
                  Captured from{" "}
                  {turn.capture === "working"
                    ? "working files"
                    : "the staging area"}{" "}
                  as one snapshot. The original prompts and authors are unknown.
                </p>
              )}
              {!!turn.outside.length && (
                <details className="outside">
                  <summary>
                    {noun(turn.outside.length, "file")} changed before recording
                    · excluded from this turn
                  </summary>
                  <p>
                    These paths changed{" "}
                    {turn.id === 1 ? "before the first turn" : "between turns"}.
                    Only edits inside this turn are selectable.
                  </p>
                  <pre>{turn.outside.join("\n")}</pre>
                  <button
                    type="button"
                    className="outline"
                    onClick={() => {
                      dialog("Excluded edits");
                      void submit("outside", String(turn.id));
                    }}
                  >
                    Inspect excluded edits
                  </button>
                </details>
              )}
              <div className="meta">
                <span>{noun(turn.files.length, "file")} changed</span>
                {stats(turn.files.flatMap((f) => f.hunks))}
                <div className="spacer" />
                {!!turn.files.length && (
                  <button
                    type="button"
                    disabled={!activeFiles}
                    title="Find in turn"
                    aria-label="Find in turn"
                    onClick={() => dialog("Find in turn")}
                  >
                    <Search />
                    <span className="desktop">Find</span>
                  </button>
                )}
                {!!turn.files.length && (
                  <button
                    type="button"
                    title="Collapse or expand all files"
                    onClick={() =>
                      fold(
                        collapsed.length === turn.files.length
                          ? []
                          : turn.files.map((f) => f.title),
                      )
                    }
                  >
                    {collapsed.length === turn.files.length
                      ? "Expand all"
                      : "Collapse all"}
                  </button>
                )}
                <div className="modes desktop">
                  <button
                    type="button"
                    aria-pressed={!unified}
                    onClick={() => switchLayout(false)}
                  >
                    <Columns2 />
                    Split
                  </button>
                  <button
                    type="button"
                    aria-pressed={unified}
                    onClick={() => switchLayout(true)}
                  >
                    <AlignJustify />
                    Unified
                  </button>
                </div>
              </div>
              {!activeFiles && <p>Loading changes…</p>}
              {activeFiles?.map((f) => {
                const hidden = collapsed.includes(f.title);
                const sideBySide = split && f.status === "Modified";
                const previous = all
                  .slice(0, current)
                  .reverse()
                  .find((t) => t.files.some((file) => file.title === f.title));
                return (
                  <div
                    key={f.title}
                    className={
                      "file" +
                      (f.hunks.every((h) => chosen.has(h.key))
                        ? " included"
                        : "")
                    }
                    id={"file-" + f.title}
                  >
                    <div className="bar">
                      {box(
                        f.hunks.map((h) => h.key),
                        "Include " + f.title,
                      )}
                      <button
                        type="button"
                        aria-expanded={!hidden}
                        onClick={() =>
                          fold(
                            hidden
                              ? collapsed.filter((p) => p !== f.title)
                              : [...collapsed, f.title],
                          )
                        }
                      >
                        {hidden ? <ChevronRight /> : <ChevronDown />}
                        <FileCode2 />
                        {f.title}
                      </button>
                      <small className={f.status}>{f.status}</small>
                      <div className="spacer" />
                      {previous && (
                        <button
                          type="button"
                          title={"Earlier edit · " + previous.label}
                          onClick={() => {
                            search("");
                            filter(false);
                            go(previous.id);
                          }}
                        >
                          Earlier · #{previous.id}
                        </button>
                      )}
                      {stats(f.hunks)}
                    </div>
                    {!hidden &&
                      f.hunks.map((h, i) => (
                        <div
                          key={h.key}
                          tabIndex={-1}
                          id={"block-" + h.key}
                          className="change"
                        >
                          {f.hunks.length > 1 && (
                            <div className="hunk">
                              {box([h.key], "Select hunk " + h.key)}Block{" "}
                              {i + 1} of {f.hunks.length}{" "}
                              <code>{h.text.split("\n")[0]}</code>
                            </div>
                          )}
                          {sideBySide && h.text.startsWith("@@") && (
                            <div className="beforeAfter">
                              <span>Before</span>
                              <span>After</span>
                            </div>
                          )}
                          <Diff text={h.text} unified={!sideBySide} />
                        </div>
                      ))}
                  </div>
                );
              })}
              {!turn.files.length && <p>No file changes recorded.</p>}
            </>
          ) : data ? (
            <Welcome
              recording={!!recording}
              start={() => dialog("Start")}
              capture={() => dialog("Capture existing changes")}
            />
          ) : !error ? (
            <p>Opening your session…</p>
          ) : null}
        </main>
      </section>
      <footer>
        {selected.length > 0 ? (
          <button
            type="button"
            className="selection"
            title="Edit selection"
            onClick={() => dialog("Your selection")}
          >
            <span className="counter">{selected.length}</span>
            <span>
              selected
              <small>
                {noun(turns.length, "turn")} · {noun(filesSelected, "file")}
              </small>
            </span>
            <ChevronUp />
          </button>
        ) : (
          <div className="nothing">
            <SquareCheck />
            <span>
              Nothing selected
              <small>Check a turn, file or block to begin.</small>
            </span>
          </div>
        )}
        <div className="edits">
          {!!selected.length && (
            <button type="button" title="Clear selection" onClick={clear}>
              <X />
            </button>
          )}
          <button
            type="button"
            disabled={!canUndo}
            title="Undo selection change"
            onClick={() => move(true)}
          >
            <Undo2 />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            title="Redo selection change"
            onClick={() => move(false)}
          >
            <Redo2 />
          </button>
        </div>
        <div className="spacer" />
        <button
          type="button"
          className="desktop undoAction"
          disabled={blocked || changedBase}
          onClick={() => dialog("Undo")}
          title="Undo selected edits in your working files"
        >
          <RotateCcw />
          Undo
        </button>
        <button
          type="button"
          className="desktop"
          title="Download patch"
          disabled={blocked}
          onClick={() => dialog("Export")}
        >
          <Download />
          Patch
        </button>
        <button
          type="button"
          className="mobile"
          title="More actions"
          onClick={() => dialog("Actions")}
        >
          <MoreHorizontal />
        </button>
        <button
          type="button"
          className="outline checkAction"
          title="Check selection"
          disabled={blocked}
          onClick={() => {
            dialog("Check");
            void submit("check");
          }}
        >
          <ScanEye />
          <span>Check</span>
        </button>
        <button
          type="button"
          className="primary"
          disabled={blocked}
          onClick={() => dialog("Extract")}
        >
          <GitBranch />
          Extract branch
          <ArrowRight />
        </button>
      </footer>
      {modal && (
        <Modal
          title={
            modal === "Extract"
              ? "Extract branch"
              : modal === "Start"
                ? "Record a turn"
                : ((
                    {
                      Check: "Check selection",
                      Undo: "Undo in working files",
                      Restore: "Restore backup " + backup,
                      Shortcuts: "How to use Pickit",
                      Label: "Rename turn",
                      Selections: "Saved selections",
                      Export: "Download patch",
                    } as Record<string, string>
                  )[modal] ?? modal)
          }
          close={() => dialog("")}
          busy={busy}
        >
          {modal === "Compare snapshots" && data ? (
            <Compare
              revision={data.revision}
              turns={all}
              trace={data.trace}
              current={turn?.id ?? 1}
              compact={compact}
              request={api}
              view={(id) => {
                dialog("");
                browse("Timeline");
                filter(false);
                search("");
                go(id);
              }}
            />
          ) : modal === "Capture existing changes" && data ? (
            <Capture
              revision={data.revision}
              request={api}
              compact={compact}
              busy={busy}
              apply={async (source, token) => {
                wait(true);
                try {
                  await api({ action: "capture", revision, source, token });
                  dialog("");
                  await refresh(true, true);
                  browse("Timeline");
                  filter(false);
                  search("");
                  notify(
                    "Captured as one turn. Select files or blocks to keep.",
                  );
                } finally {
                  wait(false);
                }
              }}
            />
          ) : modal === "Split branches" && draft && data ? (
            <Planner
              draft={draft}
              details={(id) => api({ action: "details", revision, label: id })}
              update={design}
              turns={all}
              base={data.base}
              branches={data.branches}
              selected={selected}
              saved={data.saved ?? []}
              busy={busy}
              close={() => {
                design(undefined);
                dialog("");
              }}
              run={async (args) => {
                wait(true);
                try {
                  const result = await api({
                    action: "split",
                    revision,
                    ...args,
                  });
                  if (result.applied) {
                    splitDone.current = true;
                    await refresh(true);
                  }
                  return result;
                } finally {
                  wait(false);
                }
              }}
            />
          ) : modal === "Find in turn" && !activeFiles ? (
            <p role="status">Loading changes…</p>
          ) : modal === "Find in turn" ? (
            <FindChange
              files={activeFiles ?? []}
              box={box}
              jump={(key) => jumpTo(Number(key.split(".")[0]), key)}
            />
          ) : modal === "Your selection" ? (
            <SelectionList
              turns={turns}
              chosen={chosen}
              remove={toggle}
              visit={(id, path) => {
                dialog("");
                visit(id, path);
              }}
              save={() => dialog("Selections")}
              copy={copyIds}
            />
          ) : modal === "Actions" ? (
            <>
              <button
                type="button"
                disabled={busy || !!recording || !all.length}
                onClick={() => planSplit()}
              >
                <GitFork />
                Split branches
              </button>
              <button
                type="button"
                disabled={blocked}
                onClick={() => dialog("Export")}
              >
                <Download />
                Download patch
              </button>
              <button
                type="button"
                disabled={blocked || changedBase}
                onClick={() => dialog("Undo")}
              >
                <RotateCcw />
                Undo in working files
              </button>
              <button type="button" onClick={() => dialog("Recovery")}>
                <History />
                Recovery
              </button>
              <button
                type="button"
                disabled={!canUndo}
                onClick={() => {
                  move(true);
                  dialog("");
                }}
              >
                <Undo2 />
                Undo selection change
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onClick={() => {
                  move(false);
                  dialog("");
                }}
              >
                <Redo2 />
                Redo selection change
              </button>
              <button
                type="button"
                disabled={!selected.length}
                onClick={() => {
                  clear();
                  dialog("");
                }}
              >
                Clear selection
              </button>
              <button type="button" onClick={() => dialog("Shortcuts")}>
                Guide and keyboard shortcuts
              </button>
            </>
          ) : modal === "Excluded edits" ? (
            <>
              <p>
                These changes happened outside turn {turnId}. They are excluded
                from its patch.
              </p>
              {peek && <Patch text={peek} />}
            </>
          ) : modal === "Label" ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit("label");
              }}
            >
              <label>
                Turn label
                <input
                  type="text"
                  value={label}
                  maxLength={240}
                  onChange={(e) => describe(e.target.value)}
                />
              </label>
              <p>
                Only the local timeline label changes. Saved selections and Git
                commits stay the same.
              </p>
              <button
                type="submit"
                className="primary"
                disabled={busy || !label.trim()}
              >
                Save label
              </button>
            </form>
          ) : modal === "Selections" ? (
            <Selections
              saved={data?.saved ?? []}
              count={selected.length}
              submit={submit}
              busy={busy}
            />
          ) : modal === "Recording" ? (
            <>
              <p>{recording?.label} · Changes so far</p>
              {recording?.blocked && (
                <p role="alert">
                  Overlapping prompts. Stop all writers and run{" "}
                  <code>pickit recover</code> in the terminal to review and save
                  the combined edits. Cancel recording to keep only the working
                  files.
                </p>
              )}
              {peek ? (
                <Patch text={peek} />
              ) : (
                <p>{busy ? "Reading changes…" : "No changes yet."}</p>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => submit("peek")}
              >
                <RefreshCw />
                Refresh changes
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm("Discard this marker? Files stay unchanged.")
                  )
                    void submit("cancel");
                }}
              >
                Cancel recording
              </button>
            </>
          ) : modal === "Shortcuts" ? (
            <Guide />
          ) : modal === "Recovery" ? (
            <>
              {!data?.backups.length && (
                <p>
                  No backups yet. Undo and restore save a backup automatically.
                </p>
              )}
              {data?.backups
                .map((b, i) => (
                  <button
                    type="button"
                    key={b.date}
                    onClick={() => {
                      recover(String(i + 1));
                      dialog("Restore");
                    }}
                  >
                    <History />#{i + 1} · {b.action} ·{" "}
                    {new Date(b.date).toLocaleString()}
                    <ArrowRight />
                  </button>
                ))
                .reverse()}
            </>
          ) : modal === "Sessions" || modal === "Start" ? (
            <>
              {modal === "Sessions" ? (
                <>
                  {data?.sessions.map((n) => (
                    <button
                      type="button"
                      key={n}
                      disabled={busy || !!recording || n === data.name}
                      onClick={() => submit("use", n)}
                    >
                      <Layers />
                      {n}
                      {n === data.name && <Check />}
                    </button>
                  ))}
                  <p>
                    {recording
                      ? "Finish the open turn before switching."
                      : "A new session starts from HEAD. Earlier recordings and backups stay available."}
                  </p>
                </>
              ) : (
                <p>
                  Capture all changes until you finish this turn, including
                  untracked files outside Git ignore rules. Keep secrets out of
                  the label.
                </p>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit(modal === "Start" ? "start" : "new");
                }}
              >
                <input
                  type="text"
                  aria-label={modal === "Start" ? "Turn label" : "Session name"}
                  placeholder={
                    modal === "Start"
                      ? "What will change?"
                      : "e.g. search-fixes"
                  }
                  value={label}
                  onChange={(e) => describe(e.target.value)}
                />
                <button
                  type="submit"
                  className="primary"
                  disabled={!label.trim() || busy || !!recording}
                >
                  {modal === "Start" ? "Start recording" : "Create session"}
                </button>
              </form>
            </>
          ) : (
            <>
              {["Extract", "Check", "Export"].includes(modal) && (
                <label className="target">
                  Start from
                  <select
                    aria-label="Start from"
                    value={onto}
                    disabled={busy}
                    onChange={(e) => {
                      target(e.target.value);
                      review(undefined);
                      suggest([]);
                      warn("");
                    }}
                  >
                    <option value="">
                      Session base · {data?.base.slice(0, 8)}
                    </option>
                    {data?.branches.map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {modal === "Check" ? (
                <p>
                  {preview
                    ? "Git can combine these edits. No branch was created and no tests ran."
                    : "Check whether Git can combine the selected edits without changing your files."}
                </p>
              ) : modal === "Extract" ? (
                <>
                  <p>
                    Your current files stay untouched. Choose a name for the new
                    local branch and edit the commit messages. The defaults keep
                    your turn labels private.
                  </p>
                  <label>
                    Branch name
                    <input
                      type="text"
                      value={branch}
                      disabled={busy}
                      onChange={(e) => {
                        name(e.target.value);
                        review(undefined);
                      }}
                    />
                  </label>
                  <label className="choice">
                    <input
                      type="checkbox"
                      checked={squash}
                      onChange={() => {
                        combine(!squash);
                        review(undefined);
                      }}
                    />
                    Squash into one commit
                  </label>
                  {squash ? (
                    <input
                      type="text"
                      aria-label="Commit subject"
                      value={subject}
                      placeholder="Commit subject"
                      onChange={(e) => {
                        title(e.target.value);
                        review(undefined);
                      }}
                    />
                  ) : (
                    turns.map((t) => (
                      <label key={t.id} className="subject">
                        <GitCommitHorizontal />#{t.id}
                        <input
                          type="text"
                          aria-label={"Commit " + t.id}
                          value={messages[t.id] ?? "Pickit turn " + t.id}
                          onChange={(e) => {
                            edit({ ...messages, [t.id]: e.target.value });
                            review(undefined);
                          }}
                        />
                      </label>
                    ))
                  )}
                </>
              ) : modal === "Export" ? (
                <p>
                  Download one combined Git patch against{" "}
                  {onto || data?.base.slice(0, 7)}. No branch or commits will be
                  created. Review the patch before sharing.
                </p>
              ) : (
                <p className="caution">
                  <AlertTriangle />
                  {modal === "Undo"
                    ? "This removes the selected edits from your current files. To deselect them instead, close this dialog and use Clear selection."
                    : "This reverses the changes recorded in backup " +
                      backup +
                      " in your current files."}{" "}
                  Pickit saves a backup first and leaves staged changes alone.
                </p>
              )}
              {modal !== "Restore" && (
                <details>
                  <summary>
                    {noun(selected.length, "change")} across{" "}
                    {noun(turns.length, "turn")}
                  </summary>
                  {turns.map((t) => (
                    <p key={t.id}>
                      #{t.id} {t.label} ·{" "}
                      {t.files
                        .filter((f) => f.hunks.some((h) => chosen.has(h.key)))
                        .map((f) => f.title)
                        .join(", ")}
                    </p>
                  ))}
                </details>
              )}
              {preview && (
                <>
                  <Summary value={preview} />
                  {preview.commits.length > 0 && (
                    <div className="modes viewMode">
                      <button
                        type="button"
                        aria-pressed={!net}
                        onClick={() => showNet(false)}
                      >
                        By commit
                      </button>
                      <button
                        type="button"
                        aria-pressed={net}
                        onClick={() => showNet(true)}
                      >
                        Final diff
                      </button>
                    </div>
                  )}
                  <Patch
                    key={String(net) + preview.token}
                    text={net ? preview.net : preview.diff}
                  />
                </>
              )}
              {(conflict || allow) && (
                <label className="choice">
                  <input
                    type="checkbox"
                    checked={allow}
                    onChange={() => {
                      approve(!allow);
                      review(undefined);
                    }}
                  />
                  I reviewed these potentially sensitive files. Include them.
                </label>
              )}
              <div className="confirmAction">
                <button
                  type="button"
                  className={
                    modal === "Undo" && preview ? "primary danger" : "primary"
                  }
                  disabled={
                    busy || (squash && !subject.trim()) || (conflict && !allow)
                  }
                  onClick={() => {
                    if (modal === "Check" && preview) {
                      const branchBase = onto;
                      dialog("Extract");
                      target(branchBase);
                    } else void submit();
                  }}
                >
                  {busy
                    ? "Checking…"
                    : modal === "Check"
                      ? preview
                        ? "Continue to extraction"
                        : "Check selection"
                      : modal === "Export"
                        ? "Download patch"
                        : preview
                          ? modal === "Extract"
                            ? "Create branch"
                            : modal === "Undo"
                              ? "Undo changes"
                              : "Restore changes"
                          : "Preview changes"}
                  <ArrowRight />
                </button>
              </div>
            </>
          )}
          {error && (
            <p role="alert" className="error">
              <AlertTriangle />
              {error.split(" Verified replay with additional hunks:")[0]}
            </p>
          )}
          {!!suggestion.length && (
            <div className="repair">
              <b>Git replay succeeds with these additions</b>
              {all.flatMap((t) =>
                t.files.flatMap((f) =>
                  f.hunks
                    .filter((h) => suggestion.includes(h.key))
                    .map((h) => (
                      <details key={h.key}>
                        <summary>
                          {h.key} · {f.title} · {t.label}
                        </summary>
                        <Patch
                          text={
                            suggestedDiff.find((diff) => diff.key === h.key)
                              ?.text ?? "Loading…"
                          }
                        />
                      </details>
                    )),
                ),
              )}
              <button
                type="button"
                className="primary"
                onClick={() => {
                  select([...new Set([...selected, ...suggestion])]);
                  review(undefined);
                  warn("");
                  suggest([]);
                  approve(false);
                }}
              >
                <Plus />
                Include suggested hunks
              </button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
