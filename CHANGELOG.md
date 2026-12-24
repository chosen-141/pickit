# Changelog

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
