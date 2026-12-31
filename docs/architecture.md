# Architecture and recovery

1. The CLI resolves the worktree root and serializes access through a directory lock. A session pins the current commit ID. Start captures a before tree. Checkpoint captures the after tree and closes the marker. Between-turn changes are outside both patches. Metadata is written via temporary file and rename.
2. An empty temporary index imports the current staged entries, then Git stages the visible working tree in that private index. New Git objects use a private directory with the normal object store as an alternate. History computes binary-capable full-index diffs on demand. Byte-preserving splits isolate text hunks. Creations, deletions, mode changes and binary patches are atomic per file. Renames appear as deletion plus creation. Select both.
3. Extraction starts at the base tree. Git applies each selected patch to the isolated index in order. Each selected turn produces a commit with a generic or edited subject unless squashed. Preview uses tree differences without writing commits. Export emits the final binary-capable diff against the base. An optional shell command runs in a disposable detached worktree. On success only objects reachable from the selected tip beyond the base are packed into the normal store. Atomic ref creation requires a nonexistent branch. Failed tests can be retried without touching the original checkout.
4. Undo starts at a fresh working snapshot and applies inverse patches in reverse order. Restore reverses the net change saved in a numbered backup. Both simulate first, check the snapshot again, record before and intended after trees, then use Git apply with a check against the live files. No reset or checkout occurs. If live application fails, a backup entry can describe an attempted operation. Inspect the preview and current files before restoring. Git working tree writes are not crash-atomic.
5. To recover a file, run `pickit copy before:3 src/file.ts --output ../recovered.ts` or download a copy in Compare. Pickit resolves a literal path in a recorded tree, checks the mode and reads the blob by object ID. CLI output uses exclusive creation.

## Captures and test history

Capture uses the session base as the before tree. For staged changes, Git writes the tree from a private copy of the index, preserving intent-to-add semantics. For working changes, it uses the regular working snapshot. Confirmation can bind the source, session revision and both tree IDs. The optional capture field distinguishes these turns from recorded intervals.

Trace creates temporary commits in the private object store and checks them out in detached worktrees. The recorder lock is released while commands execute. Before saving a report Pickit verifies the session name, base and recorded turns again. The session accepts earlier recordings without reports. A report describes only the tested range. Clearing the report leaves the snapshots intact.

## Replaying a selection

The starting commit defaults to the session base. An explicit local target is resolved to a commit before replay. The preview token binds the resolved commit, options, session state, tree IDs and planned commits. A CLI user can require the same preview via `--expect`. The dashboard checks the token when applying.

Forward replay first attempts an exact patch in the private index. On a failure or offset match, it restores that index to its previous tree and retries ordinary text patches via Git’s three-way apply using full blob IDs. Other patches must still apply directly. Failed merges leave no conflict markers in the user checkout. A turn already fully present on the target stops replay. Undo and restore never fall back to three-way merging.

After a forward conflict Pickit considers overlapping paths from up to 40 earlier turns. It tries up to eight revised selections, including individual hunks and groups. Each attempt starts from the target and repeats the entire replay without running tests, creating branches or updating the saved selection. These suggestions establish patch compatibility only.

## Multi-branch publication

Each destination reuses the extraction planner, beginning with a fresh private index at the common base. The combined preview token binds the ordered plan tokens and optional test command. Application repeats the plans, builds commits in the private object directory and runs any requested test against each proposed tip.

After verification, Pickit imports a pack containing objects reachable from the new tips beyond the common base. It submits all branch creations together through `git update-ref --stdin`, including a check on the starting reference when selected with `--onto`. A late collision fails the transaction. A failed reference update can leave unreachable Git objects until garbage collection. The reference transaction cannot undo external effects of a test command.

## Boundaries

Each worktree has a default session and optional named sessions. A current-session file selects a timeline. Finish the active marker before switching. Create another session to record a new base. No history inference, semantic dependency graph, sparse checkout, unresolved merges or submodule support. Binary and generated files can be large. Git subprocess buffers cap each result at 128 MiB. Dashboard history caches up to 512 turn summaries and 512 lists of intervening paths per server process. The browser requests the focused diff separately. Initial summary generation still reads the patches. Large individual turns, previews and CLI history can use significant memory.

Git context can reject independent edits near a skipped change or match repeated lines at an offset. Undo and recovery reject reported offset matches during simulation. This conservative check can also reject safe line moves. Inspect previews and run tests. File filters, line endings, Git attributes and working tree changes during application can affect results. Stop other writers first. Snapshots represent Git content, excluding ignored untracked files, empty directories, ownership and most filesystem metadata.
