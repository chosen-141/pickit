#!/usr/bin/env node
import { mkdirSync, rmdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { setup, git } from "./git.js";
import { options } from "./options.js";
import { spawnSync } from "node:child_process";
import { demo } from "./demo.js";
import { sessions } from "./library.js";
import { ReplayConflict } from "./replay.js";
import { findPage, findCli } from "./find.js";
import { split, splitOptions, SplitConflict } from "./split.js";
import { snapshotCli, capture, compare, readVersion } from "./snapshots.js";
import { traceCli } from "./trace.js";
import { hooks } from "./hooks.js";
import { Session } from "./session.js";

const [cmd = "dashboard", ...args] = process.argv.slice(2);
function main() {
  if (["--version", "-v"].includes(cmd))
    return console.log(
      JSON.parse(
        readFileSync(new URL("../package.json", import.meta.url), "utf8"),
      ).version,
    );
  if (["help", "--help", "-h"].includes(cmd) || args[0] === "--help")
    return console.log(`Pickit · Turn individual AI prompts into separate Git commits

Try it       pickit demo [--trace]            Disposable repository
Review       pickit                           Local dashboard
Record       pickit init
             pickit start "Describe the turn"
             pickit peek | checkpoint | cancel
             pickit run "Label" -- command [args...]
Existing     pickit capture [--staged] [--apply] [--expect TOKEN]
Time travel  pickit compare FROM TO [--json]   Points are base, before:N or N
             pickit copy POINT PATH --output NEW_FILE
Diagnose     pickit trace --test "npm test" [--from N] [--to N] [--json | --verbose]
             pickit trace [--json]             Read the saved result
             pickit trace --clear
Organize     pickit label 2 "A clearer turn name"
Search       pickit find TEXT [--path PATH] [--added | --removed] [--case-sensitive] [--json | --ids]
Inspect      pickit status | history [--json] | diff [turn] [--before] | doctor
Sessions     pickit sessions | new NAME | use NAME
Selections   pickit save NAME 1,3-5 | saved | forget NAME
Verify       pickit check @NAME [--onto main] [--test "npm test"]
Extract      pickit extract 1,3-5 --branch topic [--onto main] [--squash "Subject"] [--test "npm test"]
Split        pickit split feature/search=1,3 feature/keys=2 [--onto main] [--test "npm test"] [--apply]
Export       pickit export 1.2,3.1.2 --output changes.patch
Recover      pickit undo 2 | restore BACKUP_NUMBER
Automate     pickit hooks install|status|remove claude|codex
Interrupted  pickit recover [--apply --expect TOKEN]
Integrate    pickit hook [--include-prompt] < event.json

Select a turn, turn.file, turn.file.hunk or inclusive range.
Extract (alias commit), split, undo and restore preview first. Add --apply to execute. Use --expect TOKEN to require the same preview.
Use --json for machine-readable results and --allow-sensitive only after review.`);
  const cwd = process.cwd();
  if (cmd === "demo") console.log("Demo repository:", demo());
  const dir = setup();
  function locked<T>(fn: (s: Session) => T) {
    const lock = join(dir, "lock");
    const until = Date.now() + (cmd === "hook" ? 3000 : 0);
    for (;;) {
      try {
        mkdirSync(lock);
        break;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
        if (Date.now() >= until) throw Error("Pickit is busy. Check " + lock);
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 75);
      }
    }
    try {
      return fn(
        new Session(
          dir,
          (cmd === "hooks" && args[0] === "install") ||
            ["init", "dashboard", "new", "start", "run", "capture"].includes(
              cmd,
            ),
        ),
      );
    } finally {
      rmdirSync(lock);
    }
  }
  if (cmd === "hook") {
    if (
      args.length &&
      !(args.length === 1 && args[0] === "--include-prompt") &&
      !(
        args.length === 2 &&
        args[0] === "--managed" &&
        ["codex", "claude"].includes(args[1])
      )
    )
      throw Error("Invalid hook options");

    // Read the complete event before taking the worktree lock. Never echo
    // parser diagnostics containing fragments of a private prompt.
    let event: Parameters<Session["hook"]>[0];
    try {
      event = JSON.parse(readFileSync(0, "utf8"));
    } catch {
      throw Error("Invalid hook JSON on stdin.");
    }
    if (!(args[1] && event?.agent_id))
      locked((s) => s.hook(event, args.includes("--include-prompt"), args[1]));
    // Codex Stop expects a JSON response. An empty object permits stopping.
    if (event?.hook_event_name === "Stop") console.log("{}");
    return;
  }
  if (cmd === "trace") return traceCli(locked, args);
  if (cmd === "demo" && args.includes("--trace"))
    traceCli(locked, ["--test", "node check.mjs"]);
  if (cmd === "run") {
    const [label, separator, command, ...argv] = args;
    if (separator !== "--" || !command)
      throw Error('Usage: pickit run "Label" -- command [args...]');
    const marker = locked((s) => {
      s.start(label);
      return JSON.stringify(s.state.active);
    });
    const result = spawnSync(command, argv, { cwd, stdio: "inherit" });
    locked((s) => {
      if (JSON.stringify(s.state.active) !== marker)
        throw Error("Marker changed while running. Inspect pickit history.");
      s.checkpoint();
      console.error("Saved turn", s.state.turns.length);
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
    return;
  }
  if (cmd === "dashboard" || cmd === "demo") {
    locked(() => {});
    const cache = new Map<string, ReturnType<Session["summary"]>>();
    const gaps = new Map<string, string[]>();
    const secret = randomBytes(32).toString("hex");
    let host = "";
    const server = createServer(async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      try {
        if (req.headers.host !== host) throw Error("Invalid host");
        if (req.method === "GET") {
          if (req.url === "/favicon.svg") {
            res.setHeader("Content-Type", "image/svg+xml");
            return res.end(
              readFileSync(new URL("../assets/pickit.svg", import.meta.url)),
            );
          }
          const path = req.url === "/" ? "/index.html" : req.url || "";
          if (!/^\/(index\.html|assets\/[\w-]+\.(js|css|woff2))$/.test(path))
            throw Error("Not found");
          res.setHeader(
            "Content-Type",
            path.endsWith(".woff2")
              ? "font/woff2"
              : path.endsWith(".js")
                ? "text/javascript"
                : path.endsWith(".css")
                  ? "text/css"
                  : "text/html",
          );
          return res.end(
            readFileSync(new URL("./web" + path, import.meta.url)),
          );
        }
        if (
          req.method !== "POST" ||
          req.url !== "/api" ||
          req.headers.authorization !== "Bearer " + secret ||
          req.headers.origin !== "http://" + host
        )
          throw Error("Unauthorized");
        let body = "";
        req.setEncoding("utf8");
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1000000) throw Error("Request too large");
        }
        const {
          action,
          query,
          cursor,
          source,
          from,
          to,
          path,
          destinations,
          selection,
          branch,
          token,
          revision,
          label,
          messages,
          squash,
          allowSensitive,
          onto,
        } = JSON.parse(body);
        if (
          token !== undefined &&
          (!/^[0-9a-f]{64}$/.test(token) || typeof token !== "string")
        )
          throw Error("Invalid preview");
        const data = locked((s) => {
          if (action === "history")
            return revision === s.revision()
              ? { unchanged: true }
              : { ...s.history(cache, gaps), demo: cmd === "demo" };
          if (revision !== s.revision())
            throw Error("Session changed. Refresh before continuing.");
          switch (action) {
            case "capture":
              return capture(s, source, token);
            case "compare":
              return compare(s, from, to);
            case "copy":
              return {
                bytes: readVersion(s, from, path, true).toString("base64"),
              };
            case "find":
              return findPage(s, query, cursor);
            case "split":
              return split(s, { destinations, onto, allowSensitive }, token);
            case "suggestion": {
              if (!Array.isArray(selection) || selection.length > 1000)
                throw Error("Invalid selection.");
              const ids = new Set(
                selection.map((k) => Number(k.split(".")[0])),
              );
              return [...ids].flatMap((i) =>
                s
                  .details(i - 1)
                  .flatMap((f) =>
                    f.hunks.filter((h) => selection.includes(h.key)),
                  ),
              );
            }
            case "label":
              s.renameTurn(Number(selection?.[0]), label);
              return {};
            case "outside":
              return {
                diff: s.diff(...s.outside(Number(label) - 1)).toString(),
              };
            case "details":
              return s.details(Number(label) - 1);
            case "save":
              return s.saveSelection(label, selection);
            case "load":
              return { ids: s.loadSelection(label) };
            case "forget":
              s.forget(label);
              return {};
            case "peek":
              return { diff: s.inspect().toString() };
            case "cancel":
              delete s.state.active;
              s.save();
              return {};
            case "start":
              s.start(label);
              return {};
            case "checkpoint":
              s.checkpoint();
              return {};
            case "new":
            case "use":
              s.switchTo(label, action === "new");
              return {};
            default:
              return s.plan(
                {
                  action,
                  selection,
                  branch,
                  messages,
                  squash,
                  allowSensitive,
                  onto,
                },
                token,
              );
          }
        });
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(data));
      } catch (e) {
        res.statusCode = 400;
        res.end(
          JSON.stringify({
            error: String(e),
            column: e instanceof SplitConflict ? e.column : undefined,
            suggestion: e instanceof ReplayConflict ? e.suggestion : [],
          }),
        );
      }
    });
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (addr && typeof addr === "object") {
        host = "127.0.0.1:" + addr.port;
        console.log("Open http://" + host + "/#" + secret);
      }
    });
    return;
  }
  locked((s) => {
    switch (cmd) {
      case "capture":
      case "copy":
      case "compare":
        return snapshotCli(s, cmd, args, cwd);
      case "find":
        return findCli(s, args);
      case "split": {
        const { request, apply, json, expect } = splitOptions(args);
        const result = split(s, request, apply ? (expect ?? "cli") : undefined);
        if (json) return console.log(JSON.stringify(result));
        console.log("Starting commit", result.base);
        for (const branch of result.branches) {
          console.log(
            "\n",
            branch.branch,
            "·",
            branch.stat || "No net changes",
          );
          console.log(branch.diff);
        }
        if (result.shared.length)
          console.log(
            "Shared blocks",
            result.shared.map((m) => m.id).join(", "),
          );
        return console.log(
          result.applied
            ? "Created " +
                result.branches.length +
                " branches. Checkout unchanged."
            : "Preview only. To create all branches add --apply --expect " +
                result.token,
        );
      }
      case "hooks":
        return hooks(dir, args);
      case "recover": {
        const review = s.recovery();
        if (!args.length) {
          console.log(review.diff || "No changes.");
          return console.log(
            "Stop all writers. To save this entire interval, including any personal edits, run pickit recover --apply --expect " +
              review.token +
              ". To discard only the marker, run pickit cancel.",
          );
        }
        if (
          args.length !== 3 ||
          args[0] !== "--apply" ||
          args[1] !== "--expect" ||
          args[2] !== review.token
        )
          throw Error("Preview changed or missing. Run pickit recover again.");
        s.checkpoint(review.after);
        return console.log(
          "Recovered turn",
          s.state.turns.length,
          "· Files unchanged.",
        );
      }
      case "peek":
        return process.stdout.write(s.inspect());
      case "save": {
        if (args.length !== 2) throw Error("Usage: pickit save NAME 1,3.1");
        const item = s.saveSelection(args[0], args[1].split(","));
        return console.log("Saved @" + item.name, item.ids.join(","));
      }
      case "saved":
        return console.log(
          args.includes("--json")
            ? JSON.stringify(s.state.saved ?? [])
            : s.state.saved
                ?.map((x) => "@" + x.name + "  " + x.ids.join(","))
                .join("\n") || "No saved selections. Try pickit save NAME 1,3.",
        );
      case "forget":
        s.forget(args[0]);
        return console.log("Selection removed. Recorded turns unchanged.");
      case "label":
        s.renameTurn(Number(args[0]), args.slice(1).join(" "));
        return console.log("Updated turn", args[0]);
      case "sessions":
        return console.log(
          sessions(dir)
            .map((n) => (n === s.name ? "* " : "  ") + n)
            .join("\n"),
        );
      case "new":
      case "use":
        return console.log(
          "Current session:",
          s.switchTo(args[0], cmd === "new").name,
        );
      case "status": {
        const info = {
          session: s.name,
          base: s.state.base,
          head: git("rev-parse", "HEAD"),
          turns: s.state.turns.length,
          backups: s.state.backups.length,
          blocked: !!s.state.active?.blocked,
          recording: s.state.active?.label || null,
        };
        return console.log(
          args.includes("--json")
            ? JSON.stringify(info)
            : [
                info.session,
                info.turns + " turns",
                info.backups + " backups",
                info.blocked
                  ? "Overlapping turns. Run pickit recover"
                  : info.recording
                    ? "Recording: " + info.recording
                    : "Idle",
                info.base === info.head
                  ? ""
                  : "HEAD changed. Use pickit new <name>.",
              ]
                .join(" · ")
                .replace(/ · $/, ""),
        );
      }
      case "init":
        return console.log("Session base", s.state.base);
      case "doctor":
        s.cmd("cat-file", "-e", s.state.base + "^{commit}");
        s.history();
        s.snapshot();
        return console.log(
          git("--version"),
          dir,
          "OK",
          s.state.active ? "Recording" : "Idle",
        );
      case "start":
        s.start(args.join(" "));
        return console.log("Recording");
      case "checkpoint":
        s.checkpoint();
        return console.log("Saved turn", s.state.turns.length);
      case "cancel":
        delete s.state.active;
        s.save();
        return console.log("Marker cleared. Files unchanged.");
      case "history": {
        const data = s.history();
        if (args.includes("--json")) return console.log(JSON.stringify(data));
        for (const t of data.turns) {
          console.log(
            t.id,
            t.start,
            t.label,
            t.capture ? "[capture · " + t.capture + "]" : "",
          );
          if (t.outside.length)
            console.log(
              "  Outside recording (excluded):",
              t.outside.map((p) => JSON.stringify(p)).join(", "),
            );
          for (const f of t.files)
            console.log(
              " ",
              f.status,
              f.title,
              f.hunks.map((h) => h.key).join(" "),
            );
        }
        if (data.active) console.log("Recording:", data.active.label);
        data.backups.forEach((b, i) => {
          console.log("Backup", i + 1, b.date, b.action);
        });
        return;
      }
      case "diff": {
        const index =
          Number(args.find((a) => a !== "--before") || s.state.turns.length) -
          1;
        if (args.includes("--before"))
          return process.stdout.write(s.diff(...s.outside(index)));
        const t = s.state.turns[index];
        if (!t) throw Error("Turn not found");
        return process.stdout.write(s.diff(t.before, t.after));
      }
      case "check":
      case "export":
      case "extract":
      case "commit":
      case "undo":
      case "restore": {
        const { req, apply, json, expect, output } = options(cmd, args);
        const p = s.plan(req, apply ? (expect ?? "cli") : undefined);
        if (p.patch) {
          const bytes = Buffer.from(p.patch, "base64");
          if (!output) return process.stdout.write(bytes);
          const path = resolve(cwd, output);
          writeFileSync(path, bytes, { flag: "wx", mode: 0o600 });
          return console.log("Saved", path, "against", p.base);
        }
        if (json) return console.log(JSON.stringify(p));
        console.log(
          "Base " +
            p.base.slice(0, 10) +
            " · " +
            (p.stat || "No net changes") +
            "\n",
          p.merged.length
            ? "Three-way replay on turns " + p.merged.join(", ") + "\n"
            : "",

          p.diff,
          cmd === "check"
            ? "Replay verified. No branch created."
            : p.applied
              ? "Applied " + (p.branch || cmd)
              : "Preview only. To apply this exact result add --apply --expect " +
                p.token,
        );
        return;
      }
      default:
        throw Error("Unknown command. See pickit help");
    }
  });
}
try {
  main();
} catch (e) {
  if (
    args.includes("--json") &&
    [
      "check",
      "extract",
      "commit",
      "undo",
      "restore",
      "find",
      "split",
      "capture",
      "compare",
      "trace",
    ].includes(cmd)
  )
    console.log(
      JSON.stringify({
        error: String(e),
        column: e instanceof SplitConflict ? e.column : undefined,
        suggestion: e instanceof ReplayConflict ? e.suggestion : [],
      }),
    );
  else console.error(String(e));
  process.exitCode = 1;
}
