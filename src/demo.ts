import { mkdtempSync, mkdirSync, writeFileSync as write } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { git, setup, checkEnvironment } from "./git.js";
import { Session } from "./session.js";

export function demo() {
  checkEnvironment();
  const folder = mkdtempSync(join(tmpdir(), "pickit-"));
  process.chdir(folder);
  mkdirSync("atlas");
  process.chdir("atlas");
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Pickit Demo");
  git("config", "user.email", "demo@example.invalid");
  git("config", "commit.gpgSign", "false");
  mkdirSync("src");
  write("README.md", "# Atlas\n");
  write(
    "src/search.js",
    `export function search(items, query) {
  return items.filter(item =>
    item.includes(query)
  )
}
`,
  );
  write(
    "check.mjs",
    `import assert from "node:assert/strict"
import { search } from "./src/search.js"
assert.deepEqual(search([], null), [])
`,
  );
  git("add", ".");
  git("commit", "-qm", "Initial search");
  const s = new Session(setup(), true);
  s.start("Make search case insensitive");
  write(
    "src/search.js",
    `export function search(items, query) {
  const term = query.trim().toLowerCase()
  return items.filter(item =>
    item.toLowerCase().includes(term)
  )
}
`,
  );
  write(
    "src/search.test.js",
    `import { search } from './search.js'
import assert from 'node:assert/strict'

const cities = ['Tokyo', 'Paris', 'Cairo']
assert.deepEqual(search(cities, ' PAR '), ['Paris'])
`,
  );
  s.checkpoint();
  write("README.md", "# Atlas\nMy notes between turns\n");
  s.start("Add a keyboard shortcut");
  write("src/shortcut.js", "export const shortcut = 'Ctrl+K'\n");
  s.checkpoint();
  s.start("Show a helpful empty state");
  write(
    "src/empty.js",
    "export const empty = 'No matches. Try a shorter search.'\n",
  );
  s.checkpoint();
  s.start("Support missing queries");
  write(
    "src/search.js",
    `export function search(items, query) {
  const term = (query ?? '').trim().toLowerCase()
  return items.filter(item =>
    item.toLowerCase().includes(term)
  )
}
`,
  );
  s.checkpoint();
  return process.cwd();
}
