# PramanaSutra AI

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-horizontal-dark.svg">
  <img src="docs/brand/logo-horizontal-light.svg" width="320" alt="PramanaSutra AI">
</picture>

QA and release-readiness agent for Claude Code, Cursor, Codex, GitHub Copilot and Gemini CLI. It works offline. No extra API key.

[![CI](https://github.com/shahvatsalofficial/pramanasutra-ai/actions/workflows/ci.yml/badge.svg)](https://github.com/shahvatsalofficial/pramanasutra-ai/actions/workflows/ci.yml)
[![CodeQL](https://github.com/shahvatsalofficial/pramanasutra-ai/actions/workflows/codeql.yml/badge.svg)](https://github.com/shahvatsalofficial/pramanasutra-ai/actions/workflows/codeql.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-0B5D52)](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/LICENSE)
[![npm](https://img.shields.io/npm/v/pramanasutra.svg)](https://www.npmjs.com/package/pramanasutra)
[![OpenSSF Best Practices](https://www.bestpractices.dev/projects/17646/badge)](https://www.bestpractices.dev/projects/17646)
![Node](https://img.shields.io/badge/node-%E2%89%A520-339933)
![Runtime dependencies](https://img.shields.io/badge/runtime%20dependencies-0-brightgreen)

Evidence-first review with `file:line` findings. The audit is Markdown, HTML, JSON, and SARIF. No extra API key.

[Documentation](https://shahvatsalofficial.github.io/pramanasutra-ai/) · [Start here](https://shahvatsalofficial.github.io/pramanasutra-ai/00-start-here.html) · [GitHub](https://github.com/shahvatsalofficial/pramanasutra-ai) · [npm](https://www.npmjs.com/package/pramanasutra) · [shahvatsal.com](https://shahvatsal.com)

PramanaSutra AI (from *pramana*, "valid proof") is an open-source **QA and release-readiness agent**. It ships 17 portable [Agent Skills](https://agentskills.io/specification), led by **PramanaSutra Prime**, and a deterministic offline CLI. The CLI reads a repository, does not run its tests, and writes **`report.md`**, **`report.html`**, **`report.json`** and **`report.sarif.json`** of the same audit. The release gate is `NO_GO`, `REVIEW_REQUIRED` or `READY_FOR_HUMAN_APPROVAL`. A ready result still needs a person. It is never a deploy order.

`scan` and `release-check` use the same exit codes. Exit `2` is `NO_GO`, `3` is `REVIEW_REQUIRED`, `0` is `READY_FOR_HUMAN_APPROVAL`. A scan with no evidence file is `REVIEW_REQUIRED`. `--changed` lists names from `git diff` plus untracked files, relative to the scanned directory. It does not choose or run tests. Evidence dated in the future, or older than 120 days, cannot reach ready. A `.pramanasutraignore` rule that matches a test path or a glob cannot reach ready. An evidence file with no `github` object is marked **unbound**. A file that names a repository, commit, run id and workflow is marked **ci-environment**. That label is not a signature. PramanaSutra does not ask GitHub whether those four values are real.

> **No extra API key.** Skills use the IDE's own model. The CLI makes no network calls and has no telemetry. `intel verify` reads a local file and checks an Ed25519 signature you supply. It does not download a feed, and it is not Sigstore. `publish-check` reads a local directory or a local `.tar` / `.tgz` and does not upload it.

Created by **[Vatsal Shah](https://shahvatsal.com)**. Official site: [shahvatsal.com](https://shahvatsal.com). Apache-2.0. Version 0.8.3. The npm page stays on the last published tarball until `npm view pramanasutra version` matches this line. The logo is `docs/brand/logo-horizontal-light.svg` (dark variant beside it). The same files are on the docs site. The brand kit is [docs/brand/pack/brand-kit.html](docs/brand/pack/brand-kit.html). `pramanasutra faq` prints the same answers as the docs FAQ.

Version 0.5.3 flags a constant-to-itself assertion, a command that hides a failure, an expired local quarantine, a test name that both passed and failed in `.pramanasutra/history`, and a changed source file with no same-stem test. A stored baseline passed-count that drops by more than half stays in review unless strict policy blocks it. `ingest` also accepts Playwright, Cypress, k6, NUnit, xUnit, RSpec, PIT, cargo-mutants, go-mutesting, Pa11y, Dredd, lcov, Cobertura, JaCoCo, and SARIF 2.1.0 reports. Evidence may be schema 1.1.0. `schemas/evidence-1.1.0.schema.json` documents that object. A test duration list fills `sections.p95` when that key is absent. Policy `schemaVersion` stays 1.0.0. `flaky` ranks local history. `openapi-diff` compares two local OpenAPI files. None of that calls a network, uses Sigstore, or runs the target's tests.

## At a glance

![Overview: your project files, test results and policy go into the pramanasutra command, which writes four report files and an exit code. A person decides.](https://raw.githubusercontent.com/shahvatsalofficial/pramanasutra-ai/main/documents/pramanasutra/diagrams/overview.svg)

The tool never runs your tests. It reads the project and reads the test results you give it, then decides one of three outcomes.

![Release gate flowchart: a blocking finding or failing evidence is NO_GO; anything missing is REVIEW_REQUIRED; otherwise READY_FOR_HUMAN_APPROVAL, then a person decides.](https://raw.githubusercontent.com/shahvatsalofficial/pramanasutra-ai/main/documents/pramanasutra/diagrams/gate-flow.svg)

## Install

Node.js 20 or newer.

Any other repository can copy `examples/workflows/pramanasutra.yml`. The composite action installs one published `x.y.z` from npm and runs `doctor`, `scan`, `release-check`, or `ingest`. The install contacts the registry. The command stays offline and does not run that repository's tests. `scan` without evidence exits 3.

```bash
npx pramanasutra release-check --path .
```

```bash
npm install -g pramanasutra
pramanasutra release-check --path .
```

Writes `./pramanasutra-reports/report.md`, `report.html`, `report.json` and `report.sarif.json` in the current directory. Exit `2` is `NO_GO`, `3` is `REVIEW_REQUIRED`, `0` is `READY_FOR_HUMAN_APPROVAL`. `scan` and `release-check` use that mapping. Exit 0 still needs passing evidence.

```bash
npx pramanasutra init --ide cursor --target .
```

`--ide` is `claude`, `cursor`, `codex`, `gemini`, `copilot`, `generic` or `all`.

From a clone of the repository:

```bash
node packages/cli/bin/pramanasutra.mjs doctor
node packages/cli/bin/pramanasutra.mjs release-check --path fixtures/focused-test --no-report
node packages/cli/bin/pramanasutra.mjs release-check --path fixtures/clean-project --evidence fixtures/clean-project/evidence.json --no-report
npm test
```

The first check exits 2. The second exits 0.

`ingest` turns a JUnit, TRX, TAP, Jest, Mocha, pytest, Go, axe, Lighthouse or Stryker report into evidence JSON. It does not run that tool. `attest` writes a local sha256 of those bytes, or with `--key` an Ed25519 signature in an in-toto DSSE envelope that `verify --pubkey` checks offline. It is not Sigstore. `passport` writes an unsigned summary. `export` writes a control-name map. That map is not a certification. `ask` and `mcp` read a local report. They do not call a model or a CVE feed.

Pattern checks in a scan can flag a credential-shaped string, an unpinned GitHub Action, hidden Unicode, a Node 16 or 18 engine range, `0.0.0.0/0` in Terraform, a `FROM` line that uses `:latest`, and a database URL that includes a password. No CVE database, cloud account or database is contacted. A workspace `packages/*` package with no detected tests cannot reach ready.

Docker and Homebrew files are in the repository. The image is not published to a registry. `packaging/homebrew/pramanasutra.rb` points at the 0.8.1 npm tarball and the sha256 measured from that file on 2026-12-16. The formula is not in a tap, and `brew install` was not run. `node scripts/build-sea.mjs` builds one executable and runs `doctor`. `node scripts/passport-pdf.mjs` prints an HTML file to PDF with Edge or Chrome. The CLI itself does not write a PDF.

## Why

| Problem | What PramanaSutra does |
|---|---|
| An assistant says the tests passed without running them | Static findings and supplied evidence stay in different sections. The gate cannot go ready without a valid evidence file |
| `test.only` slips into main | `FOCUSED_TEST` cites `file:line` and the default policy returns `NO_GO` |
| A green board hides what was not checked | Every report lists capabilities as executed, not-run, not-supported, or evidence-supplied |
| Another key, another bill | Zero runtime dependencies |

## Proof

| Evidence | Result |
|---|---|
| Unit tests on the captured Windows run | **43 tests, 43 passed, 0 failed, 0 skipped**. The symlink test uses a directory junction when Windows refuses a symlink. [test-results.txt](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/documents/pramanasutra/proof/test-results.txt) |
| Labeled fixtures | 6 of 6 match the expected rules and decision. Precision and recall are 1 **on those author-written fixtures**, which is a regression lock, not field accuracy. [eval-results.json](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/documents/pramanasutra/proof/eval-results.json) |
| This repository, with that test output as evidence | `READY_FOR_HUMAN_APPROVAL`, 0 findings, after `fixtures/` and `examples/sample-app/` were excluded and named in the report. [Audit Markdown](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/documents/pramanasutra/audit/report.md), [audit HTML](https://shahvatsalofficial.github.io/pramanasutra-ai/audit/report.html) |
| Required CI | Ubuntu and Windows, Node 20, 22 and 24, then the same release gate. [Actions](https://github.com/shahvatsalofficial/pramanasutra-ai/actions) |
| macOS in GitHub Actions | Not scheduled. Jobs were cancelled with zero steps: [41884015367](https://github.com/shahvatsalofficial/pramanasutra-ai/actions/runs/41884015367) (queued) and [42098256304](https://github.com/shahvatsalofficial/pramanasutra-ai/actions/runs/42098256304) (cancelled in about a second, no runner). That is not a test result |
| Runtime dependencies | 0 |
| Network calls by the CLI | 0 |

Not yet proven: live behavior in each IDE, accuracy on large real repositories, an independent security review, trademark clearance. Details: [testing and proof](https://shahvatsalofficial.github.io/pramanasutra-ai/11-testing-and-proof.html) and [legal](https://shahvatsalofficial.github.io/pramanasutra-ai/10-legal-and-compliance.html).

## Reports

Every `scan` and `release-check` writes the four files together unless you pass `--no-report`. Default directory: `./pramanasutra-reports` in the current working directory, not inside the scanned tree.

| File | Use |
|---|---|
| `report.md` | Pull requests and plain reading |
| `report.html` | Browser. No remote assets. Light, dark, print |
| `report.json` | CI and scripts. Schema 1.0.0 |
| `report.sarif.json` | SARIF 2.1.0. The file is written locally. Nothing uploads it |

`--changed` adds a changed-file list when `git diff` works. A directory that is not a Git checkout says `git diff was not available for this directory, so no changed-file list was collected.`

Open a finished example: [Markdown](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/documents/pramanasutra/samples/focused-test/report.md), [HTML](https://shahvatsalofficial.github.io/pramanasutra-ai/samples/focused-test/report.html). How to read them: [CLI and reports](https://shahvatsalofficial.github.io/pramanasutra-ai/06-cli-and-reports.html).

## Real-world scenarios

Eight true stories with the real terminal output: a stray `test.only`, an AI that says "all tests pass", a pull-request gate, piled-up skipped tests, a pasted JSON, a legacy service, hostile file names, and teaching your IDE. [Read the scenarios](https://shahvatsalofficial.github.io/pramanasutra-ai/16-real-world-scenarios.html).

![Before and after fixing a test.only: 1 of 2 tests run, then 2 of 2, and the gate moves from NO_GO to ready for a human](https://raw.githubusercontent.com/shahvatsalofficial/pramanasutra-ai/main/documents/pramanasutra/diagrams/scenario-focused-test.svg)

## Configure the gate

Put `pramanasutra.config.json` at the project root, or run `pramanasutra config init --path . --preset balanced`. Unknown keys fail. `--policy` wins over the file. `--no-config` ignores it.

| Preset | What it changes from the default policy |
|---|---|
| `startup` | `requireCi` and `requireLicense` are false. |
| `balanced` | No extra flags. This is the default policy with a name. |
| `oss-maintainer` | `blockOnSkippedTests` and `blockOnHygiene` are true. |
| `strict` | Those two, plus `blockOnTestCountDrop` and `blockOnFlakyPass`. |
| `regulated` | Strict, plus line coverage 80, branch coverage 70, skip age 14 days, intel age 3 days. |

A waiver needs a rule, a path glob, a reason of 10 to 500 characters, an owner, and an expiry within 366 days. It cannot allow automated deployment or drop the human approval.

## Troubleshooting

| What you see | What to do |
|---|---|
| `PS-E001` | Unknown command. Run `pramanasutra help`. |
| `PS-E005` | The policy or config has a bad key. The message names it. |
| Exit 2 | `NO_GO`. Read the finding. A Breaking changelog heading on a non-major version is one of these. |
| Exit 3 | `REVIEW_REQUIRED`. Usually no evidence file. |
| `pramanasutra explain PS-E000` | Prints the code, the fix, and the docs link. |

## Release workflow (0.8.1)

Opt-in, offline, no new dependencies. Config and presets, waivers, a baseline, `--hygiene` (including engines, runbook, and a breaking heading without a major bump), `--history`, `workspaces` (npm, pnpm, yarn, lerna, Nx, Turborepo, Go, Cargo, Maven, Gradle, Bazel, .NET), a Release Passport, and `--format junit|codequality|github|sonar|comment`. `comment` is the pull-request comment body. See `CHANGELOG.md` for what is not claimed, and `ROLLBACK.md` plus `RUNBOOK.md` when a release is bad.
## Release gate

| Decision | Exit | Meaning |
|---|---|---|
| `NO_GO` | 2 | Blocking static finding, or supplied evidence shows failure |
| `REVIEW_REQUIRED` | 3 | Evidence missing, untrusted, empty, or scan incomplete, or policy requires tests, CI or a license that were not found |
| `READY_FOR_HUMAN_APPROVAL` | 0 | Passing `local-executed` or `ci-ingested` evidence and clean policy checks. A human still approves |

`external-unverified` evidence cannot reach ready. The gate object always has `automatedDeploymentAuthorized: false`.

## Skills

`pramanasutra-prime` plus strategy, unit, flow, api, visual, access, load, data, secure, regression, flake, defect, pipeline, release, evidence, verify. Each `## Safe workflow` is a different procedure. They are instructions. They do not run tests, open a browser, or sign evidence. Canonical source: [`.agents/skills`](https://github.com/shahvatsalofficial/pramanasutra-ai/tree/main/.agents/skills). Catalog: [skills and agents](https://shahvatsalofficial.github.io/pramanasutra-ai/08-skills-and-agents.html).

These directories are notes, not programs: `packages/runner`, `packages/server`, `packages/reporter`, `packages/quality-gates`, `packages/release`, `packages/impact`, `packages/integrators`, `packages/evidence`, `packages/discovery`, `packages/core`, `packages/static-audit`, `packages/test-generation`. The CLI does not import them.

| Host | Skill path | Verified live? |
|---|---|---|
| Claude Code | `.claude/skills` | No |
| Cursor | `.cursor/skills` | No |
| OpenAI Codex | `.agents/skills` | No |
| GitHub Copilot | `.github/skills` | No |
| Gemini CLI | `.gemini/skills` | No |

## Documentation

The maintained pack is [documents/pramanasutra](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/documents/pramanasutra/00-start-here.md). The same pages as HTML: [GitHub Pages](https://shahvatsalofficial.github.io/pramanasutra-ai/).

| | |
|---|---|
| Executive | [01](https://shahvatsalofficial.github.io/pramanasutra-ai/01-executive-summary.html) |
| Functional spec | [02](https://shahvatsalofficial.github.io/pramanasutra-ai/02-functional-specification.html) |
| Architecture | [03](https://shahvatsalofficial.github.io/pramanasutra-ai/03-architecture.html) |
| Technical reference | [04](https://shahvatsalofficial.github.io/pramanasutra-ai/04-technical-reference.html) |
| User guide | [05](https://shahvatsalofficial.github.io/pramanasutra-ai/05-user-guide.html) |
| Real-world scenarios | [16](https://shahvatsalofficial.github.io/pramanasutra-ai/16-real-world-scenarios.html) |
| Security | [09](https://shahvatsalofficial.github.io/pramanasutra-ai/09-security-and-privacy.html) |
| Legal | [10](https://shahvatsalofficial.github.io/pramanasutra-ai/10-legal-and-compliance.html) |
| Roadmap | [13](https://shahvatsalofficial.github.io/pramanasutra-ai/13-roadmap-and-status.html) |
| FAQ | [14](https://shahvatsalofficial.github.io/pramanasutra-ai/14-faq-and-glossary.html) |

Machine-readable summary: [llms.txt](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/llms.txt).

## Legal

Apache-2.0 ([LICENSE](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/LICENSE), [NOTICE](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/NOTICE)). No runtime dependencies ([third-party notices](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/THIRD_PARTY_NOTICES.md)). Claude, Cursor, OpenAI, Codex, GitHub, Copilot, Gemini and other product names belong to their owners. This project is not affiliated with or endorsed by them. "PramanaSutra" is not claimed as a registered trademark and has not been clearance-searched. Output is decision support, not a certification and not legal advice. Provided "AS IS". Full notice: [legal and compliance](https://shahvatsalofficial.github.io/pramanasutra-ai/10-legal-and-compliance.html).

## Contributing

[Maintainer guide](https://shahvatsalofficial.github.io/pramanasutra-ai/15-maintainer-guide.html), [CONTRIBUTING.md](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/CONTRIBUTING.md), [report a bug](https://github.com/shahvatsalofficial/pramanasutra-ai/issues), [SECURITY.md](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/SECURITY.md). Citation: [CITATION.cff](https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/CITATION.cff).
