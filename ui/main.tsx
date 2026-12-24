import React, { useEffect, useState, useCallback } from "react";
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
} from "lucide-react";
import "./style.css";

type Hunk = { key: string; text: string };
type FileChange = { title: string; status: string; hunks: Hunk[] };
type Turn = { id: number; label: string; start: string; files: FileChange[] };
type Data = {
  base: string;
  repo: string;
  active?: Turn;
  turns: Turn[];
  backups: { action: string; date: string }[];
};
type Preview = { diff: string; commits: string[]; token: string };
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
  if (!res.ok) throw Error(data.error);
  return data;
}
function stats(hunks: Hunk[]) {
  const lines = hunks
    .map((h) => h.text)
    .join("\n")
    .split("\n");
  return (
    <span className="stats">
      <b>+{lines.filter((l) => l.startsWith("+")).length}</b>{" "}
      <em>−{lines.filter((l) => l.startsWith("-")).length}</em>
    </span>
  );
}
function Diff({ text }: { text: string }) {
  const lines = text.split("\n");
  const match = lines[0].match(/^@@ -(\d+).*?\+(\d+)/);
  if (!match) return <pre>{text}</pre>;
  let left = Number(match[1]),
    right = Number(match[2]);
  const rows: React.ReactNode[] = [];
  for (let i = 1; i < lines.length;) {
    const a: string[] = [],
      b: string[] = [];
    while (lines[i]?.startsWith("-")) a.push(lines[i++].slice(1));
    while (lines[i]?.startsWith("+")) b.push(lines[i++].slice(1));
    const change = a.length + b.length > 0;
    if (!change) {
      const line = lines[i++];
      if (!line) continue;
      if (line.startsWith("\\")) {
        rows.push(<small key={i}>{line}</small>);
        continue;
      }
      a.push(line.slice(1));
      b.push(line.slice(1));
    }
    for (let j = 0; j < Math.max(a.length, b.length); j++) {
      rows.push(
        <div className="row" key={i + "-" + j}>
          {[a[j], b[j]].map((line, k) => (
            <code
              key={k ? "after" : "before"}
              className={
                line === undefined
                  ? "blank"
                  : change
                    ? k
                      ? "plus"
                      : "minus"
                    : ""
              }
            >
              <i>{line !== undefined ? (k ? right++ : left++) : ""}</i>
              <span>
                {change && line !== undefined ? (k ? "+" : "−") : " "}
              </span>
              {line}
            </code>
          ))}
        </div>,
      );
    }
  }
  return <div>{rows}</div>;
}
function App() {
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
  const turn = data?.turns[current];
  const keys = (t: Turn) => t.files.flatMap((f) => f.hunks.map((h) => h.key));
  function toggle(group: string[]) {
    select((prev) =>
      group.every((k) => prev.includes(k))
        ? prev.filter((k) => !group.includes(k))
        : [...new Set([...prev, ...group])],
    );
  }
  function box(group: string[], label: string) {
    const count = group.filter((k) => selected.includes(k)).length;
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
    review(undefined);
    warn("");
    notify("");
  }
  const refresh = useCallback(async () => {
    try {
      set(await api({ action: "history" }));
      warn("");
    } catch (e) {
      warn(String(e));
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (busy) return;
      if (e.key === "Escape") dialog("");
      if (
        modal ||
        (e.target instanceof HTMLInputElement && e.target.type === "text") ||
        e.ctrlKey ||
        e.metaKey
      )
        return;
      if (e.key === "?") dialog("Shortcuts");
      if (e.key === "j" && data && current < data.turns.length - 1)
        open(current + 1);
      if (e.key === "k" && current) open(current - 1);
      if (e.key === "s" && turn) toggle(keys(turn));
      if (e.key === "e" && selected.length) dialog("Extract");
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  });
  async function submit() {
    wait(true);
    warn("");
    try {
      const p = await api({
        action: modal.toLowerCase(),
        branch: modal === "Extract" ? branch : undefined,
        selection: modal === "Restore" ? [backup] : selected,
        token: preview?.token,
      });
      if (!preview) review(p);
      else {
        dialog("");
        notify(
          modal === "Extract"
            ? "Created " + branch
            : "Working tree updated. Backup saved.",
        );
        select([]);
        await refresh();
      }
    } catch (e) {
      warn(String(e));
      review(undefined);
    } finally {
      wait(false);
    }
  }
  const turns =
    data?.turns.filter((t) => keys(t).some((k) => selected.includes(k))) || [];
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
        <div className="spacer" />
        <button type="button" onClick={() => dialog("Recovery")}>
          <History />
          Recovery
        </button>
        <button type="button" title="Refresh session" onClick={refresh}>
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
            Timeline <small>{data?.turns.length}</small>
          </div>
          {data?.active && <p>Recording · {data.active.label}</p>}
          {data?.turns.map((t, i) => (
            <article key={t.id} className={i === current ? "active" : ""}>
              <div className="card">
                {box(keys(t), "Select turn " + t.id)}
                <button
                  type="button"
                  onClick={() => {
                    expand(i !== current || !expanded);
                    open(i);
                  }}
                >
                  <div>
                    <small>
                      #{String(t.id).padStart(2, "0")}　{" "}
                      {new Date(t.start).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </small>
                    <div className="label">{t.label}</div>
                    <small>
                      {t.files.length} file{t.files.length !== 1 ? "s" : ""}　
                      {stats(t.files.flatMap((f) => f.hunks))}
                    </small>
                  </div>
                  {i === current && expanded ? (
                    <ChevronDown />
                  ) : (
                    <ChevronRight />
                  )}
                </button>
              </div>
              {i === current &&
                expanded &&
                t.files.map((f) => (
                  <div key={f.title} className="tree">
                    {box(
                      f.hunks.map((h) => h.key),
                      "Select " + f.title,
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        document.getElementById(f.title)?.scrollIntoView()
                      }
                    >
                      <FileCode2 />
                      {f.title}
                    </button>
                  </div>
                ))}
            </article>
          ))}
        </aside>
        <main key={current}>
          {notice && (
            <p className="success">
              <Check />
              {notice}
            </p>
          )}
          {error && !modal && <p className="error">{error}</p>}
          {turn ? (
            <>
              <div className="eyebrow">
                TURN {String(turn.id).padStart(2, "0")}　 /　{" "}
                {new Date(turn.start).toLocaleString()}
              </div>
              <h1>{turn.label}</h1>
              <div className="meta">
                {turn.files.length} changed{" "}
                {turn.files.length === 1 ? "file" : "files"}　
                {stats(turn.files.flatMap((f) => f.hunks))}
                <div className="spacer" />
                <small>Side by side</small>
              </div>
              {turn.files.map((f) => (
                <div key={f.title} className="file" id={f.title}>
                  <div className="bar">
                    {box(
                      f.hunks.map((h) => h.key),
                      "Include " + f.title,
                    )}
                    <FileCode2 />
                    {f.title}
                    <small>{f.status}</small>
                    <div className="spacer" />
                    {stats(f.hunks)}
                  </div>
                  {f.hunks.map((h) => (
                    <div key={h.key}>
                      <div className="hunk">
                        {box([h.key], "Select hunk " + h.key)}
                        {h.text.startsWith("@@")
                          ? h.text.split("\n")[0]
                          : "Whole file"}
                      </div>
                      <Diff text={h.text} />
                    </div>
                  ))}
                </div>
              ))}
              {!turn.files.length && <p>No file changes recorded.</p>}
            </>
          ) : (
            <>
              <h1>Record your first turn</h1>
              <pre>
                pickit start "Describe the change"{"\n"}# Run your coding
                assistant{"\n"}pickit checkpoint
              </pre>
              <button type="button" onClick={refresh}>
                <RefreshCw />
                Refresh timeline
              </button>
            </>
          )}
        </main>
      </section>
      <footer>
        <span className="counter">{selected.length}</span>{" "}
        {selected.length === 1 ? "change" : "changes"} selected · {turns.length}{" "}
        {turns.length === 1 ? "turn" : "turns"}
        <div className="spacer" />
        <button
          type="button"
          disabled={!selected.length}
          onClick={() => dialog("Undo")}
        >
          <RotateCcw />
          Undo selected
        </button>
        <button
          type="button"
          className="primary"
          disabled={!selected.length}
          onClick={() => dialog("Extract")}
        >
          <GitBranch />
          Extract branch
          <ArrowRight />
        </button>
      </footer>
      {modal && (
        <div className="shade">
          <div role="dialog" aria-label={modal} className="modal">
            <div className="heading">
              {modal}
              {modal === "Extract" ? " branch" : ""}
              <div className="spacer" />
              <button
                type="button"
                disabled={busy}
                onClick={() => dialog("")}
                title="Close"
              >
                <X />
              </button>
            </div>
            {modal === "Shortcuts" ? (
              <pre>
                J / K　 Next / previous turn{"\n"}S　　　 Toggle turn{"\n"}
                E　　　 Extract branch{"\n"}Esc　　 Close dialog
              </pre>
            ) : modal === "Recovery" ? (
              <>
                {!data?.backups.length && (
                  <p>
                    No backups yet. Undo and restore save a backup
                    automatically.
                  </p>
                )}
                {data?.backups.map((b, i) => (
                  <button
                    type="button"
                    key={b.date}
                    onClick={() => {
                      recover(String(i + 1));
                      dialog("Restore");
                    }}
                  >
                    <History />
                    {b.action} · {new Date(b.date).toLocaleString()}
                    <ArrowRight />
                  </button>
                ))}
              </>
            ) : (
              <>
                {modal === "Extract" ? (
                  <>
                    <p>
                      One commit per selected turn, based on{" "}
                      {data?.base.slice(0, 7)}. Your working tree stays in
                      place.
                    </p>
                    <input
                      type="text"
                      aria-label="Branch name"
                      value={branch}
                      disabled={busy}
                      onChange={(e) => {
                        name(e.target.value);
                        review(undefined);
                      }}
                    />
                    {turns.map((t) => (
                      <p key={t.id}>
                        <GitCommitHorizontal />
                        Pickit turn {t.id} · {t.label}
                      </p>
                    ))}
                  </>
                ) : (
                  <p>
                    This updates your working tree and saves a backup. The
                    staging area stays unchanged.
                  </p>
                )}
                {preview && <pre>{preview.diff || "No net diff"}</pre>}
                {error && (
                  <p className="error">
                    <AlertTriangle />
                    {error}
                  </p>
                )}
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={submit}
                >
                  {busy
                    ? "Checking…"
                    : preview
                      ? modal === "Extract"
                        ? "Create branch"
                        : "Apply changes"
                      : "Preview changes"}
                  <ArrowRight />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
