import React, { useState, useEffect, useRef, Fragment } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  ChevronRight,
  ChevronLeft,
  Check,
  FileCode2,
  Download,
  Search,
  GitCommitHorizontal,
  FlaskConical,
  Minus,
  X,
  RefreshCw,
  Archive,
  ShieldCheck,
} from "lucide-react";
import { Diff, stats } from "./review.js";
import type { Turn } from "./main.js";
export type Trace = {
  date: string;
  from: number;
  through: number;
  steps: {
    point: string;
    outcome: "pass" | "fail" | "skip";
    code: number;
    reused: boolean;
  }[];
};
type Changes = {
  files: { title: string; status: string; hunks: string[] }[];
  stat: string;
  token?: string;
};
type Client = (body: object) => Promise<Changes>;
const compactName = (id: string) =>
  id === "base"
    ? "Base"
    : id.startsWith("before:")
      ? "Before " + id.slice(7)
      : "Turn " + id;
const order = (id: string) =>
  id === "base"
    ? 0
    : id.startsWith("before:")
      ? Number(id.slice(7)) * 2 - 1
      : Number(id) * 2;
function SnapshotFiles({
  changes,
  from,
  to,
  download,
  compact,
}: {
  changes: Changes;
  from?: string;
  to?: string;
  download?: (id: string, path: string) => Promise<{ bytes: string }>;
  compact: boolean;
}) {
  const [selected, choose] = useState(0),
    [query, filter] = useState(""),
    [error, warn] = useState(""),
    [unified, layout] = useState(false),
    [saving, save] = useState(false);
  const { files } = changes;
  const visible = files
    .map((file, i) => ({ file, i }))
    .filter(({ file }) =>
      file.title.toLowerCase().includes(query.toLowerCase().trim()),
    );
  const index = visible.some((v) => v.i === selected)
    ? selected
    : visible[0]?.i;
  const file = files[index];
  const split = file?.status === "Modified" && !compact && !unified;
  const position = visible.findIndex((v) => v.i === index);
  async function copy(id: string) {
    if (!download || saving) return;
    save(true);
    warn("");
    try {
      const { bytes } = await download(id, file.title);
      const link = document.createElement("a");
      const url = URL.createObjectURL(
        new Blob([Uint8Array.from(atob(bytes), (x) => x.charCodeAt(0))], {
          type: "application/octet-stream",
        }),
      );
      link.href = url;
      link.download =
        "pickit-" + id.replace(":", "-") + "-" + file.title.split("/").pop();
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      warn(e instanceof Error ? e.message : String(e));
    } finally {
      save(false);
    }
  }
  if (!files.length)
    return (
      <p className="sameTree">
        <Check />
        These snapshots have identical files.
      </p>
    );
  return (
    <>
      <div className="historySummary">
        <strong>{changes.stat}</strong>
        {file?.status === "Modified" && !compact && (
          <div className="modes">
            <button
              type="button"
              aria-pressed={!unified}
              onClick={() => layout(false)}
            >
              Split
            </button>
            <button
              type="button"
              aria-pressed={unified}
              onClick={() => layout(true)}
            >
              Unified
            </button>
          </div>
        )}
      </div>
      <div className="historyGrid">
        <div className="historyPaths">
          {files.length > 5 && (
            <div className="search">
              <Search />
              <input
                type="search"
                placeholder="Filter paths"
                aria-label="Filter changed paths"
                value={query}
                onChange={(e) => filter(e.target.value)}
              />
            </div>
          )}
          {visible.map(({ file: f, i }) => (
            <button
              type="button"
              key={f.title}
              aria-pressed={index === i}
              onClick={() => {
                choose(i);
                warn("");
              }}
            >
              <FileCode2 />
              <span>{f.title}</span>
              {stats(f.hunks.map((text) => ({ text })))}
            </button>
          ))}
          {!visible.length && <p>No matching paths.</p>}
        </div>
        {file && (
          <div className="historicalFile">
            <div className="historyBar">
              <span>{file.title}</span>
              <small>{file.status}</small>
              {visible.length > 1 && (
                <>
                  <button
                    type="button"
                    title="Previous file"
                    disabled={!position}
                    onClick={() => choose(visible[position - 1].i)}
                  >
                    <ChevronLeft />
                  </button>
                  <button
                    type="button"
                    title="Next file"
                    disabled={position === visible.length - 1}
                    onClick={() => choose(visible[position + 1].i)}
                  >
                    <ChevronRight />
                  </button>
                </>
              )}
            </div>
            {split && (
              <div className="beforeAfter">
                <span>{from ? compactName(from) : "Session base"}</span>
                <span>{to ? compactName(to) : "Existing changes"}</span>
              </div>
            )}
            {file.hunks.map((text, i) => (
              <Fragment
                // biome-ignore lint/suspicious/noArrayIndexKey: A snapshot's blocks are immutable.
                key={file.title + "-" + i}
              >
                {file.hunks.length > 1 && (
                  <code className="chunkRange">{text.split("\n", 1)[0]}</code>
                )}
                <Diff text={text} unified={!split} />
              </Fragment>
            ))}
            {download && from && to && (
              <div className="historyDownloads">
                <span>Save a copy</span>
                {file.status !== "Added" && (
                  <button
                    type="button"
                    className="outline"
                    onClick={() => copy(from)}
                    disabled={saving}
                  >
                    <Download />
                    {compactName(from)}
                  </button>
                )}
                {file.status !== "Deleted" && (
                  <button
                    type="button"
                    className="outline"
                    onClick={() => copy(to)}
                    disabled={saving}
                  >
                    <Download />
                    {compactName(to)}
                  </button>
                )}
              </div>
            )}
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export function Compare({
  turns,
  current,
  trace,
  revision,
  request,
  compact,
  view,
}: {
  turns: Turn[];
  current: number;
  trace?: Trace;
  revision: string;
  request: (body: object) => Promise<Changes & { bytes: string }>;
  compact: boolean;
  view: (id: number) => void;
}) {
  const steps = trace?.steps ?? [];
  const failure = steps.findIndex((s) => s.outcome === "fail");
  const [range, pair] = useState<[string, string]>(() =>
    failure > 0
      ? [steps[failure - 1].point, steps[failure].point]
      : ["base", String(current)],
  );
  const [from, to] = range;
  const [changes, display] = useState<Changes>(),
    [error, warn] = useState("");
  const timeline = useRef<HTMLDivElement>(null);
  const points = [
    { id: "base", title: "Session base" },
    ...turns.flatMap((t) => [
      { id: "before:" + t.id, title: "Before " + t.id + " · " + t.label },
      {
        id: String(t.id),
        title: (t.capture ? "Capture " : "Turn ") + t.id + " · " + t.label,
      },
    ]),
  ];
  const outside = turns.filter(
    (t) =>
      t.outside.length &&
      Math.min(order(from), order(to)) < 2 * t.id - 1 &&
      Math.max(order(from), order(to)) >= 2 * t.id - 1,
  );
  useEffect(() => {
    let stale = false;
    display(undefined);
    warn("");
    request({ action: "compare", revision, from, to })
      .then((r) => {
        if (!stale) display(r);
      })
      .catch((e) => {
        if (!stale) warn(String(e));
      });
    const chosen = timeline.current?.querySelector<HTMLElement>(
      "[aria-pressed=true]",
    );
    if (chosen && timeline.current)
      timeline.current.scrollLeft =
        chosen.offsetLeft -
        timeline.current.clientWidth / 2 +
        chosen.offsetWidth / 2;
    return () => {
      stale = true;
    };
  }, [from, to, revision, request]);
  return (
    <div className="historyView">
      {trace ? (
        <div className="historyTrace">
          <div className="traceHead">
            <FlaskConical />
            <strong>Test history</strong>
            <small>{new Date(trace.date).toLocaleString()}</small>
          </div>
          <div ref={timeline} className="traceSteps">
            {steps.map((s, i) => (
              <button
                type="button"
                key={s.point}
                className={s.outcome}
                aria-pressed={to === s.point}
                title={
                  "Exit " +
                  s.code +
                  (s.reused ? " · Identical snapshot" : "") +
                  " · " +
                  (points.find((p) => p.id === s.point)?.title ?? "")
                }
                onClick={() =>
                  pair(
                    i === 0
                      ? [steps[1]?.point ?? String(current), s.point]
                      : [steps[i - 1].point, s.point],
                  )
                }
              >
                <span>{compactName(s.point)}</span>
                <strong>
                  {s.outcome === "pass" ? (
                    <Check />
                  ) : s.outcome === "fail" ? (
                    <X />
                  ) : (
                    <Minus />
                  )}
                  {s.outcome}
                </strong>
              </button>
            ))}
          </div>
          <div className="traceHead">
            {failure < 0 ? (
              <span>
                {steps.some((s) => s.outcome === "skip")
                  ? "No observed failures. Some checks were skipped."
                  : "All tested snapshots passed."}
              </span>
            ) : (
              <span>
                First failure{" "}
                {failure === 0
                  ? "at the starting snapshot"
                  : steps[failure].point.startsWith("before:")
                    ? "outside a recording, before turn " +
                      steps[failure].point.slice(7)
                    : "after turn " + steps[failure].point}
                .{" "}
                {steps[failure - 1]?.outcome === "skip"
                  ? "The previous test was skipped."
                  : ""}
              </span>
            )}
            <small>Choose a result to inspect its changes.</small>
          </div>
          {trace.through < turns.length && (
            <p>
              Newer turns haven’t been tested. Run the trace again to include
              them.
            </p>
          )}
        </div>
      ) : (
        <p className="historyIntro">
          Compare any two recorded states. To see when a test started failing,
          run <code>pickit trace --test "npm test"</code> in a trusted project.
        </p>
      )}
      <div className="comparePair">
        {(["From", "To"] as const).map((side, i) => (
          <Fragment key={side}>
            {i === 1 && (
              <button
                type="button"
                title="Swap snapshots"
                onClick={() => pair([to, from])}
              >
                <ArrowLeftRight />
              </button>
            )}
            <label>
              {side}
              <select
                aria-label={side + " snapshot"}
                value={range[i]}
                onChange={(e) =>
                  pair(i ? [from, e.target.value] : [e.target.value, to])
                }
              >
                {points.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>
          </Fragment>
        ))}
      </div>
      {!!outside.length && (
        <p className="caution">
          This interval includes edits outside recording before{" "}
          {outside.length === 1 ? "turn" : "turns"}{" "}
          {outside.map((t) => t.id).join(", ")}. Its diff can include personal
          changes.
        </p>
      )}
      {error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : changes ? (
        <SnapshotFiles
          key={from + "-" + to}
          changes={changes}
          from={from}
          to={to}
          compact={compact}
          download={(id, path) =>
            request({ action: "copy", revision, from: id, path })
          }
        />
      ) : (
        <p>Comparing snapshots…</p>
      )}
      <div className="historyEnd">
        <ShieldCheck />
        Read-only comparison. Your files and checkboxes stay unchanged.
        {Number(to) > 0 && (
          <button
            className="outline"
            type="button"
            onClick={() => view(Number(to))}
          >
            Open turn {to}
            <ArrowRight />
          </button>
        )}
      </div>
    </div>
  );
}

export function Capture({
  revision,
  request,
  compact,
  busy,
  apply,
}: {
  revision: string;
  request: Client;
  compact: boolean;
  busy: boolean;
  apply: (source: string, token: string) => Promise<void>;
}) {
  const [input, choose] = useState({ source: "" }),
    [changes, display] = useState<Changes>(),
    [error, warn] = useState("");
  useEffect(() => {
    let stale = false;
    display(undefined);
    warn("");
    if (!input.source) return;
    request({ action: "capture", source: input.source, revision })
      .then((value) => {
        if (!stale) display(value);
      })
      .catch((e) => {
        if (!stale) warn(e.message);
      });
    return () => {
      stale = true;
    };
  }, [request, input, revision]);
  const { source } = input;
  return (
    <div className="historyView">
      <div className="captureChoices">
        <button
          type="button"
          disabled={busy}
          aria-pressed={source === "working"}
          onClick={() => choose({ source: "working" })}
        >
          <Archive />
          Working files
        </button>
        <button
          type="button"
          disabled={busy}
          aria-pressed={source === "staged"}
          onClick={() => choose({ source: "staged" })}
        >
          <GitCommitHorizontal />
          Staged only
        </button>
        <button
          type="button"
          disabled={busy || !source}
          title="Refresh capture"
          onClick={() => choose({ source })}
        >
          <RefreshCw />
          Refresh
        </button>
      </div>
      <p>
        {!source
          ? "Choose a source to preview. Working files include untracked files that Git has not ignored. Choose Staged only to read the index. Previews write local Git objects."
          : source === "working"
            ? "Compare the files currently on disk with HEAD, including untracked files Git has not ignored. Staged-only versions are omitted."
            : "Compare the Git index with HEAD. Later unstaged edits and untracked files stay out."}{" "}
        Pickit saves one local turn without guessing who made each edit.
      </p>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : changes ? (
        <SnapshotFiles
          changes={changes}
          compact={compact}
          key={changes.token}
        />
      ) : source ? (
        <p>Reading changes…</p>
      ) : null}
      <div className="confirmAction">
        <span>
          Local snapshots are unencrypted. Review sensitive files first.
        </span>
        <button
          type="button"
          className="primary"
          disabled={busy || !changes?.token}
          onClick={async () => {
            if (!changes?.token) return;
            try {
              await apply(source, changes.token);
            } catch (e) {
              display(undefined);
              warn(e instanceof Error ? e.message : String(e));
            }
          }}
        >
          <Archive />
          {busy ? "Saving…" : "Capture as one turn"}
        </button>
      </div>
    </div>
  );
}
