# Pickit

![Pickit splits one session into two branches. Turns 1 and 3 become separate commits on feature/search. Turn 2 goes to feature/keys.](assets/overview.svg)

**Turn individual AI prompts into separate Git commits and keep only the changes you want.**

[![Verify](https://github.com/chosen-141/pickit/actions/workflows/ci.yml/badge.svg)](https://github.com/chosen-141/pickit/actions/workflows/ci.yml)
[![GitHub release](https://img.shields.io/github/v/release/chosen-141/pickit?color=087b60)](https://github.com/chosen-141/pickit/releases/latest)
[![License MIT](https://img.shields.io/badge/license-MIT-087b60)](LICENSE)

You gave your assistant 20 prompts. You want **2, 5 and 8** in a pull request. Pickit replays those recorded turns on a fresh local branch, shows the final diff and leaves your checkout alone. You can also pick individual files and blocks.

```sh
pickit extract 2,5,8 --branch feature/search           # preview
pickit extract 2,5,8 --branch feature/search --apply   # create the branch
```

[Record a turn](#record-your-first-turn) · [Split existing edits](#already-have-uncommitted-changes) · [Find a regression](#which-prompt-broke-the-test) · [Agent setup](docs/compatibility.md) · [CLI guide](docs/cli.md)

## Try the demo

With **Node.js 22.13+**, npm and modern Git, run this once in a terminal. It downloads the GitHub release and starts a temporary repository. No global install, account or API key required.

```sh
npx --yes --package=https://github.com/chosen-141/pickit/releases/download/v0.6.0/chosen-141-pickit-0.6.0.tgz pickit demo --trace
```

Open the private URL printed in your terminal. The demo records four edits and runs a real search test against their snapshots.

1. **Inspect trace** shows the first failure. Turn 1 calls `trim()` on a missing query. Click **Turn 4** to see the fix. Use **Save a copy** to download either version.
2. Close Compare. Choose **Try two branches**. Search, its fix and the empty state go together. The shortcut gets its own branch.
3. Choose **Preview branches** and inspect both diffs. **Create 2 branches** leaves all four edits and your personal notes in the original checkout.

![Live demo of Pickit showing a failing test, the fix, the branch planner, the final diffs and two new branches](assets/demo.gif)

Press Ctrl+C to stop the server. The demo directory stays available until you or your OS remove it.

## Install

```sh
npm install -g https://github.com/chosen-141/pickit/releases/download/v0.6.0/chosen-141-pickit-0.6.0.tgz
```

Use `pickit` in a trusted repository or run `pickit demo --trace` to practice. **Avoid `npx pickit`**. The unscoped npm name belongs to another project.

<details>
<summary>Local install, checksum verification and source builds</summary>

Download the archive and SHA256SUMS from the [release](https://github.com/chosen-141/pickit/releases/tag/v0.6.0). In the download directory run `sha256sum --check SHA256SUMS` on Linux or `shasum -a 256 --check SHA256SUMS` on macOS. Install with `npm install -g ./chosen-141-pickit-0.6.0.tgz`. To avoid global installation, use `npm install --prefix ./tools ./chosen-141-pickit-0.6.0.tgz` and run `./tools/node_modules/.bin/pickit demo`.

You can also build from source.

```sh
git clone https://github.com/chosen-141/pickit.git
cd pickit
npm ci
npm run build
node dist/cli.js demo
```

Use `npm link` from the built checkout for a local command, or replace `pickit` with `node /absolute/path/to/pickit/dist/cli.js`.

</details>

## Already have uncommitted changes?

Run `pickit` in a repository with at least one commit. In an empty session, choose **Capture existing changes**. Choose **Working files** for the current contents on disk, or **Staged only** to leave out later edits to partially staged files. Preview the diff and capture it as one turn. Select files or blocks and choose **Extract branch**.

```sh
pickit capture --staged             # inspect changes against HEAD
pickit capture --staged --apply     # save the current index as turn 1
pickit history                      # find file and block numbers
```

For an existing timeline, run `pickit new cleanup` first. Previews write unencrypted local Git objects. Check for secrets before starting. A capture groups your existing changes without guessing which prompts or people produced them.

## Which prompt broke the test?

Run a trusted test on each saved snapshot, even if the latest version passes. In the demo repository the output shows a passing base, a failure at turn 1 and a fix at turn 4.

```sh
pickit trace --test "node check.mjs"
pickit compare base 1
pickit compare 3 4
pickit copy before:4 src/search.js --output ../older-search.js
```

Press **C** in the dashboard to inspect a result. Pickit tests edits between turns separately, so a failure in your personal changes can show up as **Before 2**. Each test runs in a temporary worktree with no automatic dependency installation. [Read about test setup, exit codes and limits](docs/cli.md#trace-a-test).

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
pickit split feature/search=1,3,4 feature/shortcuts=2 --test "node check.mjs"
pickit split feature/search=1,3,4 feature/shortcuts=2 --test "node check.mjs" --apply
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
