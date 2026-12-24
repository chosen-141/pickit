import {
  Explorer,
  Selections,
  Summary,
  type Saved,
  type Preview,
} from "./explorer.js";
import { Diff, stats, Modal, Patch } from "./review.js";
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

type Hunk = { key: string; text: string; added?: number; removed?: number };
type FileChange = { title: string; status: string; hunks: Hunk[] };
type Turn = {
  outside: string[];
  id: number;
  label: string;
  start: string;
  files: FileChange[];
};
type Data = {
  base: string;
  saved?: Saved[];
  branches: string[];
  head: string;
  name: string;
  sessions: string[];
  revision: string;
  demo: boolean;
  repo: string;
  active?: Turn;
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
    });
  return data;
}
const keys = (t: Turn) => t.files.flatMap((f) => f.hunks.map((h) => h.key));
const two = (id: number) => String(id).padStart(2, "0");
const noun = (n: number, word: string) => n + " " + word + (n === 1 ? "" : "s");
function App() {
  const [suggestedDiff, display] = useState<Hunk[]>([]);
  const [mode, browse] = useState<"Timeline" | "Files">("Timeline"),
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
  const [data, set] = useState<Data>(),
    [current, open] = useState(0),
    [selected, select] = useState<string[]>([]);
  const [modal, show] = useState(""),
    [branch, name] = useState("feature/picked"),
    [preview, review] = useState<Preview>(),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [light, theme] = useState(localStorage.theme === "light"),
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
  const turn = data?.turns[current],
    all = data?.turns ?? [];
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
  const chosen = new Set(selected);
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
    expand(true);
    fold([]);
  }
  function toggle(group: string[]) {
    select((prev) =>
      group.every((k) => prev.includes(k))
        ? prev.filter((k) => !group.includes(k))
        : [...new Set([...prev, ...group])],
    );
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
  function dialog(value: string) {
    show(value);
    suggest([]);
    inspect(undefined);
    showNet(value === "Check");
    target("");
    review(undefined);
    warn("");
    notify("");
    describe("");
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
        clear();
        search("");
        go(1);
      }
      if (
        latest ||
        (data?.active && !next.active && next.turns.length > all.length)
      )
        go(Math.max(1, next.turns.length));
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
        busy ||
        modal ||
        (e.target instanceof HTMLInputElement &&
          e.target.type !== "checkbox") ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      if (e.key === "/") {
        e.preventDefault();
        searchInput.current?.focus();
      }
      if (e.key === "?") dialog("Shortcuts");
      if (e.key === "j" || e.key === "k") {
        const index = visible.findIndex((t) => t.id === turn?.id);
        const next = visible[index + (e.key === "j" ? 1 : -1)];
        if (next) {
          go(next.id);
          document
            .getElementById("turn-" + next.id)
            ?.scrollIntoView({ block: "nearest" });
        }
      }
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
        selection: action === "restore" ? [backup] : selected,
        branch: action === "extract" ? branch : undefined,
        messages: action === "extract" && !squash ? messages : undefined,
        squash: squash && action === "extract" ? subject : undefined,
        allowSensitive: allow,
        token: action === "check" ? undefined : preview?.token,
      });
      if (action === "load") {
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
        clear();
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
    <div className={light ? "app light" : "app"}>
      <header>
        <strong>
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
          <span>/</span>
          <GitCommitHorizontal />
          {data?.base.slice(0, 7)}
        </div>
        <button
          type="button"
          className="sessions"
          onClick={() => dialog("Sessions")}
        >
          <Layers />
          {data?.name || "Sessions"}
          <ChevronDown />
        </button>
        <div className="spacer" />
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
          title="Keyboard shortcuts"
          onClick={() => dialog("Shortcuts")}
        >
          <Keyboard />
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
      </header>
      <section>
        <aside>
          <div className="heading">
            <div className="navMode">
              {(["Timeline", "Files"] as const).map((tab) => (
                <button
                  type="button"
                  key={tab}
                  aria-pressed={tab === mode}
                  onClick={() => {
                    browse(tab);
                    search("");
                  }}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div className="spacer" />
            {recording ? (
              <button
                type="button"
                className="record"
                disabled={busy}
                onClick={() => submit("checkpoint")}
              >
                <Square />
                Finish turn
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
          </div>
          {recording && (
            <button
              type="button"
              className="recording"
              onClick={() => {
                dialog("Recording");
                void submit("peek");
              }}
            >
              <Circle />
              Recording · {recording.label}
              <ScanEye />
            </button>
          )}
          <div className="search">
            <Search />
            <input
              ref={searchInput}
              type="search"
              aria-label="Search turns and files"
              placeholder={
                mode === "Files" ? "Search filenames" : "Search turns and files"
              }
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <kbd>/</kbd>
          </div>
          <div className="filters">
            {mode === "Timeline" &&
              box(visible.flatMap(keys), "Select visible turns")}
            <small>
              {visible.length === all.length
                ? noun(all.length, "turn")
                : noun(visible.length, "match").replace("matchs", "matches")}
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
                        if (t === turn) expand(!expanded);
                        else go(t.id);
                      }}
                    >
                      <div>
                        <small>
                          #{two(t.id)}　{" "}
                          {new Date(t.start).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </small>
                        <div className="label">{t.label}</div>
                        <small>
                          {noun(t.files.length, "file")}　
                          {stats(t.files.flatMap((f) => f.hunks))}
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
        </aside>
        <main key={data?.name + String(current)}>
          {data?.demo && (
            <p className="guide">
              <ShieldCheck />
              Demo · Try turns 1 and 3 together, or check turn 4 alone to find
              its missing edit.
            </p>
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
              <button type="button" title="Dismiss" onClick={() => notify("")}>
                <X />
              </button>
            </p>
          )}
          {error && !modal && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {turn ? (
            <>
              <div className="eyebrow">
                TURN {two(turn.id)}　 /　{" "}
                {new Date(turn.start).toLocaleString()}
              </div>
              <h1>{turn.label}</h1>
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
                </details>
              )}
              <div className="meta">
                {noun(turn.files.length, "file")} changed　
                {stats(turn.files.flatMap((f) => f.hunks))}
                <div className="spacer" />
                <div className="modes">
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
                const previous = all
                  .slice(0, current)
                  .reverse()
                  .find((t) => t.files.some((file) => file.title === f.title));
                return (
                  <div key={f.title} className="file" id={"file-" + f.title}>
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
                          Also #{previous.id}
                        </button>
                      )}
                      {stats(f.hunks)}
                    </div>
                    {!hidden &&
                      f.hunks.map((h) => (
                        <div key={h.key}>
                          <div className="hunk">
                            {box([h.key], "Select hunk " + h.key)}
                            {h.text.startsWith("@@")
                              ? h.text.split("\n")[0]
                              : "Whole file"}
                            <div className="spacer" />
                            {h.key}
                          </div>
                          <Diff text={h.text} unified={unified} />
                        </div>
                      ))}
                  </div>
                );
              })}
              {!turn.files.length && <p>No file changes recorded.</p>}
            </>
          ) : data ? (
            <div className="intro">
              <Layers />
              <h1>
                {recording
                  ? "Recording your first turn"
                  : "Record your first turn"}
              </h1>
              <p>
                {recording
                  ? "Let your assistant finish editing. Then choose Finish turn to review the diff."
                  : "Start a turn before sending a prompt. Finish it when your assistant stops editing. Make personal edits between turns."}
              </p>
              {!recording && (
                <button
                  type="button"
                  className="primary"
                  onClick={() => dialog("Start")}
                >
                  <Plus />
                  Start recording
                </button>
              )}
              <pre>
                pickit start "Describe the change"{"\n"}# Run your coding
                assistant{"\n"}pickit checkpoint
              </pre>
            </div>
          ) : null}
        </main>
      </section>
      <footer>
        <span className="counter">{selected.length}</span>
        <span className="summary">selected · {noun(turns.length, "turn")}</span>
        {!!selected.length && (
          <>
            <button type="button" title="Clear selection" onClick={clear}>
              <X />
            </button>
            <button type="button" title="Copy selection IDs" onClick={copyIds}>
              <Copy />
            </button>
          </>
        )}
        <div className="spacer" />
        <button
          type="button"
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
          title="Download patch"
          disabled={blocked}
          onClick={() => dialog("Export")}
        >
          <Download />
          <span>Patch</span>
        </button>
        <button
          type="button"
          disabled={blocked || changedBase}
          onClick={() => dialog("Undo")}
        >
          <RotateCcw />
          Undo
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
                : modal
          }
          close={() => dialog("")}
          busy={busy}
        >
          {modal === "Selections" ? (
            <Selections
              saved={data?.saved ?? []}
              count={selected.length}
              submit={submit}
              busy={busy}
            />
          ) : modal === "Recording" ? (
            <>
              <p>{recording?.label} · Changes so far</p>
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
            <pre>
              J / K　 Next / previous turn{"\n"}S　　　 Toggle turn{"\n"}E　　　
              Extract branch{"\n"}D　　　 Switch diff layout{"\n"}/　　　 Search
              timeline{"\n"}Esc　　 Close dialog
            </pre>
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
                  Replay onto
                  <select
                    aria-label="Replay onto"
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
                  Check the combined result without creating a branch. This
                  verifies Git replay only.
                </p>
              ) : modal === "Extract" ? (
                <>
                  <p>
                    New branch from {onto || data?.base.slice(0, 7)}. Your
                    checkout stays unchanged. Prompt labels remain private.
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
                <p>
                  This updates your working tree and saves a backup. The staging
                  area stays unchanged.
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
              <button
                type="button"
                className="primary"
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
                          : "Apply changes"
                        : "Preview changes"}
                <ArrowRight />
              </button>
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
