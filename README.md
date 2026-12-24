<img src="assets/pickit.svg" width="58" alt="Pickit logo">

# Pickit

**Turn individual AI prompts into separate Git commits and keep only the changes you want.**

You asked for search, keyboard shortcuts and an empty state. Search and the empty state are ready. The shortcut needs work. Put turns 1 and 3 on a new branch and leave all three in your checkout.

```sh
pickit extract 1,3 --branch feature/search           # preview
pickit extract 1,3 --branch feature/search --apply   # two commits
```

[Try the demo](#try-the-demo) · [CLI reference](docs/cli.md) · [Agent setup](docs/compatibility.md) · [Recovery](docs/architecture.md) · [Releases](https://github.com/chosen-141/pickit/releases)

![Pickit checks turn 4, identifies a missing hunk from turn 1, previews the combined diff and creates a branch](assets/demo.gif)

## Try the demo

You need **Node.js 22.13+** and modern **Git**. Pickit runs locally without AI credentials, a hosted service or a runtime package install beyond the CLI itself.

```sh
npm install -g https://github.com/chosen-141/pickit/releases/download/v0.3.0/chosen-141-pickit-0.3.0.tgz
pickit demo
```

Open the private URL printed in your terminal. The demo creates a temporary Git repository with four real turns. It prints the path so you can inspect it afterwards.

1. Select **turn 4** alone and choose **Check**. The search fix needs an earlier edit.
2. Expand the suggested hunk from turn 1. Choose **Include suggested hunks**, then **Check selection**. Only the required edit to `src/search.js` joins your selection. The separate test file stays out.
3. Compare **By commit** and **Final diff**. Continue to extraction, edit the commit subjects and preview the branch before creating it.
4. Open **Files** to see every turn that touched a path. Select a few changes and choose **Saved** to keep that selection for later.

Press Ctrl+C to stop the server. The demo directory stays available until you or your OS remove it.

<details>
<summary>Local install, checksum verification and source builds</summary>

Download the archive and SHA256SUMS from the [release](https://github.com/chosen-141/pickit/releases/tag/v0.3.0). In the download directory run `sha256sum --check SHA256SUMS` on Linux or `shasum -a 256 --check SHA256SUMS` on macOS. Install with `npm install -g ./chosen-141-pickit-0.3.0.tgz`. To avoid global installation, use `npm install --prefix ./tools ./chosen-141-pickit-0.3.0.tgz` and run `./tools/node_modules/.bin/pickit demo`.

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
