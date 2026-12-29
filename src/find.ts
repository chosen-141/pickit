import type { Session } from "./session.js";

type Query = {
  text: string;
  path?: string;
  side?: "both" | "added" | "removed";
  exactCase?: boolean;
};
export type Match = {
  turn: number;
  file: string;
  key: string;
  sign: string;
  line: number;
  snippet: string;
  hits: number;
};
type Cursor = { turn: number; skip: number };

// One result per selectable block. Skip context, binary content and patch headers.
function* matches(s: Session, turn: number, query: Query) {
  const fold = (value: string) =>
    query.exactCase ? value : value.toLowerCase();
  const needle = fold(query.text);
  const path = fold(query.path ?? "");
  for (const file of s.details(turn - 1)) {
    if (!fold(file.title).includes(path)) continue;
    for (const { key, text } of file.hunks) {
      if (!text.startsWith("@@ ")) continue;
      let before = 0,
        after = 0;
      let result: Match | undefined;
      for (const row of text.split("\n")) {
        const header = row.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
        if (header) {
          before = Number(header[1]);
          after = Number(header[2]);
          continue;
        }
        const sign = row[0];
        if (sign === " ") {
          before++;
          after++;
          continue;
        }
        if (sign !== "+" && sign !== "-") continue;
        const line = sign === "+" ? after++ : before++;
        if (
          (query.side === "added" && sign === "-") ||
          (query.side === "removed" && sign === "+")
        )
          continue;
        const source = row.slice(1);
        const index = fold(source).indexOf(needle);
        if (index === -1) continue;
        if (result) {
          result.hits++;
          continue;
        }
        const start = Math.max(0, index - 42);
        const end = index + needle.length + 90;
        const snippet =
          (start ? "…" : "") +
          source.slice(start, end) +
          (end < source.length ? "…" : "");
        result = { turn, file: file.title, key, sign, line, snippet, hits: 1 };
      }
      if (result) yield result;
    }
  }
}

export function findPage(
  s: Session,
  query: Query,
  cursor: Cursor = { turn: 1, skip: 0 },
) {
  if (
    !query ||
    typeof query.text !== "string" ||
    !query.text.trim() ||
    query.text.length > 256 ||
    /[\r\n\0]/.test(query.text) ||
    (query.path !== undefined && typeof query.path !== "string") ||
    !["both", "added", "removed"].includes(query.side ?? "both")
  )
    throw Error("Enter a search phrase of 1–256 characters on one line.");
  if (
    !cursor ||
    !Number.isSafeInteger(cursor.turn) ||
    cursor.turn < 1 ||
    !Number.isSafeInteger(cursor.skip) ||
    cursor.skip < 0
  )
    throw Error("Invalid search position.");
  const count = s.state.turns.length;
  const results: Match[] = [];
  let turn = cursor.turn;
  // Release the dashboard lock between pages so recording can continue.
  for (; turn <= count && turn < cursor.turn + 12; turn++) {
    let skip = 0;
    for (const match of matches(s, turn, query)) {
      if (turn === cursor.turn && skip < cursor.skip) {
        skip++;
        continue;
      }
      if (results.length === 100) return { results, next: { turn, skip } };
      results.push(match);
      skip++;
    }
  }
  return { results, next: turn <= count ? { turn, skip: 0 } : undefined };
}
export function findCli(s: Session, args: string[]) {
  const [text, ...flags] = args;
  const query: Query = { text };
  let json = false,
    ids = false;
  for (let i = 0; i < flags.length; i++) {
    const flag = flags[i];
    if (flag === "--json") json = true;
    else if (flag === "--ids") ids = true;
    else if (flag === "--case-sensitive") query.exactCase = true;
    else if (
      flag === "--path" &&
      flags[i + 1] &&
      !flags[i + 1].startsWith("--")
    )
      query.path = flags[++i];
    else if ((flag === "--added" || flag === "--removed") && !query.side)
      query.side = flag === "--added" ? "added" : "removed";
    else
      throw Error(
        "Use pickit find TEXT [--path PATH] [--added | --removed] [--case-sensitive] [--json | --ids]",
      );
  }
  if (ids && json) throw Error("Choose either --ids or --json.");
  let cursor: Cursor | undefined;
  const matches: Match[] = [];
  do {
    const page = findPage(s, query, cursor);
    cursor = page.next;
    matches.push(...page.results);
  } while (cursor);
  if (ids) return console.log(matches.map((m) => m.key).join(","));
  if (json) return console.log(JSON.stringify(matches));
  if (!matches.length) return console.log("No matching changes.");
  for (const m of matches)
    console.log(
      m.key,
      m.sign,
      JSON.stringify(m.file) + ":" + m.line,
      JSON.stringify(m.snippet),
      m.hits > 1 ? "(" + m.hits + " lines)" : "",
    );
}
