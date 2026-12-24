#!/usr/bin/env node
import { mkdirSync, rmdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { setup, git } from "./git.js";
import { Session, type Request } from "./session.js";

const [cmd = "dashboard", ...args] = process.argv.slice(2);
const option = (name: string) =>
  args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
function main() {
  if (["help", "--help", "-h"].includes(cmd))
    return console.log(`pickit init | start "prompt label" | checkpoint | cancel | history | doctor
pickit diff [turn]
pickit extract|commit 1,3.2,4.1.2 --branch feature [--test "npm test"] [--apply]
pickit undo 2 [--apply] | restore BACKUP_NUMBER [--apply]
pickit hook [--include-prompt] < event.json\npickit dashboard (default) · selection = turn[.file[.hunk]]`);
  const dir = setup();
  function locked<T>(fn: (s: Session) => T) {
    const lock = join(dir, "lock");
    try {
      mkdirSync(lock);
    } catch {
      throw Error("Pickit is busy. Check " + lock);
    }
    try {
      return fn(new Session(dir, cmd === "init"));
    } finally {
      rmdirSync(lock);
    }
  }
  if (cmd === "dashboard") {
    locked(() => {});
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
          const path = req.url === "/" ? "/index.html" : req.url || "";
          if (!/^\/(index\.html|assets\/[\w-]+\.(js|css))$/.test(path))
            throw Error("Not found");
          res.setHeader(
            "Content-Type",
            path.endsWith(".js")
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
        const { action, selection, branch, token } = JSON.parse(body);
        if (
          token !== undefined &&
          (!/^[0-9a-f]{64}$/.test(token) || typeof token !== "string")
        )
          throw Error("Invalid preview");
        const data = locked((s) =>
          action === "history"
            ? s.history()
            : s.plan({ action, selection, branch }, token),
        );
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(data));
      } catch (e) {
        res.statusCode = 400;
        res.end(JSON.stringify({ error: String(e) }));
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
      case "hook":
        return s.hook(
          JSON.parse(readFileSync(0, "utf8")),
          args.includes("--include-prompt"),
        );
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
          console.log(t.id, t.start, t.label);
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
        const t = s.state.turns[Number(args[0] || s.state.turns.length) - 1];
        if (!t) throw Error("Turn not found");
        return process.stdout.write(s.diff(t.before, t.after));
      }
      case "extract":
      case "commit":
      case "undo":
      case "restore": {
        const request: Request = {
          action: cmd,
          selection: args[0]?.split(",") || [],
          branch: option("--branch"),
          test: option("--test"),
        };
        if (args.includes("--test") && !request.test)
          throw Error("Missing test command");
        const p = s.plan(request, args.includes("--apply") ? "cli" : undefined);
        console.log(
          p.commits.join("\n"),
          p.diff,
          p.applied
            ? "Applied " + (p.branch || cmd)
            : "Preview only. Add --apply to execute.",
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
  console.error(String(e));
  process.exitCode = 1;
}
