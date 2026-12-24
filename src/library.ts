import {
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { join } from "node:path";

function valid(name: string) {
  if (typeof name !== "string" || !/^[a-z0-9][a-z0-9_-]{0,47}$/.test(name))
    throw Error(
      "Use a short session name with lowercase letters, digits, - or _.",
    );
  return name;
}
export function current(dir: string) {
  const path = join(dir, "current");
  return existsSync(path) ? valid(readFileSync(path, "utf8")) : "default";
}
export function metadata(dir: string, name: string) {
  return join(
    dir,
    name === "default" ? "session.json" : "session-" + valid(name) + ".json",
  );
}
export function sessions(dir: string) {
  return readdirSync(dir)
    .filter((f) => /^session(-[a-z0-9_-]+)?\.json$/.test(f))
    .map((f) => (f === "session.json" ? "default" : f.slice(8, -5)))
    .sort();
}
export function activate(dir: string, name: string) {
  const path = join(dir, "current");
  if (!existsSync(metadata(dir, name)))
    throw Error("Unknown session. Try pickit sessions.");
  writeFileSync(path + ".tmp", valid(name), { mode: 0o600 });
  renameSync(path + ".tmp", path);
}

export function expandSelection(value: string, count: number) {
  const entries = new Set<string>();
  for (const item of value.split(",")) {
    const range = item.match(/^([1-9]\d*)-([1-9]\d*)$/);
    if (range) {
      const start = Number(range[1]),
        end = Number(range[2]);
      if (start > end || end > count)
        throw Error("Range must be ascending and within the timeline");
      for (let i = start; i <= end; i++) entries.add(String(i));
    } else {
      if (!/^[1-9]\d*(\.[1-9]\d*){0,2}$/.test(item))
        throw Error("Use turn, file, hunk or range IDs, e.g. 1,2.1,3.2.1,5-7");
      entries.add(item);
    }
  }
  return [...entries].filter((k) => {
    const [turn, file, hunk] = k.split(".");
    return !(
      (file && entries.has(turn)) ||
      (hunk && entries.has(turn + "." + file))
    );
  });
}
