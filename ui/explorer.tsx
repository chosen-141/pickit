import {
  ChevronRight,
  FileCode2,
  GitCommitHorizontal,
  Bookmark,
  Trash2,
} from "lucide-react";
import type { ReactNode } from "react";
import { stats } from "./review.js";

type Entry = {
  id: number;
  label: string;
  files: {
    title: string;
    hunks: { key: string; added?: number; removed?: number }[];
  }[];
};
export function Explorer({
  turns,
  query,
  chosen,
  only,
  box,
  visit,
}: {
  turns: Entry[];
  query: string;
  chosen: Set<string>;
  only: boolean;
  box: (keys: string[], label: string) => ReactNode;
  visit: (id: number, path: string) => void;
}) {
  const byFile = new Map<
    string,
    {
      id: number;
      label: string;
      keys: string[];
      hunks: Entry["files"][number]["hunks"];
    }[]
  >();
  for (const t of turns)
    for (const f of t.files) {
      if (!f.title.toLowerCase().includes(query.trim().toLowerCase())) continue;
      const keys = f.hunks.map((h) => h.key);
      if (only && !keys.some((k) => chosen.has(k))) continue;
      const rows = byFile.get(f.title) ?? [];
      rows.push({ id: t.id, label: t.label, keys, hunks: f.hunks });
      byFile.set(f.title, rows);
    }
  if (!byFile.size) return <p>No matching files.</p>;
  const ids = [...byFile.values()].flat().flatMap((row) => row.keys);
  return (
    <div className="explorer">
      <div className="filters">
        {box(ids, "Select visible files")}
        <small>
          {byFile.size} {byFile.size === 1 ? "file" : "files"}
        </small>
      </div>
      {[...byFile]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([path, rows]) => (
          <div className="pathGroup" key={path}>
            <div className="pathLabel">
              {box(
                rows.flatMap((row) => row.keys),
                "All changes to " + path,
              )}
              <FileCode2 />
              {path}
            </div>
            {rows.map((row) => (
              <div className="pathRow" key={row.id}>
                {box(row.keys, "Turn " + row.id + " in " + path)}
                <button type="button" onClick={() => visit(row.id, path)}>
                  <small>#{row.id}</small>
                  <span>{row.label}</span>
                  {stats(row.hunks)}
                  <ChevronRight />
                </button>
              </div>
            ))}
          </div>
        ))}
    </div>
  );
}
export type Saved = { name: string; ids: string[] };
export function Selections({
  saved,
  count,
  submit,
  busy,
}: {
  saved: Saved[];
  count: number;
  submit: (action: string, name: string) => void;
  busy: boolean;
}) {
  return (
    <>
      <p>
        Keep a selection in this session and reuse it from the CLI with @name.
        Loading replaces your current selection.
      </p>
      {saved.map((item) => (
        <div className="saved" key={item.name}>
          <button
            type="button"
            disabled={busy}
            onClick={() => submit("load", item.name)}
          >
            <Bookmark />@{item.name}
            <small>{item.ids.length} selected</small>
          </button>
          <button
            type="button"
            title={"Forget " + item.name}
            disabled={busy}
            onClick={() => {
              if (
                window.confirm(
                  "Remove @" +
                    item.name +
                    "? The recorded turns will stay available.",
                )
              )
                submit("forget", item.name);
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
      {!count ? (
        <p>Choose changes in Timeline or Files to save a new selection.</p>
      ) : (
        <form
          className="newSet"
          onSubmit={(e) => {
            e.preventDefault();
            submit("save", String(new FormData(e.currentTarget).get("name")));
          }}
        >
          <label>
            Selection name
            <input
              type="text"
              name="name"
              placeholder="e.g. search-fix"
              required
              pattern="[a-z0-9][a-z0-9_\-]*"
              maxLength={48}
            />
          </label>
          <button className="primary" disabled={busy} type="submit">
            Save selection
          </button>
        </form>
      )}
    </>
  );
}
export type Preview = {
  stat: string;
  diff: string;
  net: string;
  commits: string[];
  token: string;
  files: { title: string; status: string }[];
  merged: number[];
  base: string;
};
export function Summary({ value }: { value: Preview }) {
  return (
    <div className="resultSummary">
      <div className="base">
        <GitCommitHorizontal />
        Base {value.base.slice(0, 8)} · {value.stat || "No net changes"}
      </div>
      {value.merged.length > 0 && (
        <p className="guide">
          Three-way replay on turns {value.merged.join(", ")}. Review the merged
          lines before applying.
        </p>
      )}
      {value.files.map((f) => (
        <div key={f.title}>
          <span className={f.status}>{f.status}</span> {f.title}
        </div>
      ))}
    </div>
  );
}
