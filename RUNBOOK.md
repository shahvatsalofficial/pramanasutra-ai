# Runbook

When a release of this repository is bad:

1. Read `ROLLBACK.md`. Do not unpublish the npm package.
2. Open a revert pull request. Do not force-push `main`.
3. Pin consumers of the composite Action to the last good tag.

This file is the runbook the hygiene check looks for. It is not a pager integration.
