# Contributing to Pickit

Use Node 22.13+ and a recent Git on Linux. Run `npm ci`, `npm run lint`, `npm run build` and `npm test`. The tests use disposable repositories. Run `bash docs/demo.sh` for manual browser review. Format changed code with Prettier.

Start a focused branch and open a pull request describing the user workflow and verification. Add a regression test using synthetic data. Compare HEAD, index and worktree before and after failure. Include a link to upstream documentation and sanitized event fixtures for new adapters. Keep recording offline and explicit.
