# Pickit field guide

## Record

Run `pickit` for the dashboard, `pickit demo` for a temporary repository or `pickit help` for the command list. The dashboard listens on a random loopback port. Open the entire printed URL, including the fragment. You can leave it running while making CLI changes in another terminal.

| Command | Behavior |
| --- | --- |
| `pickit init` | Initialize metadata for this worktree. Dashboard, start and run can initialize it automatically. |
| `pickit start "label"` | Capture the visible working tree immediately before a turn. |
| `pickit checkpoint` | Save its result. An empty turn is visible but has no selectable hunks. |
| `pickit cancel` | Clear the open marker, leaving files untouched. |
| `pickit run "label" -- executable arg` | Run a foreground command in your current directory without a shell. Checkpoint even after failure, returning the child exit status for normal exits. |
| `pickit status --json` | Report the session, base, HEAD, turn count, backup count and open marker. |
| `pickit history --json` | Include all recorded diffs and labels. This output can contain secrets. |
| `pickit diff 3` | Print the original patch for turn 3. Default is the latest turn. |
| `pickit diff 3 --before` | Print changes between turn 2 and the start of 3. For turn 1, compare with the session base. |

Run a single writer. Avoid combining hooks and the run wrapper. If a child commits or leaves a merge conflict, inspect status and resolve the issue before closing the marker. If necessary, cancel it and begin a new session. Do not reset Git to recover a recording.

## Organize work

Use `pickit sessions`, `pickit new search-v2` and `pickit use default`. Names use up to 48 lowercase letters, digits, hyphens or underscores and start with a letter or digit. A session records a base commit. Switching sessions changes the active timeline for this worktree. It never switches Git branches or restores files. Finish an open turn first.

Version 0.1 recordings remain in the default session. Keep the original base reachable in Git. You may extract from an older session even when HEAD has moved. New recordings, undo and restore require the matching base.

## Select and ship

Use `pickit history` for IDs. `1,3-5,7.2,8.1.3` selects the first turn, turns 3 through 5, file 2 from turn 7, and hunk 3 from the first file of turn 8. Include both paths of a rename. Binary changes, mode changes, additions and deletions are indivisible per file. Selection order never changes replay order.

```sh
pickit extract 1,3 --branch experiment
pickit extract 1,3 --branch experiment --apply
git log --oneline HEAD..experiment
git diff HEAD experiment
```

- `commit` aliases `extract`. Use a fresh branch. Generic subjects keep labels out of shared history. Customize individual subjects in the dashboard or pass `--squash "One subject"`.
- `--test "npm ci && npm test"` runs only on application in a disposable detached worktree. Ignored dependencies are absent. The checkout shares Git storage, so run only trusted commands.
- `--json` on extract, undo and restore returns a structured result. Omit shell tests in this mode. Without `--apply`, these commands only preview. The dashboard revalidates the preview when applying. The CLI recomputes on each invocation.
- `pickit export 1,3 > ../review.patch` writes raw bytes including binary changes. This is a net diff against the base. Inspect it and run `git apply --check ../review.patch` in a clean checkout at that commit before applying. Use a new output path. Shell redirection can truncate an existing file even if selection fails.
- Review flagged paths before overriding with `--allow-sensitive`. This check uses names and applies to export and extraction. No data is automatically uploaded.

## Resolve problems

| Symptom | Next step |
| --- | --- |
| An earlier change is missing | Inspect the turn IDs in the warning and the preceding outside diff. Include only prerequisites you intend to keep. |
| No Git author configured | Set your repository author with `git config user.name` and `git config user.email` before branch creation. |
| A turn is stuck | Inspect `pickit status`, then checkpoint finished work or cancel an ambiguous interval. |
| Undo reports moved lines | Git found context at another offset. Review the current file and later turns. Manually reconcile ambiguous changes. |
| A recovery attempt conflicts | Use `pickit history` and `pickit restore NUMBER` to preview. See [manual recovery](architecture.md) before making further edits. |
| Dashboard rejected a stale preview | Close the dialog, refresh the session and review the current selection. |
| Session cannot be read | Keep the entire storage directory and run `pickit doctor`. See [security and storage](../SECURITY.md). |
