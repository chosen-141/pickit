import { Archive, CircleDot, GitFork, FileCode } from "lucide-react";
import { useState, useEffect } from "react";
import {
  ArrowRight,
  Bookmark,
  Check,
  ChevronRight,
  ClipboardCopy,
  FileCode2,
  GitBranch,
  MousePointer2,
  ScanEye,
  SquareCheck,
  Undo2,
  X,
} from "lucide-react";
import { stats } from "./review.js";
import type { Turn } from "./main.js";

type Picks = { ids: string[]; past: string[][]; future: string[][] };
const empty: Picks = { ids: [], past: [], future: [] };
export function useWorkspace(
  key: string | undefined,
  valid: string[],
  count: number,
) {
  const [state, set] = useState({
    key: "",
    picks: empty,
    reviewed: [] as number[],
    current: 0,
  });
  useEffect(() => {
    if (!key || state.key === key) return;
    const allowed = new Set(valid);
    let draft: { ids?: string[]; reviewed?: number[]; current: number } = {
      current: 0,
    };
    try {
      draft = JSON.parse(sessionStorage.getItem(key) || "{}");
    } catch {}
    const ids: string[] = Array.isArray(draft?.ids)
      ? draft.ids.filter((k: string) => allowed.has(k))
      : [];
    const reviewed: number[] = Array.isArray(draft?.reviewed)
      ? draft.reviewed.filter(
          (n: number) => Number.isInteger(n) && n > 0 && n <= count,
        )
      : [];
    set({
      key,
      picks: { ...empty, ids },
      reviewed,
      current:
        Number.isInteger(draft?.current) &&
        draft.current >= 0 &&
        draft.current < count
          ? draft.current
          : 0,
    });
  }, [key, state.key, valid, count]);
  useEffect(() => {
    if (!key || state.key !== key) return;
    try {
      sessionStorage.setItem(
        key,
        JSON.stringify({
          ids: state.picks.ids,
          current: state.current,
          reviewed: state.reviewed,
        }),
      );
    } catch {}
  }, [key, state]);
  function select(
    next: string[] | ((prev: string[]) => string[]),
    reset = false,
  ) {
    set((s) => {
      const ids = typeof next === "function" ? next(s.picks.ids) : next;
      return {
        ...s,
        picks: {
          ids,
          past: reset ? [] : [...s.picks.past.slice(-39), s.picks.ids],
          future: [],
        },
      };
    });
  }
  function move(back: boolean) {
    set((s) => {
      const { ids, past, future } = s.picks;
      if (!(back ? past : future).length) return s;
      return {
        ...s,
        picks: back
          ? {
              ids: past[past.length - 1],
              past: past.slice(0, -1),
              future: [...future, ids],
            }
          : {
              ids: future[future.length - 1],
              past: [...past, ids],
              future: future.slice(0, -1),
            },
      };
    });
  }
  function mark(id: number) {
    set((s) => ({
      ...s,
      reviewed: s.reviewed.includes(id)
        ? s.reviewed.filter((n) => n !== id)
        : [...s.reviewed, id],
    }));
  }
  function open(current: number) {
    set((s) => ({ ...s, current }));
  }
  return {
    selected: state.picks.ids,
    current: state.current,
    reviewed: state.reviewed,
    mark,
    open,
    select,
    move,
    canUndo: !!state.picks.past.length,
    canRedo: !!state.picks.future.length,
  };
}

export function SelectionList({
  turns,
  chosen,
  remove,
  visit,
  save,
  copy,
}: {
  turns: Turn[];
  chosen: Set<string>;
  remove: (ids: string[]) => void;
  visit: (id: number, path: string) => void;
  save: () => void;
  copy: () => void;
}) {
  return (
    <>
      <p>
        These edits will be replayed in turn order. Removing an item here only
        changes your selection.
      </p>
      {turns.map((t) => (
        <div className="bundle" key={t.id}>
          <strong>
            #{t.id} · {t.label}
          </strong>
          {t.files.map((f) => {
            const hunks = f.hunks.filter((h) => chosen.has(h.key));
            if (!hunks.length) return null;
            return (
              <div className="bundleRow" key={f.title}>
                <button type="button" onClick={() => visit(t.id, f.title)}>
                  <FileCode2 />
                  {f.title}
                  <small>
                    {hunks.length} of {f.hunks.length}
                  </small>
                  {stats(hunks)}
                </button>
                <button
                  type="button"
                  title={"Remove " + f.title + " from turn " + t.id}
                  onClick={() => remove(hunks.map((h) => h.key))}
                >
                  <X />
                </button>
              </div>
            );
          })}
        </div>
      ))}
      {!chosen.size ? (
        <p>Your selection is empty. Close this window to pick more edits.</p>
      ) : (
        <div className="rowActions">
          <button type="button" onClick={save} className="outline">
            <Bookmark />
            Save selection
          </button>
          <button type="button" onClick={copy}>
            <ClipboardCopy />
            Copy selection IDs
          </button>
        </div>
      )}
    </>
  );
}
export function Welcome({
  recording,
  start,
  capture,
}: {
  recording: boolean;
  start: () => void;
  capture: () => void;
}) {
  return (
    <div className="firstRun">
      <div className="branchArt" aria-hidden="true">
        <svg
          aria-hidden="true"
          viewBox="0 0 332 100"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
        >
          <path d="M0 60H332" strokeDasharray="4 6" opacity=".4" />
          <path d="M25 60H306" opacity=".55" />
          <path d="M63 60C98 60 93 22 126 22H267" className="branchArc" />
          <path
            d="M128 22Q153 22 163 60M200 60Q210 22 236 22"
            strokeDasharray="4 5"
            opacity=".4"
          />
          {[25, 63, 110, 163, 200, 258, 306].map((x) => (
            <circle key={x} cx={x} cy="60" r="6" />
          ))}
          {[128, 236].map((x) => (
            <circle className="branchArc" key={x} cx={x} cy="22" r="8" />
          ))}
        </svg>
      </div>
      <h1>
        {recording ? "Recording your first turn" : "Keep the edits you want"}
      </h1>
      {recording ? (
        <p>
          Let your assistant finish editing, then choose{" "}
          <strong>Finish turn</strong>. Pickit records every change during the
          interval. Keep your own edits between turns.
        </p>
      ) : (
        <>
          <p>
            Pick individual edits and turn them into clean Git branches.
            <br />
            Your current checkout stays in place.
          </p>
          <div className="startingPaths">
            <div>
              <CircleDot />
              <strong>Before your next prompt</strong>
              <p>
                Start a turn, let your assistant edit, then finish the turn.
                Repeat for each prompt.
              </p>
              <button className="primary" type="button" onClick={start}>
                Start recording
                <ArrowRight />
              </button>
            </div>
            <div>
              <Archive />
              <strong>Already have changes?</strong>
              <p>
                Bring working files or staged edits into one turn. You can split
                them by file or block.
              </p>
              <button className="outline" type="button" onClick={capture}>
                Capture existing changes
              </button>
            </div>
          </div>
          <details>
            <summary>Record automatically with Claude Code or Codex</summary>
            <p>
              With Pickit on your PATH, run{" "}
              <code>pickit hooks install claude</code> or{" "}
              <code>pickit hooks install codex</code> in this repository. Review
              the project settings, restart your assistant and approve the
              hooks. Check the timeline after one edit. These integrations are
              experimental.
            </p>
          </details>
          <small>
            Local to this repository · Unencrypted snapshots · Ignore secrets
            before recording
          </small>
        </>
      )}
    </div>
  );
}
export function Guide() {
  return (
    <>
      <div className="helpRows">
        <div>
          <GitFork />
          <div>
            <strong>Start with the work you have</strong>
            <p>
              In an empty session, capture existing edits as one turn. Use New
              turn before each future prompt. Pickit cannot infer earlier prompt
              boundaries.
            </p>
          </div>
        </div>
        <div>
          <FileCode />
          <div>
            <strong>Compare snapshots</strong>
            <p>
              Choose two points in the session, inspect the net change and
              download a copy of an earlier file. Use pickit trace in your
              terminal to add test results.
            </p>
          </div>
        </div>
        <div>
          <MousePointer2 />
          <div>
            <strong>Open a turn to read it</strong>
            <p>
              The highlighted turn is the one you’re viewing. Mark it reviewed
              to track your place. Reviewed turns are never selected
              automatically.
            </p>
          </div>
        </div>
        <div>
          <SquareCheck />
          <div>
            <strong>Check boxes to pick changes</strong>
            <p>
              Select a whole turn, a file, or a block of edited lines. Green
              lines were added and red lines were removed. Open the selection
              count to remove items.
            </p>
          </div>
        </div>
        <div>
          <ScanEye />
          <div>
            <strong>Check whether the edits fit together</strong>
            <p>
              Pickit tries to apply them to the starting commit. A successful
              check means Git can combine the edits. Run your tests separately.
            </p>
          </div>
        </div>
        <div>
          <GitBranch />
          <div>
            <strong>Extract a branch or download a patch</strong>
            <p>
              Extraction creates a new local branch with one commit per turn, or
              one combined commit. Your checkout stays put. A patch saves the
              combined changes as a file.
            </p>
          </div>
        </div>
        <div>
          <GitBranch />
          <div>
            <strong>Split work into several branches</strong>
            <p>
              Choose Split branches to assign turns to separate branches. Use
              checked edits for individual files or blocks. Review each branch
              before creating them together.
            </p>
          </div>
        </div>
        <div>
          <Undo2 />
          <div>
            <strong>Undo changes your working files</strong>
            <p>
              Preview carefully. Recovery can reverse an undo from its backup.
              To uncheck boxes, use Clear selection instead.
            </p>
          </div>
        </div>
      </div>
      <h3>Keyboard shortcuts</h3>
      <div className="shortcutList">
        {[
          ["J / K", "Next / previous turn"],
          ["S", "Select or deselect turn"],
          ["R", "Mark reviewed"],
          ["N", "Next unreviewed"],
          ["D", "Switch diff layout"],
          ["/", "Search the sidebar"],
          ["F", "Find code in this turn"],
          ["G", "Search changed code across turns"],
          ["B", "Split into several branches"],
          ["C", "Compare snapshots"],
          ["Ctrl / ⌘ Z", "Undo selection"],
          ["Shift + Ctrl / ⌘ Z", "Redo selection"],
          ["E", "Open extraction"],
          ["?", "Open help"],
          ["Esc", "Close dialog"],
        ].map(([key, label]) => (
          <div key={key}>
            <span>{label}</span>
            <kbd>{key}</kbd>
          </div>
        ))}
      </div>
    </>
  );
}

export function Lesson({
  split,
  choose,
  dismiss,
}: {
  split: () => void;
  choose: (ids: number[]) => void;
  dismiss: () => void;
}) {
  return (
    <div className="lesson">
      <div>
        <span>Demo repository</span>
        <button type="button" title="Dismiss demo tips" onClick={dismiss}>
          <X />
        </button>
      </div>
      <button
        type="button"
        title="Replace the selection with turns 1 and 3"
        onClick={() => choose([1, 3])}
      >
        Pick turns 1 and 3<ChevronRight />
      </button>
      <button
        type="button"
        title="Replace the selection with turn 4"
        onClick={() => choose([4])}
      >
        Try a missing dependency
        <ChevronRight />
      </button>
      <button type="button" onClick={split}>
        Try two branches
        <ChevronRight />
      </button>
    </div>
  );
}
export function Receipt({ base, tip }: { base: string; tip: string }) {
  const [copied, done] = useState(false);
  const command = "git diff " + base + " " + tip;
  return (
    <div className="receipt">
      <Check />
      Compare the new commits without switching branches.
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(command);
            done(true);
          } catch {
            window.prompt("Copy this command", command);
          }
        }}
      >
        <ClipboardCopy />
        {copied ? "Copied" : "Copy git diff"}
      </button>
    </div>
  );
}
