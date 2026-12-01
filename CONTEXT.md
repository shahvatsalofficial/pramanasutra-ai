# Context

Shared memory between Claude Code, Cursor, Antigravity and people. Rules are in [`AGENTS.md`](AGENTS.md). Keep this file short: current facts, open items, and a log. Check facts before relying on them; this file is public, so no secrets or personal data.

## State on 2026-12-01

| Thing | State | How to check |
|---|---|---|
| Version on `main` | 0.3.7 | `package.json` |
| npm `latest` | 0.3.6, published by hand, no provenance attestation | `npm view pramanasutra version` |
| GitHub Release | newest is v0.3.5; none for 0.3.6 or 0.3.7 | `gh release list` |
| Publish workflow | has not succeeded; last run failed on npm authentication (16 November) | `gh run list -w Publish` |
| CI, CodeQL, Pages | green on `2c9fa6b` | `gh run list` |
| Branch protection on `main` | none | GitHub settings |
| Docs site | https://shahvatsalofficial.github.io/pramanasutra-ai/ , built from `docs/` | open it |

## Open items

1. Publish 0.3.7 to npm. Owner step.
2. Owner: add the npm trusted publisher (repository `shahvatsalofficial/pramanasutra-ai`, workflow `publish.yml`) so a GitHub Release publishes with provenance.
3. Create GitHub Releases for new versions after item 2, otherwise the Publish run fails again.
4. Next feature: JUnit XML evidence ingestion, so evidence is generated instead of typed.
5. Not proven: skills loaded inside each AI IDE; accuracy on large real repositories; independent security review; trademark clearance; macOS in CI.
6. Docs: not every page has been checked at phone width. Older `docs/*.md` files are stale.
7. `scripts/make-diagrams.mjs` shows a fixed commit id and test count in the results graph.

## Log

Newest first. One line per work session: date, tool, what changed, what was not verified.

- 2026-12-01, Claude Code: shared `AGENTS.md`, this file, `release:prep` script, release chapter rewritten.
- 2026-11-24, Claude Code: 0.3.7 website redesign, light default, dark toggle, mobile layout; callout style fix.
- 2026-11-23, Claude Code: 0.3.6 diagrams and real-world scenarios chapter.
