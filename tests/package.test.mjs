import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test(
  "an offline clean install exposes the packaged CLI and dashboard",
  { skip: !process.env.npm_execpath },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), "pickit install "));
    t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }));
    const npm = (cwd, ...args) =>
      execFileSync(
        process.execPath,
        [
          process.env.npm_execpath,
          ...args,
          "--offline",
          "--ignore-scripts",
          "--silent",
        ],
        { cwd, encoding: "utf8" },
      );
    const archive = npm(
      process.cwd(),
      "pack",
      "--pack-destination",
      dir,
    ).trim();
    npm(
      dir,
      "install",
      "--prefix",
      dir,
      join(dir, archive),
      "--no-audit",
      "--no-fund",
    );
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    const root = join(dir, "node_modules", pkg.name);
    assert.match(
      readFileSync(join(root, "dist/web/index.html"), "utf8"),
      /assets\//,
    );
    assert.match(readFileSync(join(root, "assets/pickit.svg"), "utf8"), /<svg/);
    const version = execFileSync(
      process.platform === "win32" ? "cmd.exe" : "./node_modules/.bin/pickit",
      process.platform === "win32"
        ? ["/d", "/c", "node_modules\\.bin\\pickit.cmd --version"]
        : ["--version"],
      { cwd: dir, encoding: "utf8" },
    );
    assert.equal(version.trim(), pkg.version);
  },
);
