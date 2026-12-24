import React, { useRef, useState, useEffect } from "react";
import { ChevronRight, X } from "lucide-react";
type Hunk = { text: string };
export function stats(hunks: Hunk[]) {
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
export function Diff({ text, unified }: { text: string; unified: boolean }) {
  const [expanded, setExpanded] = useState(false);
  if (!expanded && (text.length > 50000 || text.split("\n", 402).length > 400))
    return (
      <button type="button" onClick={() => setExpanded(true)}>
        <ChevronRight />
        Show large diff ({text.length.toLocaleString()} characters)
      </button>
    );
  const lines = text.split("\n");
  const match = lines[0].match(/^@@ -(\d+).*?\+(\d+)/);
  if (!match) return <pre>{text}</pre>;
  let left = Number(match[1]),
    right = Number(match[2]);
  if (unified)
    return (
      <pre className="unified">
        {lines.slice(1).map((line, index) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: The line number is stable within an immutable diff.
            key={line + "-" + index}
            className={
              line.startsWith("+")
                ? "plus"
                : line.startsWith("-")
                  ? "minus"
                  : ""
            }
          >
            {line}
            {"\n"}
          </span>
        ))}
      </pre>
    );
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
    ref.current?.showModal();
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
