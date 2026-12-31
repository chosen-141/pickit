# Pickit field guide

## Record

Run `pickit` for the dashboard, `pickit demo` for a temporary repository or `pickit help` for the command list. The dashboard listens on a random loopback port. Open the entire printed URL, including the fragment. You can leave it running while making CLI changes in another terminal.

| Command | Behavior |
| --- | --- |
| `pickit init` | Initialize metadata for this worktree. Dashboard, start and run can initialize it automatically. |
| `pickit start "label"` | Capture the visible working tree immediately before a turn. |
| `pickit peek` | Show the open turn’s diff without closing it. In the dashboard click the recording label to inspect, refresh or cancel. |
| `pickit checkpoint` | Save its result. An empty turn is visible but has no selectable hunks. |
| `pickit hooks install claude` | Initialize and merge project hooks. Substitute `codex` or replace `install` with `status` or `remove`. See [compatibility](compatibility.md). |
| `pickit recover` | Review an open or blocked interval. Stop editing and use the printed `--apply --expect TOKEN` command to save one combined turn. |
| `pickit cancel` | Clear the open marker, leaving files untouched. |
| `pickit run "label" -- executable arg` | Run a foreground command in your current directory without a shell. Checkpoint even after failure, returning the child exit status for normal exits. |
| `pickit status --json` | Report the session, base, HEAD, turn count, backup count and open marker. |
| `pickit label 2 "Clarify error handling"` | Rename a recorded turn locally using a single line of up to 240 characters. The patch, saved selections and existing commits stay the same. |
| `pickit history --json` | Include all recorded diffs and labels. This output can contain secrets. |
| `pickit diff 3` | Print the original patch for turn 3. Default is the latest turn. |
| `pickit diff 3 --before` | Print changes between turn 2 and the start of 3. For turn 1, compare with the session base. |

Run a single writer. Avoid combining hooks and the run wrapper. If a child commits or leaves a merge conflict, inspect status and resolve the issue before closing the marker. If necessary, cancel it and begin a new session. Do not reset Git to recover a recording.

## Capture existing work

Choose **Capture existing changes** in an empty session. If you have already recorded turns, use `pickit new cleanup` first. The session base must still match HEAD. Stop other writers and review ignored files and secrets before previewing. A preview writes unencrypted local snapshot objects.

| Command | Included |
| --- | --- |
| `pickit capture` | Preview current files against HEAD, including tracked changes, deletions and nonignored new files. A staged version superseded on disk is absent. |
| `pickit capture --staged` | Preview the index against HEAD. Later working edits and files only marked with `git add -N` stay out. |
| `pickit capture --staged --apply --expect TOKEN` | Require the staged preview’s token and save one turn. Omit `--staged` for a working preview. |

Add `--json` for paths, diff blocks, statistics and the preview token. The dashboard always checks the token. On the CLI, `--apply` alone takes a fresh snapshot. Your checkout and staging area remain in place. The capture records a single change without prompt attribution. Select individual blocks from it with the usual review tools.

## Compare snapshots and recover files

Open **Compare** or press **C**. Choose both endpoints, reverse the direction with the arrow button and pick a file to inspect. **Save a copy** downloads the selected file from either side, up to 16 MiB. This leaves checked blocks alone.

| Point | Meaning |
| --- | --- |
| `base` | Session’s starting commit |
| `before:3` | Files at the start of turn 3, including edits between turns 2 and 3 |
| `3` | Files when turn 3 ended |

```sh
pickit compare before:3 3        # only turn 3
pickit compare 2 before:3        # changes outside the recording
pickit compare base 3 --json     # all net changes, including personal edits
pickit copy before:3 src/search.js --output ../search-backup.js
```

Plain compare emits a Git patch. JSON returns a summary and per-file blocks for review. A comparison can include personal changes or hide changes that later canceled each other. Use extraction for a specific set of turns. Copy reads a regular file by its exact repository-relative path. It saves the original Git blob bytes, including binary content, to a new path relative to the invocation directory. It refuses symlinks as sources and never replaces an existing destination.

## Trace a test

```sh
pickit demo --trace
# In another terminal, change to the printed demo directory.
pickit trace                      # last result with a suggested comparison
pickit trace --test "node check.mjs" --from 2 --to 4 --verbose
pickit trace --json               # read the latest report without rerunning
pickit trace --clear
```

Use a deterministic shell command that can run in a clean checkout. Each distinct consecutive snapshot gets a fresh detached worktree at the repository root. The original working directory’s ignored dependencies and environment files are absent. For projects that require setup, use a trusted wrapper that prepares dependencies and runs the test. Commands share your permissions and repository metadata. Inspect scripts and all versions of the code first.

- The default range starts at the session base. A range starting later begins just before that turn. Each recorded turn runs in order through the inclusive end. If a file changed between turns, the next before-snapshot gets a separate result. Consecutive identical trees reuse the previous outcome.
- Exit 0 passes, 125 skips, and 126, 127 or 9009 abort the trace as setup errors. Other normal nonzero exits count as failures. The first observed failure can be a setup problem. Use `--verbose` to inspect command output. A skip leaves a gap in the evidence.
- A completed trace exits 0 even when a test failed. Use `--json` and inspect `steps[].outcome` for automation. Choose either `--verbose` or `--json`. Use `pickit check SELECTION --test COMMAND` to require one reconstructed selection to pass.
- The latest completed report stores the timestamp, range, snapshot IDs, outcomes, exit codes and reuse flags. Commands and output stay out of the report. If you add turns, run the trace again. **Inspect trace** opens a comparison at the first observed failure when there is a preceding result.

## Organize work

Use `pickit sessions`, `pickit new search-v2` and `pickit use default`. Names use up to 48 lowercase letters, digits, hyphens or underscores and start with a letter or digit. A session records a base commit. Switching sessions changes the active timeline for this worktree. It never switches Git branches or restores files. Finish an open turn first.

Version 0.1 recordings remain in the default session. Keep the original base reachable in Git. You may extract from an older session even when HEAD has moved. New recordings, undo and restore require the matching base.

## Review changes in the dashboard

Opening a turn shows its diff. The highlighted turn is the one you are reading. Only checked edits go into a branch or patch. A dash in a checkbox means some of its changes are selected. A review mark tracks progress independently.

- Press **/** to search turn labels and paths. Use **J** and **K** to move through matching turns, **S** to toggle the current turn and **R** to mark it reviewed. **N** clears filters and jumps to the next unreviewed turn.
- Press **F** or click **Find** to search the current turn’s file paths and added or removed lines. Results group matching lines into selectable blocks. Open a row to see the context. Checking a result includes the entire block.
- Press **D** to switch between split and unified changes. Narrow screens, added files and deleted files use the full width. A shaded fragment highlights a difference inside a line.
- Click the selection count to inspect all checked files, including hidden search results. **Ctrl+Z** or **⌘Z** reverses checkbox changes. Add **Shift** to redo. Up to 40 steps are available until a reload, session switch or successful branch creation, undo or restore.
- **Undo** in the action bar reverses edits in your current files after a preview and confirmation. **Recovery** lists backups. Use **Clear selection** to uncheck boxes without touching files.
- **E** opens branch setup, **?** opens Help and **Escape** closes a dialog. On a phone, use **Browse turns** for the sidebar and **…** for additional actions.

The current turn, review marks and checked blocks survive a refresh in the same tab. Use a saved selection for work you want to resume after the dashboard server restarts.

## Find a changed line

Open **Code** or press **G**. Enter a literal phrase, then narrow the matches by path, added or removed lines, or case. Open a result to jump to its block in the diff. A checkbox includes the entire selectable block. Files created or deleted in a turn are selected as a whole.

```sh
pickit find "toLowerCase" --added --path src/
pickit find "Ctrl+K" --case-sensitive --json
pickit find "query" --removed --ids
```

Pickit searches recorded additions and deletions in the current session. It skips unchanged context, binary content, excluded edits and the open recording. Matching is case-insensitive by default, including the optional path substring. Choose one of `--added` or `--removed` to limit the search. A query can contain up to 256 characters on one line.

The result for each matching block shows its ID, the first matching line and a count of matching lines. Line numbers refer to the old file for removals and the new file for additions. **--json** includes snippets, which may contain private text. **--ids** prints only comma-separated block IDs and an empty line for no matches. Review the matched blocks before extracting them.

## Split a session

Each argument is a new local branch name followed by `=` and a selection. Choose 2–24 branches. Every branch starts at the same commit, so edits assigned to one branch stay independent of the others. The default produces one commit per selected turn. The dashboard also supports a separate squash subject per branch.

```sh
pickit save search 1,3
pickit split feature/search=@search feature/keys=2 --onto main
pickit split feature/search=@search feature/keys=2 --onto main --apply
```

- The first command saves the selection. The preview shows the diffs and lists blocks shared between branches. Shared edits are allowed. Unassigned edits stay in the checkout.
- For a guarded apply, pass `--apply --expect TOKEN` with the same destinations, order and options as the preview. The token covers every plan. Any change to a selection, session, target commit or test command invalidates it.
- **--test "npm test"** on an application runs the command once per proposed branch in separate disposable worktrees before creating any branch. Include the same option during preview to bind the command to the token. Preview alone does not run tests. Test commands must be trusted and can have side effects.
- **--json** provides structured branch results, shared block IDs and the preview token. As with extraction, use shell tests without JSON. Review potential secrets before using **--allow-sensitive**.
- Git creates the new branch references together. A failed replay, failing test, moved explicit target or occupied destination stops publication. There is no push or checkout.

In the dashboard, **B** opens the planner. Checked edits seed the first column of a new plan. Open a turn to assign a file or block, or load a saved selection with the column menu. Filter for unassigned or shared edits, then review the final diff and commits for each branch. If Pickit finds a missing prerequisite, inspect it and add it to just the affected column. Run the preview again to verify the entire plan. Closing the dialog before creation keeps the draft in memory until you reload or switch sessions.

## Build a reusable selection

**Timeline** groups changes by prompt. **Files** groups them by path across turns. In Files, search for a filename and use the path checkbox for its complete history, or use an individual row for one turn. Click the row to inspect its hunks. The selected-only filter retains your choices when searching. **Saved** stores selections in the current session. Loading replaces the current checkboxes.

```sh
pickit save search 1,3.2,5.1.1
pickit saved
pickit check '@search'
pickit check '@search,7' --onto main --test "npm test"
pickit export '@search' --output ../search.patch
pickit forget search
```

Selection names follow the session naming rules. Each saved selection pins exact hunk IDs and a digest of their patch bytes. It never grows as turns are added. If the diff changes, inspect the timeline and save again under a fresh name. Forget removes the selection only. Quote @ references in shells such as PowerShell.

## Verify a result

- `pickit check 1,3` reconstructs selected commits in a temporary Git index. It creates no branch. `--test` runs immediately in a temporary detached worktree containing the final result. If dependencies are ignored, include a trusted setup command in the test.
- Use `--onto main` or `--onto HEAD` on check, extract or export to build from another local commit. Pickit does not fetch. The dashboard lists local branches. Recheck if the branch moves. Undo and restore always operate on the session checkout.
- A failed replay may list additional hunk IDs. Pickit tests the revised selection against the same base before offering a suggestion. Review their contents and rerun check. Nothing is included automatically. This bounded search may miss valid combinations.
- `pickit check 1,3 --json` includes `base`, `merged` (turn IDs that needed three-way replay), `commits`, `diff` (by commit), `net` (combined diff), `stat` and `files`. Replay failures return a nonzero status and a JSON error with `suggestion`. Keep the output private.

## Select and ship

Use `pickit history` for IDs. `1,3-5,7.2,8.1.3` selects the first turn, turns 3 through 5, file 2 from turn 7, and hunk 3 from the first file of turn 8. Include both paths of a rename. Binary changes, mode changes, additions and deletions are indivisible per file. Selection order never changes replay order.

```sh
pickit extract 1,3 --branch experiment
pickit extract 1,3 --branch experiment --apply
git log --oneline HEAD..experiment
git diff HEAD experiment
```

- `commit` aliases `extract`. Use a fresh branch. Generic subjects keep labels out of shared history. Customize individual subjects in the dashboard or pass `--squash "One subject"`.
- On extraction, `--test "npm ci && npm test"` runs only on application in a disposable detached worktree. Ignored dependencies are absent. The checkout shares Git storage, so run only trusted commands.
- `--json` on extract, undo and restore returns a structured result. Omit shell tests in this mode. Without `--apply`, these commands only preview. The dashboard revalidates the preview when applying. The CLI recomputes on each invocation. For a guarded application, copy the token printed by the preview (or the JSON `token` field), then repeat the same action, selection and options with `--apply --expect TOKEN`. A changed base, result, message or session invalidates the token. Use the extract preview token for extraction, not the check token.
- `pickit export 1,3 --output ../review.patch` creates a new file exclusively and refuses to overwrite an existing path. Without `--output`, stdout contains raw patch bytes including binary changes. This is a net diff against the base. Inspect it and run `git apply --check ../review.patch` in a clean checkout at that commit before applying. Use a new output path. Shell redirection can truncate an existing file even if selection fails.
- Review flagged paths before overriding with `--allow-sensitive`. This check uses names and applies to check, export and extraction. No data is automatically uploaded.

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


## Windows usage

Use Git for Windows and Node 24 with PowerShell. Prefer `pickit export 1 --output change.patch` for byte-preserving output. The run wrapper launches an executable directly. For a trusted batch script, invoke its interpreter explicitly, for example `pickit run "Format source" -- cmd.exe /d /c npm run format`. The built-in demo requires no Bash. The separate source walkthrough in docs/demo.sh uses GNU tools.
