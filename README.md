<img src="assets/pickit.svg" width="58" alt="Pickit logo">

# Pickit

**Turn individual AI prompts into separate Git commits and keep only the changes you want.**

You asked for search, keyboard shortcuts and an empty state. Search and the empty state are ready. The shortcut needs work. Put turns 1 and 3 on a new branch and leave all three in your checkout.

```sh
pickit extract 1,3 --branch feature/search           # preview
pickit extract 1,3 --branch feature/search --apply   # two commits
```

[Try the demo](#try-the-demo) · [CLI reference](docs/cli.md) · [Agent setup](docs/compatibility.md) · [Recovery](docs/architecture.md) · [Releases](https://github.com/chosen-141/pickit/releases)

![Pickit finds changed code across turns, assigns edits to two branches, previews each diff and creates both local branches](assets/demo.gif)

## Try the demo

You need **Node.js 22.13+** and modern **Git**. Pickit runs locally without AI credentials, a hosted service or a runtime package install beyond the CLI itself.

```sh
npm install -g https://github.com/chosen-141/pickit/releases/download/v0.5.0/chosen-141-pickit-0.5.0.tgz
pickit demo
```

Open the private URL printed in your terminal. The demo creates a temporary Git repository with four real turns. It prints the path so you can inspect it afterwards.

1. Open **Code** in the sidebar and search for `term`. Turn 1 introduced it. Turn 4 edited it. Open a result to see the surrounding code.
2. Choose **Try two branches**. Column A has turns 1 and 3 for search. Column B has turn 2 for keyboard shortcuts. Expand a turn to choose individual files and blocks.
3. Choose **Preview branches** and inspect both final diffs. **Create 2 branches** makes two independent local branches. The original checkout still contains all four edits and your notes.
4. To try a dependency conflict, choose **Try a missing dependency** and then **Check**. Inspect the proposed block and choose **Include suggested hunks**, then **Check selection**. The test file from turn 1 stays out.

Press Ctrl+C to stop the server. The demo directory stays available until you or your OS remove it.

<details>
<summary>Local install, checksum verification and source builds</summary>

Download the archive and SHA256SUMS from the [release](https://github.com/chosen-141/pickit/releases/tag/v0.5.0). In the download directory run `sha256sum --check SHA256SUMS` on Linux or `shasum -a 256 --check SHA256SUMS` on macOS. Install with `npm install -g ./chosen-141-pickit-0.5.0.tgz`. To avoid global installation, use `npm install --prefix ./tools ./chosen-141-pickit-0.5.0.tgz` and run `./tools/node_modules/.bin/pickit demo`.

You can also build from source.

```sh
git clone https://github.com/chosen-141/pickit.git
cd pickit
npm ci
npm run build
node dist/cli.js demo
```

Use `npm link` from the built checkout for a local command, or replace `pickit` with `node /absolute/path/to/pickit/dist/cli.js`. Avoid `npx pickit`. The unscoped npm name belongs to another project.

</details>

## Record your first turn

In a trusted repository with a commit and a configured Git author, run **`pickit`**. Open the URL, click **New turn**, enter a short label and send your prompt. Choose **Finish turn** when the assistant stops editing. The timeline also follows turns you record from the terminal.

```sh
pickit start "Make search case insensitive"
# Send one prompt and wait for the assistant to finish.
pickit peek               # inspect the open turn
pickit checkpoint
pickit history
pickit diff 1
```

**Make personal edits between turns.** Pickit compares before and after snapshots. It cannot distinguish multiple writers inside an interval or reconstruct past prompts from a dirty tree. Review excluded paths on the next turn or inspect the intervening diff with `pickit diff 2 --before`.

For one-shot commands, use `pickit run "Format source" -- npm run format`. See [experimental Claude Code and Codex hooks](docs/compatibility.md) for opt-in automation.

## Split a session into independent branches

Use **Split branches** or press **B**. Each branch starts at the same commit. Assign turns, individual files, or blocks. You can also load named selections. Filter to **With unassigned edits** to check what you left out or **With shared edits** to review overlap. Squash one branch while keeping separate commits on another.

For the same example in a fresh demo repository, run these commands from the demo path.

```sh
pickit find term --added
pickit split feature/search=1,3 feature/shortcuts=2
pickit split feature/search=1,3 feature/shortcuts=2 --apply
git diff --stat main feature/search
git diff --stat main feature/shortcuts
```

Pickit checks every branch before creating any of them. If a replay or optional test fails, it creates none. See the [split reference](docs/cli.md#split-a-session) for named selections, tests and preview tokens.

## Review a long session

| You want to… | In the dashboard |
| --- | --- |
| Find a change | Use **/** for turn labels and paths, **G** for changed code across the session, and **F** for the open turn. |
| Keep track of your place | Press **R** to mark a turn reviewed, then **N** for the next unreviewed turn. Review marks leave the checkboxes alone. |
| Keep just part of a turn | Select individual files or blocks. Click the selection count to see the full list, remove files or save it for later. |
| Fix a mistaken selection | Press **Ctrl+Z** or **⌘Z**. Add **Shift** to redo. The red **Undo** action edits your working files. |
| Identify personal edits | Expand the excluded files above a diff and choose **Inspect excluded edits**. |
| Rename a vague prompt | Use the pencil beside the title or run `pickit label 2 "Add keyboard shortcut"`. This label stays local. |

On narrow screens, **Browse turns** opens the timeline. **…** opens more actions, including recovery. Open **Help** for the full list of shortcuts. The current tab remembers your place and checkboxes on reload. Use **Saved** to keep a selection across restarts.

## Check a selection before sharing it

Save the same mix of prompts and hunks in the dashboard or terminal. Use the selection again after recording more turns.

```sh
pickit save search 1,3
pickit check '@search' --onto main
pickit check '@search' --onto main --test "npm test"
pickit extract '@search' --onto main --branch ready/search --apply
```

**Check** reconstructs the changes without creating a branch. Pickit can merge independent changes near a selected hunk using the recorded file as a common base. When replay still fails, it tries earlier edits in isolation. A suggested addition means Git could replay the revised selection. Run tests to catch missing imports or other dependencies Git cannot see.

## Choose your result

| Goal | Command |
| --- | --- |
| Review turns 2–5 and one hunk from turn 8 | `pickit extract 2-5,8.1.2 --branch review` |
| Create one commit after tests pass | `pickit extract 1,3 --branch ready --squash "Improve search" --test "npm test" --apply` |
| Save one combined patch | `pickit export 1,3 --output ../search.patch` |
| Preview removing one file change | `pickit undo 2.1` |
| Reverse it and save a backup | `pickit undo 2.1 --apply` |
| Preview recovery of backup 1 | `pickit restore 1` |
| Start at the latest HEAD | `pickit new sprint-two` |
| Return to the original timeline | `pickit use default` |

Numbers mean **turn.file.hunk**. History lists the IDs. Use **/** to search the dashboard, **J/K** to move, **S** to select, **D** to change the diff layout and **?** for shortcuts.

Extraction creates a fresh branch from the session base or the local branch you pass to `--onto`. Undo and restore update working files only. Stop other writers first. Review each preview and test the result. A clean patch can still depend on code from a skipped turn.

## Privacy and limits

- Sessions are stored unencrypted under the worktree Git directory in `pickit/`. Ignore secrets before recording. Pickit includes tracked and nonignored untracked files. A filename warning catches some common credentials and cannot guarantee a safe patch.
- Only run commands and tests you trust. Git filters and your own commands may access networks. Keep dashboard URLs private.
- One active turn per worktree. Sparse checkouts, submodules and unresolved merges are unsupported. Use manual markers when hook events are unavailable.

[Architecture](docs/architecture.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [MIT](LICENSE)
