# Security

Use GitHub private vulnerability reporting if enabled. Otherwise open a public issue asking for a private contact, without exploit details or sensitive data. Include version and platform in the private report.

Only run Pickit in trusted local repositories. Git configuration, clean filters, LFS, external tools and shell tests can run code or access networks. Pickit itself has no telemetry or upload service. The dashboard binds to IPv4 loopback on a random port, checks Host, Origin and a per-process bearer token, and accepts no test commands. Keep the URL private and stop it with Ctrl+C.

Snapshots include tracked files and nonignored untracked files. Ignore secrets before starting. Labels, metadata and objects live unencrypted under the worktree Git directory in pickit, protected by local filesystem permissions. A new branch makes selected content and all intermediate commits available to normal Git operations. Inspect every commit before sharing. Discarding a marker does not securely erase objects.

Stop Pickit before archiving the entire pickit directory privately. Removing it loses session history and backups. Git garbage collection can prune a detached base or its objects, so retain the base commit on a normal branch. Keep independent backups. After a crash inspect git status and history before removing an abandoned empty lock directory.
