# Compatibility and research

Pickit records the delta inside an interval. Use one writer per worktree. A human edit during a turn is indistinguishable from an agent edit. A change between turns is excluded from extraction unless a later selected patch depends on it, in which case replay may conflict. There is no reliable mapping from a preexisting dirty tree to historical prompts.

| Assistant | Upstream interface | Pickit support |
| --- | --- | --- |
| [Claude Code](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md) | [Hooks](https://code.claude.com/docs/en/hooks) including UserPromptSubmit and Stop | Manual markers, experimental JSON adapter |
| [Codex CLI](https://developers.openai.com/codex/hooks) | UserPromptSubmit, Stop, session_id and turn-scoped fields | Manual markers, experimental JSON adapter |
| [Cursor](https://cursor.com/docs/agent/hooks) | The docs URL redirected to different product branding during research. Verify the installed version before relying on event names. | Manual markers |
| [Copilot](https://docs.github.com/en/copilot/reference/hooks-configuration) | Agent lifecycle events vary by surface | Manual markers |
| Other assistants and editors | A local checkout with explicit boundaries | Manual markers |

## Experimental hook setup

### Managed setup in 0.7.0

Start with a trusted project with a commit and a persistent `pickit` executable on the assistant’s PATH. Run `pickit hooks install claude` for `.claude/settings.local.json` or `pickit hooks install codex` for `.codex/hooks.json`. No separate init is needed. Installation merges command groups into strict JSON and reformats it. Existing settings are backed up under the worktree Git directory in `pickit/`. Backups may contain secrets. Avoid concurrent settings edits. Check Git status and keep private configuration out of commits.

Restart your assistant, review its trust prompts and check the hooks in its settings. Use `pickit hooks status codex` (or `claude`) to count configured handlers. This cannot verify trust, PATH or event delivery. Make a small edit through the assistant. Run `pickit history` and `pickit diff 1` in a fresh session. Empty intervals are skipped. Use `pickit hooks remove codex` or `pickit hooks remove claude` to remove unchanged managed groups. Review manually edited handlers separately. Restart again.

### Interrupted turns

Stop all writers. Run `pickit status` and `pickit recover`. Inspect the **whole** diff before using the printed confirmation command. It rejects a changed preview. Recovery keeps the edits as one combined interval and cannot infer authorship. To discard just the marker use `pickit cancel`. Neither operation rewrites your files. If HEAD changed, avoid resetting your work. Cancel and use `pickit new NAME` at the new base. An unmatched Stop cannot reconstruct a missing start.

### Custom integration

After init, add these command handlers to the installed assistant's supported hook configuration, merging existing settings. Use an absolute executable path and a project-specific configuration. This example assumes the linked CLI is on the hook PATH. Check the upstream documentation for settings location, trust and enablement. Run in a disposable repository first. Live assistant versions have not been certified.

```json
{
  "hooks": {
    "UserPromptSubmit": [{"hooks":[{"type":"command","command":"pickit hook"}]}],
    "Stop": [{"hooks":[{"type":"command","command":"pickit hook"}]}]
  }
}
```

Pickit reads JSON on stdin and pairs the events by hashed session and optional turn ID. Both events must have matching identifiers and execute inside the same worktree. By default it uses a numbered label. Use `pickit hook --include-prompt` at submission only to store prompt text locally. Avoid sensitive prompts. Check history after the first turn. Interruptions, continuations, background jobs and subagents may break event pairing. Cancel a stale marker, review files, then use manual boundaries. Avoid combining hooks and manual recording for the same turn.

## Design references

- [Git AI](https://github.com/git-ai-project/git-ai) links line attribution to agents, models and prompts. Attribution alone cannot recover a missing before tree.
- [Turnback](https://github.com/MFaizR77/turnback) emphasizes an undo history across agents and shell operations. [UndoLane](https://github.com/baozibao728-cmd/UndoLane) explores selective undo while preserving later human work.
- [Entire](https://docs.entire.io/) links sessions, checkpoints and commits for review. [GitButler](https://docs.gitbutler.com/features/branch-management/virtual-branches) organizes work across parallel branches.
- [Git apply](https://git-scm.com/docs/git-apply) and [Git worktree](https://git-scm.com/docs/git-worktree) provide native patch validation and isolated test checkouts.

Pickit's focus is choosing recorded intervals and individual hunks for a fresh local branch, keeping a reviewable commit per selected turn. These comparisons describe design goals from public materials, not comparative testing.
