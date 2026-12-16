# Roadmap and status

<!-- summary: Honest status of PramanaSutra AI 0.7.5. Implemented, planned, and explicitly not claimed. -->

Status words mean only what they say. **Implemented** has a command or file and a test or a committed artifact. **Planned** is a directory, a sentence, or an intention. It does not run. **Not claimed** is something people might assume that this project refuses.

## Implemented in 0.7.5

`publish-check` reads a local directory or a local `.tar` / `.tgz`. A `.env` entry and a source map that matches a secret pattern are high findings. The value is not stored. A checksum failure, a bad gzip stream, or a missing archive file is also a high finding, so a broken package is not a silent pass. `fixtures/intel/cloud/<provider>/<iac>/` has a bad file and an ok file for every cloud rule. `fixtures/intel/cloud/parity/` is the two-environment sample.

Still no osv-scanner agreement on 20 repositories, no inventory of 50 repositories, no endoflife.date spot-check of 50 products, no Sigstore, no `verify --github`, no completed nightly cron run, no Slack delivery, and no recorded smoke test in Claude Code, Cursor, and Codex. The intel ADR is not linked from ArchSutra or VigilSutra. OpenSSF Gold is not earned. Scorecard is not 10.

## Implemented in 0.7.4

`intel verify` checks a local Ed25519 signature and bundle age. `release-check --intel` is opt-in. A missing, stale, tampered, or partial bundle is `REVIEW_REQUIRED`. Exact-version advisory match records `not-in-bundle` separately from `no-known-issue`. `brief` prints new advisory ids only. `publish-check` flags a packaged `.env` or a source map that matches a secret pattern, and the value is not copied. `agent-scan` flags 15 hostile patterns and writes SARIF. `init --dry-run` writes nothing. `init --uninstall` removes files whose SHA-256 still matches `.pramanasutra/installed.json`. Pipeline, database, and cloud rules are text patterns with provider links on the cloud rules. The secret corpus in `tests/intel.test.mjs` is 100 author-written secrets and 100 decoys, precision 1 and recall 1, and that is not field accuracy. Twenty real workflow files under `fixtures/intel/real-workflows` are counted per rule. That count is not a precision study.

Still no osv-scanner agreement on 20 repositories, no inventory of 50 repositories, no endoflife.date spot-check of 50 products, no Sigstore, no `verify --github`, no Slack delivery, and no recorded smoke test in Claude Code, Cursor, and Codex. OpenSSF Gold is not earned. Scorecard is not 10.

## Implemented in 0.7.3

`.github/actions/pramanasutra` installs one strict `x.y.z` from npm and runs `doctor`, `scan`, `release-check`, or `ingest`. `examples/workflows/pramanasutra.yml` is the file another repository copies. The install contacts the npm registry. The command does not, and it does not run that repository's tests. Still no public-sample corpus, no seven-ecosystem sample CI, and no coverage-guided fuzzer.

## Implemented in 0.7.2

`scripts/ci-gate.mjs` reads the Node TAP reporter on stdout through `ingestText`. It no longer matches the spec-reporter summary with a regular expression. An unreadable report or a test process that did not exit still refuses to invent counts. Still no public-sample corpus, no seven-ecosystem sample CI, and no coverage-guided fuzzer.

## Implemented in 0.7.1

`release-check --policy` sends `maxSkipAgeDays` into skip aging. Without that key the scan still uses 30 days. The smell-rules fixture is asserted for the six smell rule ids. Still no 20-repository precision figure and no hosted history import.

## Implemented in 0.7.0

`ingest` reads local SARIF 2.1.0. Error results fail the evidence. Lighthouse writes `sections.lighthouse`. A duration list without `sections.p95` gets the nearest-rank 95th percentile. `schemas/evidence-1.1.0.schema.json` documents evidence 1.0.0 and 1.1.0. The loader in `evidence.mjs` is still the check that runs. Policy `schemaVersion` stays `1.0.0`. Still no Sigstore, no `verify --github`, no coverage-guided fuzzer, no 20-repository precision figure, and no 10-pull-request accuracy figure.

## Implemented in 0.6.0

Evidence schema `1.1.0` is accepted next to `1.0.0`. Ingest reads lcov, Cobertura, and JaCoCo into covered and missed counts plus line and branch percents. Policy can require those percents, a mutation score, and section minimums. A retried pass can block under `blockOnFlakyPass`. Duration outliers stay inconclusive. `flaky`, skip age from `git blame`, a JS/TS import impact file, smell lines, and `openapi-diff` are offline. Survivor lines from Stryker and PIT appear in Markdown, HTML, and SARIF. Diff coverage is only a supplied percent. No Sigstore, no `verify --github`, no 20-repository precision figure, no 10-pull-request accuracy figure, no coverage-guided fuzzer. Policy `schemaVersion` stays `1.0.0`.

## Implemented in 0.5.7

`--help` and `-h` work after a subcommand, for example `attest --help`, and print the full usage with exit 0. Before 0.5.7 they printed the subcommand's usage error and exited 1. Tested for attest, verify, ingest, scan and release-check.

## Implemented in 0.5.6

`attest --key <ed25519-private.pem>` writes an in-toto Statement inside a DSSE envelope, signed with a key you supply (Node `crypto`, no new dependency). `verify` and `release-check` take `--pubkey <ed25519-public.pem>` and check the signature and the evidence digest offline. A changed evidence file, a wrong key, or a missing `--pubkey` fails. This is a signature by a key you choose. It is not Sigstore keyless signing, it does not prove who holds the key, it is not `verify --github`, and the strict policy still accepts a matching local hash as before. Schema stays `1.0.0`.

## Implemented in 0.5.5

`ingest` also reads go-mutesting output, Pa11y JSON and Dredd JSON, for 21 report formats. A seeded random-input test (3000 rounds, fixed seed) checks that `ingestText` throws an `Error` or returns non-negative integer counts. It is not a coverage-guided fuzzer and not OSS-Fuzz. Still no coverage percent, mutation-score policy, OpenAPI diff, Sigstore, or study on real repositories.

## Implemented in 0.5.4

`ingest` also reads NUnit XML, xUnit XML, RSpec JSON, PIT `mutations.xml`, and cargo-mutants `outcomes.json`. A surviving PIT mutant, an uncovered PIT mutant, or a missed cargo-mutants mutant is a failing count and the gate is `NO_GO`. That is a killed-versus-missed count, not a mutation-score threshold. Still no lcov, Cobertura, JaCoCo, fuzzer, Sigstore, or study on real repositories. Schema stays `1.0.0`.

## Implemented in 0.5.3

`WEAK_ASSERTION` flags a constant compared with itself. `HIDES_FAILURE` flags a command or workflow that hides a test failure. `.pramanasutra/baseline.json` records a passed count. A new evidence file below half of that count stays `REVIEW_REQUIRED` unless `blockOnTestCountDrop` is true, which `policies/strict.json` sets, and then the gate is `NO_GO`. An expired entry in `.pramanasutra/quarantine.json` is `QUARANTINE_EXPIRED`. Up to 20 files in `.pramanasutra/history` are compared locally: the same test name as both `pass` and `fail` is `FLAKY_TEST`. `--changed` adds `CHANGED_WITHOUT_TEST` when a changed source file has no test file with the same stem. That match is a file name, not a call graph. `ingest` also reads Playwright JSON, Cypress JSON, and a k6 summary whose threshold is false. Still not Sigstore. Still not a fuzzer. Still not a coverage percent. Still not a study of real pull requests. Schema stays `1.0.0`.

## Implemented in 0.5.2

The table below started at 0.3.7. Those rows are still true. Since then the CLI also has `ingest`, `attest`, `verify --attestation`, `passport`, `export`, `ask` and `mcp`. `attest` is a local hash of the evidence bytes. It is not Sigstore and not a signature. The unscoped npm package `pramanasutra` was published at 0.5.0. This tree is 0.5.3. Confirm the registry with `npm view pramanasutra version`. A `.pramanasutraignore` line that starts with `!` restores a path a previous rule hid. `--changed --base <ref>` adds `ref...HEAD`. `.feature`, `.robot`, `.jmx`, and a Rust file with `#[cfg(test)]` count as tests. `Makefile` and the other named build files count as manifests. `npm run quality` fails if the start page version drifts or a placeholder `packages/*` readme drops the word planned. The logo files in `docs/brand/` are the README lockup and the mark in the docs header. OpenSSF badge level is Passing. Silver is unmet because one account publishes npm. Gold is not submitted. Scorecard is not 10.

## Implemented in 0.3.7

| Capability | Evidence |
|---|---|
| CLI: version, doctor, agents, scan, release-check, verify, init | `packages/cli`, `npm test` |
| Offline static rules in the [catalog](07-rule-catalog.md), including CircleCI, Buildkite, Drone and Woodpecker file names | Unit tests and six fixtures |
| Evidence ingestion and fail-closed policy | Unit tests, `policies/` |
| Evidence binding sentence: `none`, `unbound`, or `ci-environment` | Unit test. `ci-environment` is not a signature |
| `report.md`, `report.html`, `report.json`, `report.sarif.json` written together | Unit tests, `samples/`, `audit/` |
| `--changed` lists `git diff` names and says when git is unavailable | Unit test. Not a test selector |
| `scan` and `release-check` exit 2 or 3 for a failing gate. Exit 0 is `READY_FOR_HUMAN_APPROVAL` only | Help text and `packages/cli/bin/pramanasutra.mjs` |
| `.pramanasutraignore` | Unit test, this repo's ignore file |
| 17 skills with distinct Safe workflow sections | Installer tests and the uniqueness assertion |
| Required CI on Ubuntu and Windows, Node 20, 22 and 24, with a real release gate | `.github/workflows/ci.yml` |
| CI gate writes `github` when the four `GITHUB_*` variables exist | `scripts/ci-gate.mjs` |
| macOS in GitHub Actions | Not scheduled. Runs 41884015367 and 42098256304 cancelled with zero steps |
| CodeQL workflow | `.github/workflows/codeql.yml` |
| Documentation site with a product front page plus this handbook | `scripts/build-docs.mjs` |
| Public GitHub repository | `https://github.com/shahvatsalofficial/pramanasutra-ai` |
| npm publish workflow | `.github/workflows/publish.yml`. It has not been proven by a green run. A GitHub Release is what starts it, and npm must already list this repo as a trusted publisher |

## Planned

These README-level packages exist as notes only. The CLI does not import them.

| Item | Not yet |
|---|---|
| Executing the target's tests | Would run arbitrary code. Needs an explicit, separate, opt-in design |
| Browser and device checks | No driver is bundled |
| Accessibility measurement | The access skill plans. It does not score |
| Performance measurement | The load skill plans. It does not generate load |
| Coverage percent, hosted flake import, mutation score thresholds | Local history comparison exists. No coverage file percent, no analytics API, no mutation threshold |
| SBOM and SLSA provenance | No release attestation workflow |
| A long-running server or a local model adapter | `packages/server` is a note |
| Live smoke test in each IDE | Install paths only |

## Not claimed

| Claim | Why it is absent |
|---|---|
| Certification or compliance | Reports say they are decision support |
| Independent security review | None has been commissioned |
| Trademark clearance | [Legal](10-legal-and-compliance.md) |
| Field precision equal to the fixture score | The fixture score is a regression lock |
| macOS CI passed | Those jobs never started a runner |
| npm package `@vatsalshah/pramanasutra` | Registry returned 404. The account is `shahvatsal` |
| Signed or GitHub-verified evidence | `ci-environment` only echoes four strings. `verify` checks schema. A person can still type them |
| The twelve `packages/*` notes (`runner`, `server`, `reporter`, `quality-gates`, `release`, `impact`, `integrators`, `evidence`, `discovery`, `core`, `static-audit`, `test-generation`) | READMEs only. The CLI does not import them |
| The assistant always obeys the skill | The host is outside this process |

## Near-term work, in order

1. Keep the required CI green on Ubuntu and Windows. Add macOS back only when a runner actually starts and the log shows test output.
2. Confirm `npm view pramanasutra version` matches `package.json` after each release. Do not publish `@vatsalshah/pramanasutra`.
3. One live smoke note per IDE: did `init` land where the host reads, and did a trivial prompt cite a file. Until that note exists, the compatibility table stays "not verified".
4. A rule only with a true-positive fixture and a false-positive fixture. No drive-by patterns.

## Compatibility summary

| Environment | Status |
|---|---|
| Node 20, 22 and 24 on Ubuntu and Windows in CI | Required workflow. Trust the latest green run, not this sentence |
| Node on the maintainer's Windows machine | The captured proof file |
| macOS in CI | Not scheduled. Unverified |
| Claude Code, Cursor, Codex, Copilot, Gemini CLI | Copy paths implemented. Behavior not verified |

Older handbook pages under `docs/handbook/*.md` are earlier write-ups. The numbered files in this folder are the ones to update.

## Implemented in 0.8.0

Config and presets, waivers and baselines, release-hygiene checks, run history and compare, Release Passport 1.1.0, workspace gating, JUnit, Code Quality and annotation output, CI templates, the programmatic API, JSON Schemas, `migrate`, `doctor`, `explain` and error codes.

## Added in 0.8.1

Hygiene rules `HYG_ENGINES_UNPINNED`, `HYG_BREAKING_WITHOUT_MAJOR` and `HYG_NO_RUNBOOK`. Workspace detection for Nx, Turborepo, Bazel and .NET, plus a nested package config. Passport field `sbomSha256` and a print-to-PDF note in the HTML (no PDF file is written). Formats `sonar` and `comment`. The scanner lists up to 50,000 files. Optional workflows build the Docker image, upload this repository's SARIF, and post a pull-request comment. None of those workflows is a required status check.

`scripts/build-sea.mjs` builds one executable and runs `doctor`. On 2026-12-16 the executable printed `v0.8.2` and doctor exit was 0 on this Windows machine, Node v24.15.0. `scripts/passport-pdf.mjs` can write a PDF from an HTML file with Edge or Chrome. The CLI still does not write a PDF. The Homebrew formula has the sha256 of the published 0.8.1 tarball. `brew install` was not run.

Still open: Scoop and winget are not installed or published. There is no separate demo repository. Passports were not backfilled onto releases before v0.8.0. Approvals stay names typed by the operator. Evidence signing stays a local hash or a supplied Ed25519 key, not Sigstore. The npm names `pramanasutra-ai` and `@pramanasutra` are not reserved (`npm view` returned 404, and this machine is not logged in to npm). macOS CI stays unscheduled. OpenSSF Gold is not earned. Scorecard is not 10.