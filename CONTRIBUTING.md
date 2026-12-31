# Contributing to Pickit

Use Node 22.13+ and a recent Git on Linux. Run `npm ci`, `npm run lint`, `npm run build` and `npm test`. The tests use disposable repositories. Run `bash docs/demo.sh` for manual browser review. Format changed code with Prettier.

Start a focused branch and open a pull request describing the user workflow and verification. Add a regression test using synthetic data. Compare HEAD, index and worktree before and after failure. Include a link to upstream documentation and sanitized event fixtures for new adapters. Keep recording offline and explicit.

For browser coverage, run `npx playwright install chromium --only-shell` followed by `npm run test:browser`, or point CHROMIUM_PATH at an existing Chromium executable. The test creates a temporary demo repository, checks actual Git history and removes its fixture.

Maintainers release on GitHub through a push to main whose entire commit message is `Publish vX.Y.Z` matching package.json and the first changelog section. The release job waits for all checks and verifies the package checksum. It has no npm publishing step.

The CI matrix runs lint, build and Git tests on Linux (Node 22 and 24), macOS (Node 24) and Windows (Node 24). Chromium coverage runs on Linux. Keep shell fixtures portable by using Node for test commands. Pin line-ending settings only in disposable fixtures, never in a contributor's global Git configuration.

## Landing page

Run `npm ci` and `npm run build:site`. Deploy the contents of `site-dist/` to a static host. Relative assets support a project subdirectory. Use HTTPS for clipboard access. The four-turn example runs entirely in the browser. Run `npx vite preview site --outDir ../site-dist` to review it locally.

## npm release

After the matrix passes, download the matching package artifact from Verify. Verify SHA256SUMS, check `npm whoami` and confirm permission for the chosen-141 scope. Run `npm publish ./chosen-141-pickit-0.7.0.tgz --access public --dry-run` and review its contents. Publish that same file without `--dry-run` from the authorized account. Test `npx @chosen-141/pickit demo` from a fresh directory and cache before updating the README and site commands. Never use the unscoped name.
