import { useEffect, useState, type ReactNode } from "react";
import { FileCode2, Search, ArrowUpRight } from "lucide-react";
import type { Turn } from "./main.js";

type Match = {
  turn: number;
  file: string;
  key: string;
  sign: string;
  line: number;
  snippet: string;
  hits: number;
};
type Page = { results: Match[]; next?: { turn: number; skip: number } };

export function CodeSearch({
  query,
  revision,
  turns,
  request,
  box,
  jump,
  current,
}: {
  query: string;
  revision: string;
  turns: Turn[];
  request: (body: object) => Promise<Page>;
  box: (keys: string[], label: string) => ReactNode;
  jump: (match: Match) => void;
  current: number;
}) {
  const [side, filter] = useState("both"),
    [exactCase, toggle] = useState(false),
    [path, scope] = useState("");
  const [found, show] = useState<Match[]>([]),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [pageSize, limit] = useState({ key: "", size: 500 });
  const [partial, stop] = useState(false);
  const key = JSON.stringify([side, exactCase, query, path]);
  const more = key === pageSize.key ? pageSize.size : 500;
  useEffect(() => {
    let cancelled = false;
    show([]);
    warn("");
    stop(false);
    wait(!!query.trim());
    if (!query.trim()) return;
    const id = setTimeout(async () => {
      try {
        const results: Match[] = [];
        let cursor: Page["next"];
        do {
          const page = await request({
            action: "find",
            revision,
            query: { text: query, side, path, exactCase },
            cursor,
          });
          if (cancelled) return;
          results.push(...page.results);
          cursor = page.next;
          if (results.length >= more && cursor) {
            stop(true);
            break;
          }
          show([...results]);
        } while (cursor);
        show(results);
      } catch (e) {
        if (!cancelled) warn(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) wait(false);
      }
    }, 240);
    return () => {
      clearTimeout(id);
      cancelled = true;
    };
  }, [query, revision, side, exactCase, path, request, more]);
  const rows = new Map<number, Match[]>();
  for (const m of found) {
    const list = rows.get(m.turn) ?? [];
    list.push(m);
    rows.set(m.turn, list);
  }
  function snippet(line: string) {
    const index = exactCase
      ? line.indexOf(query)
      : line.toLowerCase().indexOf(query.toLowerCase());
    if (index < 0) return line;
    return (
      <>
        {line.slice(0, index)}
        <mark>{line.slice(index, index + query.length)}</mark>
        {line.slice(index + query.length)}
      </>
    );
  }
  return (
    <>
      <div className="findOptions">
        <div className="modes">
          {["both", "added", "removed"].map((s, i) => (
            <button
              type="button"
              key={s}
              aria-pressed={side === s}
              onClick={() => filter(s)}
            >
              {["All", "Added", "Removed"][i]}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={exactCase}
          title="Match case"
          aria-label="Match case"
          onClick={() => toggle(!exactCase)}
        >
          Aa
        </button>
      </div>
      <div className="search scope">
        <FileCode2 />
        <input
          aria-label="Filter code by path"
          placeholder="Filter by path (optional)"
          value={path}
          onChange={(e) => scope(e.target.value)}
        />
      </div>
      <div className="filters">
        {!!found.length &&
          !busy &&
          !error &&
          box(
            found.map((m) => m.key),
            "Select displayed blocks",
          )}
        <small role="status">
          {error
            ? "Search paused"
            : busy
              ? "Searching…"
              : query.trim()
                ? found.length +
                  " " +
                  (found.length === 1 ? "block" : "blocks") +
                  " in " +
                  rows.size +
                  " " +
                  (rows.size === 1 ? "turn" : "turns")
                : "All " + turns.length + " recorded turns"}
        </small>
      </div>
      <div className="turnList codeHits">
        {!query.trim() ? (
          <div className="instructions">
            <Search />
            <strong>Find when code changed</strong>
            <p>
              Search added and removed lines across the session. Open a result
              to read it, or check the whole block.
            </p>
          </div>
        ) : error ? (
          <p role="alert">{error}</p>
        ) : !busy && !found.length ? (
          <p>
            No changed lines found. Check the path and case filters or try a
            shorter phrase.
          </p>
        ) : null}
        {[...rows].map(([id, hits]) => (
          <div
            className={"hitGroup" + (id === current ? " focused" : "")}
            key={id}
          >
            <strong>
              #{id} · {turns[id - 1]?.label}
            </strong>
            {hits.map((m) => (
              <div className="hit" key={m.key}>
                {box([m.key], "Select match " + m.key)}
                <button type="button" onClick={() => jump(m)}>
                  <span>
                    {m.file} · {m.line}
                    <ArrowUpRight />
                  </span>
                  <code className={m.sign === "+" ? "plus" : "minus"}>
                    {m.sign} {snippet(m.snippet)}
                  </code>
                  {m.hits > 1 && (
                    <small>{m.hits} matching lines in this block</small>
                  )}
                </button>
              </div>
            ))}
          </div>
        ))}
        {partial && (
          <button
            type="button"
            className="outline"
            onClick={() => limit({ key, size: more + 500 })}
          >
            Search more blocks
          </button>
        )}
      </div>
    </>
  );
}
