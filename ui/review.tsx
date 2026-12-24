import React, { useRef, useState, useEffect } from "react";
import { ChevronRight, X } from "lucide-react";
type Hunk = { text?: string; added?: number; removed?: number };
export function stats(hunks: Hunk[]) {
  const additions = hunks.reduce(
    (n, h) => n + (h.added ?? h.text?.match(/^\+/gm)?.length ?? 0),
    0,
  );
  const deletions = hunks.reduce(
    (n, h) => n + (h.removed ?? h.text?.match(/^-/gm)?.length ?? 0),
    0,
  );
  return (
    <span className="stats">
      <b>+{additions}</b> <em>−{deletions}</em>
    </span>
  );
}
export function Patch({ text }: { text: string }) {
  const [full, expand] = useState(false);
  // Hide Git blob IDs in the on-screen preview. Downloads retain the full patch.
  const lines = text
    .split("\n")
    .filter(
      (line) =>
        !/^index [a-f0-9]{7,64}\.\.[a-f0-9]{7,64}(?: \d{6})?$/.test(line),
    );
  return (
    <pre className="unified preview">
      {(full ? lines : lines.slice(0, 500)).map((line, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: Patch lines have fixed positions within a preview.
          key={i}
          className={
            line.startsWith("+")
              ? "plus"
              : line.startsWith("-")
                ? "minus"
                : line.startsWith("@@")
                  ? "range"
                  : line.startsWith("diff --git")
                    ? "path"
                    : ""
          }
        >
          {line}
          {"\n"}
        </span>
      ))}
      {!full && lines.length > 500 && (
        <button type="button" onClick={() => expand(true)}>
          Show {lines.length - 500} more lines
        </button>
      )}
    </pre>
  );
}
// Compare the shared prefix and suffix by code point so emoji never split.
function lineContent(text: string, other?: string) {
  if (
    other === undefined ||
    text === other ||
    text.length > 4000 ||
    other.length > 4000
  )
    return text;
  const a = Array.from(text),
    b = Array.from(other);
  let start = 0,
    end = 0;
  while (start < a.length && a[start] === b[start]) start++;
  while (
    end < Math.min(a.length, b.length) - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  if (start + end < 3) return text;
  return (
    <>
      {a.slice(0, start).join("")}
      <mark>{a.slice(start, a.length - end).join("")}</mark>
      {a.slice(a.length - end).join("")}
    </>
  );
}
export function Diff({ text, unified }: { text: string; unified: boolean }) {
  const [expanded, expand] = useState(false);
  if (!expanded && (text.length > 50000 || text.split("\n", 402).length > 400))
    return (
      <button type="button" onClick={() => expand(true)}>
        <ChevronRight />
        Show large diff ({text.length.toLocaleString()} characters)
      </button>
    );
  const lines = text.split("\n");
  const match = lines[0].match(/^@@ -(\d+).*?\+(\d+)/);
  if (!match) return <pre>{text}</pre>;
  let left = Number(match[1]),
    right = Number(match[2]);
  const rows: React.ReactNode[] = [];
  function cell(
    line: string | undefined,
    kind: string,
    n: number | undefined,
    other?: string,
    second?: number,
  ) {
    return (
      <code className={line === undefined ? "blank" : kind}>
        <span className="num">{n}</span>
        {unified && <span className="num">{second}</span>}
        <span className="sign">
          {line === undefined
            ? ""
            : kind === "plus"
              ? "+"
              : kind === "minus"
                ? "−"
                : ""}
        </span>
        <span className="source">
          {line !== undefined && lineContent(line, other)}
        </span>
      </code>
    );
  }
  for (let i = 1; i < lines.length;) {
    const removed: string[] = [],
      added: string[] = [];
    while (lines[i]?.startsWith("-")) removed.push(lines[i++].slice(1));
    while (lines[i]?.startsWith("+")) added.push(lines[i++].slice(1));
    if (!removed.length && !added.length) {
      const line = lines[i++];
      if (!line) continue;
      if (line.startsWith("\\")) {
        rows.push(<small key={i}>{line}</small>);
        continue;
      }
      const context = line.slice(1);
      rows.push(
        <div className="line" key={i}>
          {unified ? (
            cell(context, "", left++, undefined, right++)
          ) : (
            <>
              {cell(context, "", left++)}
              {cell(context, "", right++)}
            </>
          )}
        </div>,
      );
    } else if (unified) {
      for (const [j, line] of removed.entries())
        rows.push(
          <div className="line" key={"old" + left}>
            {cell(line, "minus", left++, added[j])}
          </div>,
        );
      for (const [j, line] of added.entries())
        rows.push(
          <div className="line" key={"new" + right}>
            {cell(line, "plus", undefined, removed[j], right++)}
          </div>,
        );
    } else {
      for (let j = 0; j < Math.max(removed.length, added.length); j++) {
        rows.push(
          <div className="line" key={i + "-" + j}>
            {cell(
              removed[j],
              "minus",
              j < removed.length ? left++ : undefined,
              added[j],
            )}
            {cell(
              added[j],
              "plus",
              j < added.length ? right++ : undefined,
              removed[j],
            )}
          </div>,
        );
      }
    }
  }
  return (
    <div className={unified ? "code unifiedCode" : "code splitCode"}>
      {rows}
    </div>
  );
}
export function Modal({
  title,
  busy,
  close,
  children,
}: {
  title: string;
  busy: boolean;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="heading">
        {title}
        <div className="spacer" />
        <button type="button" title="Close" disabled={busy} onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}

// The focused turn is already in memory. No source or search text leaves the tab.
export function FindChange({
  files,
  box,
  jump,
}: {
  files: { title: string; hunks: { key: string; text: string }[] }[];
  box: (ids: string[], label: string) => React.ReactNode;
  jump: (key: string) => void;
}) {
  const [query, search] = useState("");
  const [limit, show] = useState(50);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const needle = query.trim().toLowerCase();
  const results = React.useMemo(
    () =>
      files.flatMap((file) => {
        const pathMatch = file.title.toLowerCase().includes(needle);
        return file.hunks.flatMap((h, i) => {
          // Include one result per selectable block, even for repeated matches.
          let sample = "";
          if (needle) {
            const lines = h.text.split("\n");
            sample =
              lines.find(
                (line) =>
                  (line.startsWith("+") || line.startsWith("-")) &&
                  line.toLowerCase().includes(needle),
              ) ?? "";
            if (!pathMatch && !sample) return [];
          }
          const pos = sample.toLowerCase().indexOf(needle);
          const start = Math.max(0, pos - 40);
          return [
            {
              id: h.key,
              path: file.title,
              index: i + 1,
              sample: sample && (
                <>
                  {start > 0 ? "…" : ""}
                  {sample.slice(start, pos)}
                  <mark>{sample.slice(pos, pos + needle.length)}</mark>
                  {sample.slice(pos + needle.length, pos + needle.length + 90)}
                  {sample.length > pos + needle.length + 90 ? "…" : ""}
                </>
              ),
            },
          ];
        });
      }),
    [files, needle],
  );
  return (
    <>
      <label>
        Search file paths and added or removed lines
        <input
          ref={input}
          type="text"
          placeholder="File name or code"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            show(50);
          }}
        />
      </label>
      <p role="status">
        {results.length === 0
          ? "No matching blocks. Try a shorter phrase."
          : results.length +
            " " +
            (results.length === 1 ? "block" : "blocks") +
            " · Check a box to select the whole block, or open it to see the surrounding code."}
      </p>
      {results.slice(0, limit).map(({ id, path, index, sample }) => (
        <div key={id} className="found">
          {box([id], "Select block " + id)}
          <button type="button" onClick={() => jump(id)}>
            <span>
              {path} · Block {index}
            </span>
            {sample && <code>{sample}</code>}
          </button>
          <ChevronRight aria-hidden="true" />
        </div>
      ))}
      {results.length > limit && (
        <button
          type="button"
          className="outline"
          onClick={() => show(limit + 50)}
        >
          Show more blocks
        </button>
      )}
    </>
  );
}
