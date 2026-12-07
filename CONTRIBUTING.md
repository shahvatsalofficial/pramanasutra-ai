# Contributing

Thank you for helping improve PramanaSutra AI. Open an issue for larger changes, propose a small testable improvement, and add tests for behavior changes. Run `npm test` and `node packages/cli/bin/pramanasutra.mjs doctor` before submitting. New Agent Skills need unique frontmatter, explicit safety boundaries, reproducible outputs, and limitations. New adapters must document supported host versions and install/uninstall behavior. Do not submit proprietary assets, passwords or real customer data. License contributions under the project license. AI tools and people follow the same rules in [AGENTS.md](AGENTS.md). Current state lives in the local steering file `../steering/pramanasutra.md`. Do not commit that file.

By opening a pull request you certify the [Developer Certificate of Origin 1.1](https://developercertificate.org/) for the contribution.

## Style

JavaScript in this repository is ECMAScript modules with LF line endings. `npm run quality` is the check that must pass. It rejects an unpinned third-party GitHub Action, a generated-file drift, and a coverage drop under the floors in `package.json`. Match the surrounding file. Do not add a runtime dependency.

## Review

A change reaches `main` only as a pull request with the required CI checks green. The reviewer looks for a test when behavior changes, no customer data, and no claim the tool does not implement (no CVE feed, no Sigstore, no certification). Today the maintainer is the only reviewer. Branch protection does not require a second person. See [GOVERNANCE.md](GOVERNANCE.md).

## Small tasks for a first contribution

- Add a fixture line that should not match an existing rule, and a test that locks that false positive.
- Fix a stale sentence in `documents/pramanasutra/` and run `npm run docs`.
- Extend a rule-catalog limitation note when a test already proves the limitation.
