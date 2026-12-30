# Security

Use GitHub private vulnerability reporting if enabled. Otherwise open a public issue asking for a private contact, without exploit details or sensitive data. Include version and platform in the private report.

Only run Pickit in trusted local repositories. Git configuration, clean filters, LFS, external tools and shell tests can run code or access networks. Pickit itself has no telemetry or upload service. The dashboard binds to IPv4 loopback on a random port, checks Host, Origin and a per-process bearer token, and accepts no test commands. Keep the URL private and stop it with Ctrl+C.

Snapshots include tracked files and nonignored untracked files. Ignore secrets before starting. Labels, metadata and objects live unencrypted under the worktree Git directory in pickit, protected by local filesystem permissions. A new branch makes selected content and all intermediate commits available to normal Git operations. Inspect every commit before sharing. Discarding a marker does not securely erase objects.

Stop Pickit before archiving the entire pickit directory privately. Removing it loses session history and backups. Git garbage collection can prune a detached base or its objects, so retain the base commit on a normal branch. Keep independent backups. After a crash inspect git status and history before removing an abandoned empty lock directory.

The dashboard keeps its access token and review state in browser session storage. Review drafts use turn numbers and block IDs. The theme and diff layout use local storage. The browser can restore session data when reopening tabs. Close the tab and stop the server when finished on a shared device. Fonts are bundled locally.

Exports and extracted commits can contain secrets, even in deleted lines and intermediate commits. Filename checks are advisory. The dashboard sends session data to your local browser. Downloads, redirected output and clipboard contents may remain after shutdown. A run wrapper executes the supplied command directly. Test worktrees share Git metadata with the original repository and do not sandbox untrusted scripts.

Saved selections reference local hunk IDs and patch digests. They do not redact the underlying snapshots. Checks, exported patches, CLI JSON, and the recording inspector can reveal private code. Treat preview tokens as local consistency checks. They are not authentication credentials. Three-way replay uses Git merge behavior, so only use trusted repositories and Git configuration.

Capture previews create local objects before confirmation. Staged capture reads the index, including any secrets already staged. Compare can span personal edits outside recordings. File downloads and copies contain raw Git blob data. Keep recovered files private and review them before running them.

Trace runs your command on historical code in temporary worktrees. Review old versions and use a trusted command. A worktree shares Git metadata, environment variables and your user permissions. Tests may access the network, change external files or print secrets in verbose mode. Pickit stores the latest result summary locally without the command or output. Use `pickit trace --clear` to remove that report.
