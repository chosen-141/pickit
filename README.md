<img src="assets/pickit.svg" width="58" alt="Pickit logo">

# Pickit

**Turn individual AI prompts into separate Git commits and keep only the changes you want.**

Keep turns 2, 5 and 8 on their own branch. Leave your current files and staging area in place.

```sh
pickit extract 2,5,8 --branch feature/search          # preview
pickit extract 2,5,8 --branch feature/search --apply  # create three commits
```

![Pickit selecting two recorded turns, reviewing the diff and creating a branch](assets/demo.gif)

[Quick start](#quick-start) · [Compatibility and hooks](docs/compatibility.md) · [Architecture and recovery](docs/architecture.md) · [Security](SECURITY.md)

## Quick start

Requires Node.js 22.13+ and modern Git. Tested locally on Linux. No AI key, account or hosted service is required. Use a trusted repository with at least one commit and a configured Git author.

```sh
git clone https://github.com/chosen-141/pickit.git
cd pickit
npm ci
npm run build
node dist/cli.js help
bash docs/demo.sh
```

The demo creates a temporary Git repository, verifies a two-commit extraction, exercises recovery and prints a private dashboard URL. Open it locally, select turns 1 and 3, then choose **Extract branch**. Stop the server with Ctrl+C.

For your own project, run `npm link` in the built Pickit checkout to install the local command, or replace `pickit` below with `node /absolute/path/to/pickit/dist/cli.js`. **Avoid `npx pickit`**. The unscoped name belongs to another package. The proposed `@chosen-141/pickit` package has not been published by this project.

## Record before editing

```sh
cd /path/to/your/project
pickit init
pickit start "Make search case insensitive"
# Give the assistant one prompt and wait for all edits to finish.
pickit checkpoint

# Make unrelated human edits here, between turns.
pickit start "Add keyboard shortcut"
# Let the assistant finish.
pickit checkpoint
pickit history
pickit diff 1
pickit                         # open the printed URL
```

Each start captures a fresh working tree, including preexisting uncommitted edits. Everything changed until checkpoint belongs to that interval. Only run one writer at a time. Pickit cannot recover the prompts behind earlier edits. Use `pickit cancel` to clear an interrupted marker without changing files. Run `pickit doctor` to check an initialized session.

## Pick exactly what ships

History prints identifiers in **turn.file.hunk** order. Use a comma-separated list without spaces. A file ID selects all its hunks. Select both sides of a rename. The dashboard offers the same checkboxes, commit preview and recovery history. Press **?** for shortcuts.

```sh
pickit extract 1,2.1.2 --branch feature/review
pickit extract 1,2.1.2 --branch feature/review --test "npm test" --apply
git log --oneline HEAD..feature/review
```

`commit` is an alias for `extract`. Both always target a new branch from the session base. The optional trusted shell command runs only with --apply, in a disposable worktree without your ignored dependencies. Include installation in the command if needed. A failed test or patch conflict stops branch creation. Inspect each commit for dependencies and private data before pushing.

## Undo and recover

```sh
pickit undo 2                 # preview against your current files
pickit undo 2 --apply         # save a backup and reverse turn 2
pickit history                # find the backup number
pickit restore 1              # preview recovery
pickit restore 1 --apply
```

Undo and restore modify working files only. Stop other writers first. If patches overlap, review the conflict and include dependent turns where appropriate. A clean patch can still have a semantic dependency. Always inspect the result.

Session data stays under the worktree Git directory in `pickit/`, unencrypted. Ignore sensitive files before recording. One base per worktree. Use a fresh worktree to start from a different commit. See [limitations](docs/architecture.md#boundaries) and [privacy guidance](SECURITY.md).

[Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
