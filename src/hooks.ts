import {
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";

const paths = {
  claude: ".claude/settings.local.json",
  codex: ".codex/hooks.json",
};
const events = ["UserPromptSubmit", "Stop"] as const;
const usage = "Usage: pickit hooks install|remove|status claude|codex";
function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function read(path: string) {
  const parent = lstatSync(dirname(path), { throwIfNoEntry: false });
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if ((parent && !parent.isDirectory()) || (stat && !stat.isFile()))
    throw Error("Refusing linked or non-regular hook settings: " + path);
  return stat ? readFileSync(path, "utf8") : undefined;
}

export function hooks(dir: string, args: string[]) {
  const [action, agent] = args;
  if (
    args.length !== 2 ||
    !["install", "remove", "status"].includes(action) ||
    (agent !== "claude" && agent !== "codex")
  )
    throw Error(usage);
  const path = paths[agent];
  const original = read(path);
  let config: unknown;
  try {
    config = JSON.parse(original ?? "{}");
  } catch {
    throw Error("Invalid JSON in " + path + ". Settings unchanged.");
  }
  if (!object(config) || (config.hooks !== undefined && !object(config.hooks)))
    throw Error("Invalid hook settings in " + path);
  config.hooks ??= {};
  const groups = config.hooks as Record<string, unknown>;
  const command = "pickit hook --managed " + agent;
  const entry = { hooks: [{ type: "command", command }] };
  let present = 0;
  for (const event of events) {
    const rows = groups[event] === undefined ? [] : groups[event];
    if (
      !Array.isArray(rows) ||
      !rows.every((row) => object(row) && Array.isArray(row.hooks))
    )
      throw Error("Invalid " + event + " in " + path);
    const owned = rows.findIndex((row) => isDeepStrictEqual(row, entry));
    if (owned >= 0) present++;
    if (action === "install" && owned < 0) {
      if (
        rows.some((row) =>
          row.hooks.some(
            (h: unknown) =>
              object(h) &&
              typeof h.command === "string" &&
              /\bpickit\s+hook\b/.test(h.command),
          ),
        )
      )
        throw Error(
          "Existing Pickit handler. Review " +
            path +
            " to avoid duplicate recording.",
        );
      groups[event] = [...rows, entry];
    }
    if (action === "remove" && owned >= 0) {
      rows.splice(owned, 1);
      if (!rows.length) delete groups[event];
    }
  }
  if (action === "status" || present === (action === "install" ? 2 : 0))
    return console.log(path, present + "/2 managed hooks configured.");
  const backup = join(dir, agent + "-" + randomUUID() + ".json");
  if (original !== undefined) {
    writeFileSync(backup, original, { flag: "wx", mode: 0o600 });
    console.log("Settings backup:", backup);
  }
  mkdirSync(dirname(path), { recursive: true });
  const tmp = path + "." + randomUUID();
  writeFileSync(tmp, JSON.stringify(config, null, 2) + "\n", {
    flag: "wx",
    mode: 0o600,
  });
  try {
    if (read(path) !== original)
      throw Error("Settings changed during setup. Try again.");
    renameSync(tmp, path);
  } catch (error) {
    unlinkSync(tmp);
    throw error;
  }
  console.log(
    path,
    action === "install"
      ? "Ready for review. Restart the assistant, approve hooks and verify with pickit history. Keep pickit on PATH."
      : "Managed hooks removed. Restart the assistant.",
  );
}
