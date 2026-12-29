# Changelog

## 0.5.0 · Split a session into independent branches

Install the downloaded archive with `npm install -g ./chosen-141-pickit-0.5.0.tgz` and run `pickit demo`. Choose **Try two branches** to preview the search and keyboard shortcut changes independently. Requires Node.js 22.13+ and Git.

- Press **B** to assign turns, files and blocks to 2–24 branches. Filter unassigned and shared work, load saved selections and squash individual branches.
- Inspect suggested prerequisite edits and include them only in the branch that needs them. Preview each final diff and commit list.
- Use `pickit split feature/search=1,3 feature/keys=2` to preview in the terminal. Add `--apply` to create the branches together. Optional tests run separately for each branch before publication.
- Press **G** or use `pickit find` to search changed code across the session. Filter by path, case or direction. Use `--ids` for reusable block IDs.
- Explicit starting refs are checked again during publication. Existing sessions and saved selections remain compatible.

Branches are local. Git replay verifies patch compatibility. Project tests remain necessary to check behavior. Claude Code and Codex CLI hook adapters remain experimental.

## 0.4.0 · Review long sessions and find the edits you need

Install the downloaded archive with `npm install -g ./chosen-141-pickit-0.4.0.tgz` and run `pickit demo`. Choose **Pick turns 1 and 3** to try a two-commit extraction. Requires Node.js 22.13+ and Git.

- Search changed code with **F**, open a matching block and check only the edits you want. Split and unified diffs now highlight changes within lines.
- Mark turns reviewed with **R**, jump to the next one with **N** and resume after a tab refresh. Open the selection count to review files and undo checkbox mistakes with **Ctrl+Z** or **⌘Z**.
- Inspect excluded edits and rename a turn from the timeline or with `pickit label 2 "A clearer name"`. Existing sessions and saved selections work without migration.
- Use the guided first recording, built-in help, mobile timeline and clearer file-changing confirmations. Copy a Git comparison command after creating a branch.
- The dashboard bundles fonts locally. Browser tests cover desktop and mobile workflows and automated accessibility checks.

Review progress is local to the tab. Save selections by name to reuse them after a restart. Claude Code and Codex hook adapters remain experimental.

## 0.3.0 · Check selections before creating a branch

Install the downloaded archive with `npm install -g ./chosen-141-pickit-0.3.0.tgz`, then run `pickit demo`. Select turn 4 and choose Check to try the new conflict workflow.

- Run `pickit check` with optional tests in a disposable worktree. Target a local branch with `--onto`.
- Reconstruct independent nearby edits with three-way Git replay. Review prerequisite suggestions that passed replay before including them.
- Browse changes by file, inspect an open recording, save named selections and compare individual commits with the final diff.
- Use `--expect` to guard a CLI application against a changed preview, and `export --output` to avoid overwriting files.
- Load the focused turn on demand and cache timeline summaries. Existing sessions retain their histories.

Git checks patch compatibility. Test behavior separately. Agent hooks remain experimental.

## 0.2.0 · Review and replay

Install the downloaded package with `npm install -g ./chosen-141-pickit-0.2.0.tgz` and run `pickit demo`. Requires Node 22.13+ and Git.

- Record from the dashboard or wrap a command with `pickit run`. Keep named sessions across changes to HEAD.
- Search and filter turns, review excluded paths, switch diff layouts and copy selection IDs.
- Select ranges, edit commit subjects, squash or download a binary-capable Git patch.
- Diagnose overlapping turns and guard stale previews, moved undo patches, changed bases and likely credential filenames.
- Existing 0.1 sessions remain available as default. Manual markers remain recommended. Agent hooks are experimental.

## 0.1.0 · Initial source release

- Record explicit turns and consume paired hook events locally.
- Review a split diff, select hunks and replay turns as separate commits on a fresh branch.
- Test a detached reconstruction, preview undo and restore from automatic backups.
