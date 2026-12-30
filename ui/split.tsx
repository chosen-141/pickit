import { ChevronDown, ChevronRight, FileCode2 } from "lucide-react";
import { useState, useRef, useEffect } from "react";
import {
  GitBranch,
  ArrowRight,
  Check,
  ChevronLeft,
  Plus,
  X,
  GitFork,
  Search,
  ShieldCheck,
} from "lucide-react";
import type { Turn } from "./main.js";
import { Summary, type Preview, type Saved } from "./explorer.js";
import { Patch } from "./review.js";
import { Receipt } from "./workspace.js";

type Column = {
  branch: string;
  ids: string[];
  source?: string;
  squash?: string;
};
export type Draft = { columns: Column[]; onto: string };
type Result = {
  applied: boolean;
  token: string;
  shared: { id: string; branches: string[] }[];
  branches: (Preview & { branch: string; tip: string; ids: string[] })[];
};
const keys = (t: Turn) => t.files.flatMap((f) => f.hunks.map((h) => h.key));
const letter = (i: number) => String.fromCharCode(65 + i);
const fresh = (i: number): Column => ({
  branch: "feature/part-" + (i + 1),
  ids: [],
});
export function draftFor(
  turns: Turn[],
  selected: string[],
  example = false,
): Draft {
  return {
    onto: "",
    columns: example
      ? [
          {
            branch: "feature/search",
            ids: [...keys(turns[0]), ...keys(turns[2]), ...keys(turns[3])],
          },
          { branch: "feature/shortcuts", ids: keys(turns[1]) },
        ]
      : [{ ...fresh(0), ids: selected }, fresh(1)],
  };
}

export function Planner({
  turns,
  branches,
  base,
  selected,
  saved,
  draft,
  details,
  update,
  busy,
  run,
  close,
}: {
  turns: Turn[];
  branches: string[];
  base: string;
  selected: string[];
  saved: Saved[];
  draft: Draft;
  details: (id: number) => Promise<Turn["files"]>;
  update: (draft: Draft) => void;
  busy: boolean;
  run: (args: object) => Promise<Result>;
  close: () => void;
}) {
  const [result, show] = useState<Result>(),
    [message, warn] = useState(""),
    [filter, search] = useState(""),
    [allow, approve] = useState(false);
  const [expanded, expand] = useState<number[]>([]);
  const [files, cache] = useState<Record<number, Turn["files"]>>({});
  const [repair, suggest] = useState<{
    column: number;
    ids: string[];
    patches: { key: string; title: string; text: string }[];
  }>();
  const [scope, setScope] = useState("all");
  async function readTurn(id: number) {
    if (files[id]) return files[id];
    const result = await details(id);
    cache((old) => ({ ...old, [id]: result }));
    return result;
  }
  const serial = useRef(0);
  const top = useRef<HTMLDivElement>(null);
  const { columns, onto } = draft;
  const picks = columns.map((c) => new Set(c.ids));
  const counts = turns
    .flatMap(keys)
    .map((k) => picks.reduce((n, set) => n + Number(set.has(k)), 0));
  const shared = counts.filter((n) => n > 1).length;
  const unused = counts.filter((n) => n === 0).length;
  const ready = columns.every(
    (c) =>
      c.branch.trim() &&
      c.ids.length &&
      (c.squash === undefined || c.squash.trim()),
  );
  function edit(next: Draft) {
    serial.current++;
    update(next);
    suggest(undefined);
    warn("");
    approve(false);
  }
  function modify(i: number, changes: Partial<Column>) {
    edit({
      ...draft,
      columns: columns.map((c, j) => (i === j ? { ...c, ...changes } : c)),
    });
  }
  useEffect(() => {
    if (message)
      top.current
        ?.querySelector("[role=alert]")
        ?.scrollIntoView({ block: "nearest" });
    else if (result || !busy) top.current?.closest("dialog")?.scrollTo(0, 0);
  }, [result, message, busy]);
  async function submit() {
    try {
      const next = await run({
        destinations: columns.map(({ branch, ids, source, squash }) => ({
          branch: branch.trim(),
          selection: source ? ["@" + source] : ids,
          squash,
        })),
        onto: onto || undefined,
        allowSensitive: allow,
        token: result?.token,
      });
      show(next);
      warn("");
    } catch (e) {
      show(undefined);
      suggest(undefined);
      const text = e instanceof Error ? e.message : String(e);
      warn(text);
      if (
        e instanceof Error &&
        "column" in e &&
        typeof e.column === "number" &&
        "suggestion" in e &&
        Array.isArray(e.suggestion) &&
        e.suggestion.length
      ) {
        const ids: string[] = e.suggestion;
        const column = e.column;
        const version = ++serial.current;
        try {
          const patches = [];
          for (const id of new Set(ids.map((k) => Number(k.split(".")[0])))) {
            for (const file of await readTurn(id))
              for (const h of file.hunks)
                if (ids.includes(h.key))
                  patches.push({ ...h, title: file.title });
          }
          if (version === serial.current && patches.length === ids.length) {
            suggest({ column, ids, patches });
            warn(text.split(" Verified replay with additional hunks:")[0]);
          }
        } catch {
          /* The original conflict still contains the IDs. */
        }
      }
    }
  }
  const visible = turns.filter(
    (t) =>
      (scope === "all" ||
        keys(t).some((key) => {
          const n = picks.filter((set) => set.has(key)).length;
          return scope === "unused" ? n === 0 : n > 1;
        })) &&
      [t.label, "#" + t.id, ...t.files.map((f) => f.title)].some((v) =>
        v.toLowerCase().includes(filter.toLowerCase().trim()),
      ),
  );
  function cells(ids: string[], title: string) {
    return (
      <>
        {columns.map((c, i) => {
          const n = ids.filter((id) => picks[i].has(id)).length;
          const full = n === ids.length && n > 0;
          return (
            <td key={letter(i)} className={n ? "assigned" : ""}>
              <input
                type="checkbox"
                aria-label={title + " on " + letter(i)}
                checked={full}
                ref={(node) => {
                  if (node) node.indeterminate = n > 0 && !full;
                }}
                disabled={busy || !ids.length}
                onChange={() => {
                  const set = new Set(c.ids);
                  for (const key of ids)
                    if (full) set.delete(key);
                    else set.add(key);
                  modify(i, { ids: [...set], source: undefined });
                }}
              />
            </td>
          );
        })}
      </>
    );
  }
  return (
    <div className="planner" ref={top}>
      <div className="stages">
        {["Assign edits", "Review branches", "Created"].map((step, i) => {
          const active = result?.applied ? 2 : result ? 1 : 0;
          return (
            <span key={step} aria-current={i === active ? "step" : undefined}>
              <b>{i < active ? <Check /> : i + 1}</b>
              {step}
            </span>
          );
        })}
      </div>
      {result ? (
        <>
          {result.applied ? (
            <p className="success" role="status">
              <Check />
              Created {columns.length} local branches. Your checkout and
              selection are unchanged.
            </p>
          ) : (
            <p>
              Review each branch independently. Pickit will create all{" "}
              {columns.length} together. Git replay passed. Run your project
              tests separately.
            </p>
          )}
          {result.shared.length > 0 && (
            <details className="outside">
              <summary>
                {result.shared.length} shared{" "}
                {result.shared.length === 1 ? "block" : "blocks"}
              </summary>
              {result.shared.map((s) => (
                <p key={s.id}>
                  {s.id} · {s.branches.join(", ")}
                </p>
              ))}
            </details>
          )}
          {result.branches.map((branch, i) => (
            <div key={branch.branch} className="destination">
              <strong>
                <b>{letter(i)}</b>
                <GitBranch />
                {branch.branch}
              </strong>
              <p>
                {branch.commits.length}{" "}
                {branch.commits.length === 1 ? "commit" : "commits"} · Turns{" "}
                {[...new Set(branch.ids.map((k) => k.split(".")[0]))].join(
                  ", ",
                )}
              </p>
              <Summary value={branch} />
              {result.applied ? (
                <Receipt base={branch.base} tip={branch.tip} />
              ) : (
                <>
                  <details>
                    <summary>Review final diff</summary>
                    <Patch text={branch.net || "No net changes."} />
                  </details>
                  <details>
                    <summary>Review commits</summary>
                    <Patch text={branch.diff} />
                  </details>
                </>
              )}
            </div>
          ))}
        </>
      ) : (
        <>
          <p>
            Each column becomes a local branch from the same starting commit.
            Assign a turn to one or more branches. Unassigned edits stay in your
            checkout.
          </p>
          <div className="startRow">
            <label>
              Start from
              <select
                disabled={busy}
                value={onto}
                onChange={(e) => edit({ ...draft, onto: e.target.value })}
              >
                <option value="">Session base · {base.slice(0, 8)}</option>
                {branches.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="outline"
              disabled={busy || columns.length >= 24}
              onClick={() => {
                let n = columns.length;
                while (columns.some((c) => c.branch === fresh(n).branch)) n++;
                edit({ ...draft, columns: [...columns, fresh(n)] });
              }}
            >
              <Plus />
              Add branch
            </button>
          </div>
          <div className="destinations">
            {columns.map((c, i) => (
              <div key={letter(i)} className="destination">
                <div className="columnName">
                  <b>{letter(i)}</b>
                  <input
                    type="text"
                    disabled={busy}
                    value={c.branch}
                    placeholder="Branch name"
                    aria-label={"Branch " + letter(i)}
                    onChange={(e) => modify(i, { branch: e.target.value })}
                  />
                  {columns.length > 2 && (
                    <button
                      type="button"
                      title={"Remove branch " + letter(i)}
                      disabled={busy}
                      onClick={() =>
                        edit({
                          ...draft,
                          columns: columns.filter((_, j) => j !== i),
                        })
                      }
                    >
                      <X />
                    </button>
                  )}
                </div>
                <div className="chooseSource">
                  <select
                    aria-label={"Changes for " + letter(i)}
                    disabled={busy}
                    value={c.source ? "@" + c.source : ""}
                    onChange={(e) => {
                      const value = e.target.value;
                      const savedItem = saved.find(
                        (item) => "@" + item.name === value,
                      );
                      modify(i, {
                        ids:
                          savedItem?.ids ??
                          (value === "checked" ? selected : []),
                        source: savedItem?.name,
                      });
                    }}
                  >
                    <option value="" disabled>
                      {c.ids.length
                        ? c.ids.length + " selected"
                        : "Assign below"}
                    </option>
                    <option value="checked" disabled={!selected.length}>
                      Use checked edits ({selected.length})
                    </option>
                    {saved.map((item) => (
                      <option key={item.name} value={"@" + item.name}>
                        @{item.name}
                      </option>
                    ))}
                    <option value="clear">Clear column</option>
                  </select>
                  <label className="choice">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={c.squash !== undefined}
                      onChange={(e) =>
                        modify(i, { squash: e.target.checked ? "" : undefined })
                      }
                    />
                    Squash
                  </label>
                </div>
                {c.squash !== undefined && (
                  <input
                    type="text"
                    aria-label={"Commit subject " + letter(i)}
                    placeholder="One commit message"
                    maxLength={240}
                    disabled={busy}
                    value={c.squash}
                    onChange={(e) => modify(i, { squash: e.target.value })}
                  />
                )}
              </div>
            ))}
          </div>
          <div className="allocation">
            <div className="search">
              <Search />
              <input
                type="search"
                value={filter}
                placeholder="Filter turns"
                aria-label="Filter turns"
                onChange={(e) => search(e.target.value)}
              />
            </div>
            <select
              aria-label="Show turns"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="all">All turns</option>
              <option value="unused">With unassigned edits</option>
              <option value="shared">With shared edits</option>
            </select>
            <span>
              {counts.length - unused} of {counts.length} blocks assigned ·{" "}
              {shared} shared
            </span>
          </div>
          <div className="matrix">
            <table>
              <thead>
                <tr>
                  <th scope="col">Recorded turn</th>
                  {columns.map((c, i) => (
                    <th key={letter(i)} scope="col" title={c.branch}>
                      <b>{letter(i)}</b>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((t) => {
                  const ids = keys(t);
                  return [
                    <tr key={t.id}>
                      <th scope="row">
                        <button
                          type="button"
                          className="turnToggle"
                          aria-expanded={expanded.includes(t.id)}
                          disabled={!ids.length || busy}
                          onClick={async () => {
                            if (expanded.includes(t.id)) {
                              expand((old) => old.filter((k) => k !== t.id));
                              return;
                            }
                            try {
                              await readTurn(t.id);
                              expand((old) => [...new Set([...old, t.id])]);
                            } catch (e) {
                              warn(String(e));
                            }
                          }}
                        >
                          {expanded.includes(t.id) ? (
                            <ChevronDown />
                          ) : (
                            <ChevronRight />
                          )}
                          <span>#{t.id}</span> {t.label}
                        </button>
                      </th>
                      {cells(ids, "Turn " + t.id)}
                    </tr>,
                    ...(expanded.includes(t.id)
                      ? (files[t.id] ?? []).flatMap((file) => {
                          const fileIDs = file.hunks.map((h) => h.key);
                          return [
                            <tr
                              key={"file-" + fileIDs[0]}
                              className="matrixFile"
                            >
                              <th scope="row">
                                <FileCode2 />
                                {file.title}
                              </th>
                              {cells(fileIDs, file.title + " in turn " + t.id)}
                            </tr>,
                            ...file.hunks.map((h, j) => (
                              <tr key={h.key} className="matrixBlock">
                                <th scope="row">
                                  <details>
                                    <summary>
                                      Block {j + 1} · {h.key}
                                    </summary>
                                    <Patch text={h.text} />
                                  </details>
                                </th>
                                {fileIDs.length > 1 ? (
                                  cells([h.key], "Block " + h.key)
                                ) : (
                                  <td colSpan={columns.length}>Whole file</td>
                                )}
                              </tr>
                            )),
                          ];
                        })
                      : []),
                  ];
                })}
              </tbody>
            </table>
            {!visible.length && <p>No matching turns.</p>}
          </div>
          <p className="hint">
            Open a turn to assign files and blocks. A dash means only part of
            the turn is included. Editing a column leaves saved selections
            intact.
          </p>
        </>
      )}
      {message && (
        <p className="error" role="alert">
          {message}
        </p>
      )}
      {repair && (
        <div className="repair">
          <strong>
            Git replay passed for {columns[repair.column].branch} with these
            additional edits.
          </strong>
          {repair.patches.map((patch) => (
            <details key={patch.key}>
              <summary>
                {patch.key} · {patch.title}
              </summary>
              <Patch text={patch.text} />
            </details>
          ))}
          <button
            type="button"
            className="outline"
            disabled={busy}
            onClick={() => {
              modify(repair.column, {
                ids: [
                  ...new Set([...columns[repair.column].ids, ...repair.ids]),
                ],
                source: undefined,
              });
            }}
          >
            Include in {letter(repair.column)} only
          </button>
        </div>
      )}
      {(message.includes("Potential secrets") || allow) && !result && (
        <label className="choice">
          <input
            type="checkbox"
            checked={allow}
            disabled={busy}
            onChange={(e) => approve(e.target.checked)}
          />
          I reviewed the flagged files across all branches. Include them.
        </label>
      )}
      <div className="confirmAction">
        {result?.applied ? (
          <button type="button" className="primary" onClick={close}>
            Done
          </button>
        ) : (
          <>
            {result ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  show(undefined);
                  approve(false);
                }}
              >
                <ChevronLeft />
                Edit plan
              </button>
            ) : (
              <span>
                {ready
                  ? "Your current files stay untouched."
                  : "Name each branch and assign edits to every column."}
              </span>
            )}
            <button
              type="button"
              className="primary"
              disabled={busy || !ready}
              onClick={submit}
            >
              {result ? <GitFork /> : <ShieldCheck />}
              {busy
                ? "Working…"
                : result
                  ? "Create " + columns.length + " branches"
                  : "Preview branches"}
              <ArrowRight />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
