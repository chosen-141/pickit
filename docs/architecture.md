# Architecture and recovery

1. The CLI resolves the worktree root and serializes access through a directory lock. A session pins the current commit ID. Start captures a before tree. Checkpoint captures the after tree and closes the marker. Between-turn changes are outside both patches. Metadata is written via temporary file and rename.
2. A temporary index reads HEAD and staged entries, then Git stages the visible working tree in that private index. New Git objects use a private directory with the normal object store as an alternate. History computes binary-capable full-index diffs on demand. Byte-preserving splits isolate text hunks. Creations, deletions, mode changes and binary patches are atomic per file. Renames appear as deletion plus creation. Select both.
3. Extraction starts at the base tree. Git applies each selected patch to the isolated index in order. Each selected turn produces a commit with a generic or edited subject unless squashed. Preview uses tree differences without writing commits. Export emits the final binary-capable diff against the base. An optional shell command runs in a disposable detached worktree. On success only objects reachable from the selected tip beyond the base are packed into the normal store. Atomic ref creation requires a nonexistent branch. Failed tests can be retried without touching the original checkout.
4. Undo starts at a fresh working snapshot and applies inverse patches in reverse order. Restore reverses the net change saved in a numbered backup. Both simulate first, check the snapshot again, record before and intended after trees, then use Git apply with a check against the live files. No reset or checkout occurs. If live application fails, a backup entry can describe an attempted operation. Inspect the preview and current files before restoring. Git working tree writes are not crash-atomic.
5. To recover a single file manually, use the before ID from history --json and a new output path outside the repository.

```sh
store=$(git rev-parse --absolute-git-dir)/pickit
objects=$(git rev-parse --path-format=absolute --git-path objects)
GIT_OBJECT_DIRECTORY="$store/objects" GIT_ALTERNATE_OBJECT_DIRECTORIES="$objects" \
  git show '<before-id>:src/file.ts' > /path/to/new-copy.ts
```

## Boundaries

Each worktree has a default session and optional named sessions. A current-session file selects a timeline. Finish the active marker before switching. Use another worktree for a new base. No history inference, semantic dependency graph, sparse checkout, unresolved merges or submodule support. Binary and generated files can be large. Git subprocess buffers cap each result at 128 MiB. The dashboard loads all recorded diffs in memory. Keep sessions short.

Git context can reject independent edits near a skipped change or match repeated lines at an offset. Undo and recovery reject reported offset matches during simulation. This conservative check can also reject safe line moves. Inspect previews and run tests. File filters, line endings, Git attributes and working tree changes during application can affect results. Stop other writers first. Snapshots represent Git content, excluding ignored untracked files, empty directories, ownership and most filesystem metadata.
