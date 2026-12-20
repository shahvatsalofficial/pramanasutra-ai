# Changelog

## Unreleased

### Changed
- Dependabot groups `github/codeql-action` so init, analyze, and upload-sarif update in one pull request. Split updates failed CodeQL with `Loaded a configuration file for version '4.39.6', but running version '4.39.5'`.
- CodeQL Actions move from 4.39.5 to 4.39.6 on every workflow that pins them.
- `.github/workflows/dependabot-automerge.yml` merges a Dependabot pull request only when the change stays in `.github`, the version bump is patch or minor, CodeQL pins match, and every check passed. Major updates stay open. The CLI is unchanged.

## 0.8.11 - 2026-12-17

### Added
- GitHub Pages docs show a cookie consent banner. Accept loads Google Tag Manager (`GTM-P2LD5WSK`) and Google Analytics 4 (`G-CM12Z0ES8R`). Reject keeps both off. Footer Cookie settings changes the choice. The CLI stays offline.
- `PRIVACY.md` and the security handbook document the docs-site analytics boundary. FAQ: "Does the docs site track me?"

### Changed
- Service worker cache is `ps-docs-0811` and skips non-origin fetches so Google scripts are not cached.
- Docs layout: 44px hit targets, safe-area consent sheet, FAQ opens with a height transition where the browser allows it, and a single-column footer under 480px. Brand colours stay the existing teal.

## 0.8.10 - 2026-12-17

### Added
- `coverage-diff` computes changed-line coverage from a local lcov, Cobertura or JaCoCo report plus a unified diff or a line-list JSON. Below `--threshold` exits 2 and lists files to fix. Optional `--out` writes evidence with `coverage.diffPct` and `coverage.uncoveredFiles`.
- `protect` audits a local branch-protection policy or a ruleset-shaped JSON file. Bypass paths print in plain language. Unenforced gates exit 2. No GitHub API call.
- `examples/workflows/reusable-caller.yml` and `examples/workflows/weekly-status.yml` for copy-paste. `examples/release-policy/branch-protection.json` matches the offline protect shape.
- README reusable-workflow five-line example. FAQ entries for reusable workflow, coverage-diff, and protect. PR template lists `@vatsalshah-ai` as a required reviewer.

### Changed
- Example action pins move to `v0.8.10` / npm `0.8.10`.

## 0.8.9 - 2026-12-17

### Added
- `completions <bash|zsh|fish|powershell>` prints a shell completion script. It lists command names and runs nothing.
- CODEOWNERS routes `pramanasutra.config.json` and `.pramanasutra/config.json` to the maintainer, so waiver files need a review.

## 0.8.8 - 2026-12-17

### Added
- `doctor --network` prints an empty contact list. `--offline` and `PRAMANASUTRA_OFFLINE=1` make a later socket throw.
- `verify-self` reads the local package and the public key file. It is not Sigstore.
- `approve` binds a name to the report SHA-256. `approve check` exits 2 when the report bytes change.
- `audit --framework` prints a dated control map and says it does not certify.
- `waive` appends a dated waiver, including an optional ticket, to a config file.
- `intel export` copies a bundle you already have and writes the age. It does not download.
- `PRIVACY.md` and `THREAT_MODEL.md`. `SECURITY.md` now has a supported-version table and a 7-day reply target.

## 0.8.7 - 2026-12-17

### Changed
- The docs search index loads from `search-index.json` on first focus instead of sitting in every page.
- Large blurred shadows and the hero gradients are gone, and `text-rendering: optimizeLegibility` is removed. Lighthouse mobile on the local docs homepage over five runs: median 91, range 84 to 99, accessibility 100. The machine was busy, so the range is wide.
- The README FAQ now repeats `faq.json` word for word, and a test keeps it that way.

## 0.8.6 - 2026-12-17

### Changed
- Docs pages drop the blurred sticky header. Lighthouse mobile on the local docs homepage moved from 81 to 87, and accessibility from 91 to 100. Not the 95 target.
- The search box is a labelled combobox, so its `aria-expanded` is valid.
- The warning chip text is darker, which fixes a contrast failure.

## 0.8.5 - 2026-12-16

### Added
- `packaging/Dockerfile` pins `node:24.15.0-bookworm-slim` to the digest measured from the registry on 2026-12-16 (`sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d`). Scorecard had flagged that tag as unpinned.
- `documents/pramanasutra/proof/scorecard-floor.json` records the Scorecard run `49855659940` on `a9dd81f`: score 6.7, Scorecard v5.7.0, 2026-12-16T17:10:53Z. The OpenSSF badge on 2026-12-07 is Passing, with `badge_percentage_0` 100. The Scorecard workflow fails when a new score is below 6.7 or the badge drops below Passing. An equal score passes.

### Not claimed
- The headline is not higher than 6.7. An older note of 7.3 on `b27fc3c` is not the current measurement. Code-Review is 0 (0/11 approved changesets). Maintained is 0 because the repository was created within 90 days. Signed-Releases is 0 because GitHub releases v0.8.0 through v0.8.3 have no signature or provenance. Fuzzing is 0. Branch-Protection is an error because `github.token` cannot read classic branch protection. OpenSSF Gold was not submitted. macOS CI stays unscheduled. No five-person reading test. No VoiceOver or NVDA pass. `shahvatsal.com` was not edited. The Action colour stays green.

## 0.8.4 - 2026-12-16

### Added
- `README.md` is 85 lines. The long feature list stays in the handbook. The picture, install command, six role paths, three outcomes, comparison, and six FAQ answers stay on the page.
- `docs/playground.html` applies `playgroundDecision` in the browser. No upload and no network call. The same function is tested against `evaluateGate` for a blocking finding, missing evidence, failing evidence, and passing evidence.
- `extensions/vscode` holds an unpublished extension icon and a README. It is not on the Marketplace.

### Measured
- Lighthouse 13.8.0, mobile, local `http://127.0.0.1:8765/index.html`, Edge headless, 2026-12-16T16:59:35Z: performance 81, accessibility 91, cumulative layout shift 0.003. Below the written 95 and 90 performance bars. This is not a live Pages score and not an axe-zero pass.

### Not claimed
- No five-person reading test. No five non-technical readers. Role paths were not timed for six people. No VoiceOver pass and no NVDA pass. `shahvatsal.com` was not edited. The GitHub Action colour stays `green` because GitHub rejects a hex teal. OpenSSF Gold is not earned. Scorecard is not 10. macOS CI stays unscheduled. The VS Code folder is not a Marketplace publish.

## 0.8.3 - 2026-12-16

### Added
- The Google Drive brand pack is in `documents/pramanasutra/brand/pack/` (SVG, PNG, JPEG, ICO, `brand-spec.md`, `brand-kit.html`). The docs header uses the horizontal lockup from 861 px up. Open Graph points at `social-card-1200x630.png`. A web manifest and a same-origin service worker are written by the docs build.
- `pramanasutra faq` prints `packages/cli/faq.json`. The docs landing FAQ is that same file.
- HTML reports embed `docs/brand/logo-mark.svg`, offer Auto, Light, Dark and Mix without a script, filter findings by severity, list findings by folder, and send `Content-Security-Policy: default-src 'none'`. `--anonymize` replaces paths with a 12-hex sha256 prefix.
- The composite Action sets `branding.icon: shield` and `branding.color: green`. GitHub does not accept a hex teal colour.

### Changed
- Docs colour tokens use Proof Teal `#0B5D52`, Seal `#139C86`, Deep `#0A1614` and Glow `#5EDCC3`. The theme control cycles light, dark and mix. The theme is stored in `localStorage`.
- The docs limit line no longer says evidence is unsigned. A signature still needs a key you supply. It is not Sigstore.

### Not claimed
- No five-person reading test. No timed 15-minute role-path test. No screen-reader pass. Lighthouse was not run for this release, so no score is claimed. `shahvatsal.com` was not edited. There is no VS Code extension. OpenSSF Gold is not earned. Scorecard is not 10. macOS CI stays unscheduled.

## 0.8.2 - 2026-12-16

### Added
- `scripts/build-sea.mjs` bundles the CLI and injects it into a copy of the Node binary, then runs `doctor`. `.github/workflows/single-executable.yml` does that on Ubuntu and Windows. It is not a required check. The build downloads esbuild and postject. The executable does not call the network.
- `scripts/passport-pdf.mjs` prints a local HTML file to PDF with Edge or Chrome and checks that the file starts with `%PDF-`. On 2026-12-16 Edge wrote 39888 bytes. The CLI still does not write a PDF.
- The Homebrew formula now names the 0.8.1 registry tarball and the sha256 measured from that file on 2026-12-16 (`e980f8eeb5dea97ae2afd7dbbf90432cd745563a4aa04481c33665c903cc426e`).

### Changed
- The docs homepage counts 109 catalogue rules and the 163 tests recorded on 2026-12-16. It no longer says 6 static rules or 67/67.
- A single-file executable has no `import.meta.url`. Locale and installer paths fall back to the executable path instead of throwing at startup.

### Not claimed
- `brew install` was not run. The formula is not in a tap. Scoop and winget are not published. The docs site was not measured with Lighthouse in this release. `ingest` still reads a Lighthouse JSON file when you have one. No separate demo repository. npm names `pramanasutra-ai` and `@pramanasutra` are not reserved. Releases before v0.8.0 were not given passports. Approvals stay names typed by the operator. Signing is not Sigstore. macOS CI stays unscheduled. OpenSSF Gold is not earned. Scorecard is not 10.

## 0.8.1 - 2026-12-16

### Added
- Hygiene rules `HYG_ENGINES_UNPINNED` (missing or `*` / `latest` / `current` `engines.node`), `HYG_BREAKING_WITHOUT_MAJOR` (a Breaking heading on a version that is not X.0.0), and `HYG_NO_RUNBOOK` (no `RUNBOOK.md` and no README heading that says runbook).
- Workspace detection for Nx (`nx.json`), Turborepo (`turbo.json`), Bazel (`MODULE.bazel`, `WORKSPACE`, `WORKSPACE.bazel`) and .NET (`*.sln`). A nested `pramanasutra.config.json` supplies that package's policy.
- Passport field `sbomSha256` when `sbom.json` or `bom.json` is a regular file beside the scan. The HTML view has a print stylesheet and says to print from the browser. No PDF file is written.
- `--format sonar` (SonarQube generic issues, 500-issue cap) and `--format comment` (the pull-request comment body, including the trend when one exists). The composite Action accepts those formats, plus `comment` and `github-token`. A fork pull request is skipped.
- Optional workflows: `docker.yml` builds `packaging/Dockerfile` and runs `doctor`; `code-scanning.yml` uploads this repository's SARIF; `pull-request-comment.yml` posts one comment. None is a required check.
- The scanner lists up to 50,000 files. On 2026-12-16, `scripts/bench-workspaces.mjs 50000 50` scanned 49,951 synthetic files in 276,266 ms and gated 50 packages in 614 ms (Node v24.15.0, win32 x64). The generator writes 100 fewer source files than the cap, so the scanner did not drop files. One machine. Not a promise.

### Changed
- `package.json` sets `engines.node` to `>=20` and this repository adds `RUNBOOK.md`.
- Example workflows pin the composite Action at `@v0.8.0`, which is the published release. They do not pin `@v0.8.1` until that version is on npm.

### Not claimed
- Homebrew, Scoop, winget and a single executable are not built and not verified. The npm names `pramanasutra-ai` and `@pramanasutra` are not reserved. Passports were not added to releases before v0.8.0. Approvals are still names typed by the operator. Signing is still a local hash or a supplied Ed25519 key, not Sigstore. There is no separate demo repository. OpenSSF Gold is not earned. Scorecard is not 10.

## 0.8.0 - 2026-12-15

### Added
- Config and policy packs: `pramanasutra.config.json` (or `.pramanasutra/config.json`) with presets `startup`, `balanced`, `oss-maintainer`, `strict` and `regulated`, per-path overrides, expiring waivers (owner, reason, date within 366 days) and a finding baseline. `config init`, `config show` and `baseline create`. Unknown keys fail closed. A policy still cannot allow automated deployment or drop manual approvals. `--policy` wins over the config and `--no-config` ignores it.
- Release-hygiene checks, opt-in with `--hygiene` or `blockOnHygiene`: version versus CHANGELOG, tag versus version, README version, lockfile present and fresh, license versus manifest, rollback note, health endpoint for services, feature flags without a removal date, migrations without a down step. `release-notes` drafts notes from read-only `git log`.
- Run history: `--history` writes a small summary per run under `.pramanasutra/history/runs`, prunes to `historyKeep`, and adds a trend to the report. `history` and `compare` commands.
- Release Passport 1.1.0: sha256 digest, optional Ed25519 signature from a key you supply, operator-typed approvals, lockfile hash, rollback plan, `passport verify`, `passport diff`, an SVG badge and an HTML view. `.github/workflows/release-passport.yml` attaches the passport files to each GitHub release it runs on.
- Monorepo: `workspaces` detects npm, yarn, pnpm, lerna, Go, Cargo, Maven and Gradle workspaces and gates each package from one scan. CODEOWNERS owners are listed. `--affected` with `--changed` limits the list. `scripts/bench-workspaces.mjs` times a synthetic tree.
- Output and CI: `--format junit|codequality|github`, `--summary` for the GitHub job summary, `--changed-since <ref>`. The composite Action gained `report-format`, `hygiene` and `summary` inputs. Copy-paste templates for GitLab, Azure Pipelines, Jenkins, CircleCI, Bitbucket, pre-commit, Lefthook and Husky live in `templates/ci/`.
- Programmatic API (`import { scanProject } from 'pramanasutra'`), JSON Schemas for policy, config, run history, passport, report, baseline and evidence under `schemas/`, golden files for every output format, and `migrate` for evidence 1.0.0 to 1.1.0.
- `doctor` checks Node, git, output folder, config, policy and evidence age. `explain <rule or code>` and error codes `PS-E000` to `PS-E014` with a docs link on each error.
- `ROLLBACK.md`: how to deprecate, revert and pin when a release goes wrong.

### Changed
- `package.json` `main` and `exports` now point at the API module. The CLI binary is unchanged.
- The repository gates itself with `pramanasutra.config.json` and `blockOnHygiene`.

### Not claimed
- No timing for a 50,000-file monorepo: the scanner stops at 20,000 files and the synthetic benchmark is one machine only. The Action is not a code-scanning demo repository and does not post a pull request comment. No Docker image, Homebrew, Scoop, winget or single-binary channel. Release passports are attached only by releases that run the new workflow, so 0.8.0 is the first. Approvals in a passport are names typed by the operator, not verified identities. Evidence signing is a local hash or your Ed25519 key, not Sigstore. OpenSSF Gold is not earned. Scorecard is not 10.
## 0.7.5 - 2026-12-15

### Added
- `publish-check` reads a local `.tar` or `.tgz` as well as a directory. A packaged `.env` and a source map that matches a secret pattern fail the check. The matched value is not copied into the finding. An unreadable archive fails closed. Nothing is uploaded.
- Cloud fixtures: one `bad.txt` and one `ok.txt` for each provider and IaC language under `fixtures/intel/cloud/`, plus `parity/staging.txt` and `parity/prod.txt`. Each cloud rule still cites an `https://` provider document.

### Not claimed
- The privacy note in the security chapter is an author review, not an independent audit. No agreement with osv-scanner on 20 repositories. No 50-repository inventory. No spot-check that 50 products match endoflife.date. Lockfile parsing is npm `package-lock.json` only, exact version, not every ecosystem. CycloneDX output is structural fields, not an official schema validation. The intel-watch schedule has not completed a cron run. No Slack, Teams, or email delivery. Claude Code, Cursor, and Codex were not smoke-tested as IDE hosts. No external person reproduced a benchmark batch. The intel ADR is not linked from ArchSutra or VigilSutra. Sigstore and `verify --github` are not in the CLI. OpenSSF Gold is not earned. Scorecard is not 10.

## 0.7.4 - 2026-12-14

### Added
- Offline intel commands: `intel verify`, `intel status`, `brief`, `publish-check`, `agent-scan`, `sbom`, and opt-in `release-check --intel`. The signature is Ed25519 on a local file. It is not Sigstore. A missing, stale, tampered, or partial bundle is review, not a silent pass.
- Author-written secret corpus: 100 secrets and 100 decoys, precision 1 and recall 1 in `tests/intel.test.mjs`. Not field accuracy. Findings store a SHA-256 of the match, not the value.
- Pipeline probes for GitHub Actions, GitLab CI, Azure Pipelines, Jenkins, CircleCI, and Bitbucket. A before/after pin-and-permissions pair is tested. Twenty real workflow files in `fixtures/intel/real-workflows` were counted per rule on 2026-12-14. Every rule count on that set was 0. `PIPE_SCRIPT_INJECTION` counts only `run:` blocks, so a `github.event` use in `if:` or `env:` is not counted. That is a count, not a precision figure.
- Database text rules for nine engine families, with a support matrix from the rule table. Cloud text rules cite a provider document and include a staging-versus-prod text diff. `init --dry-run` and `init --uninstall` (refuses a modified file unless `--force`).
- `.github/workflows/intel-watch.yml` runs `brief` on the sample inventory. The schedule is daily. A scheduled run had not completed when 0.7.4 was cut.

### Not claimed
- No agreement with osv-scanner on 20 repositories. No 50-repository inventory. No spot-check that 50 products match endoflife.date. Lockfile parsing is npm `package-lock.json` only, exact version, not every ecosystem. CycloneDX output is structural fields, not an official schema validation. No Slack, Teams, or email delivery. MCP answers from a local report only. Claude Code, Cursor, and Codex were not smoke-tested as IDE hosts. No external person reproduced a benchmark batch. No 50-repository comparison with gitleaks, trivy, semgrep, or zizmor. Sigstore and `verify --github` are not in the CLI. OpenSSF Gold is not earned. Scorecard is not 10.

## 0.7.3 - 2026-12-14

### Added
- `.github/actions/pramanasutra` installs one strict `x.y.z` of `pramanasutra` from npm and runs `doctor`, `scan`, `release-check`, or `ingest`. Copy `examples/workflows/pramanasutra.yml` into another repository. The install contacts the npm registry. The command does not, and it does not run that repository's tests.

### Not claimed
- This does not add a public-sample corpus, sample CI for seven ecosystems, or a coverage-guided fuzzer. There is no precision number for 20 repositories and no 80% number for 10 pull requests. The import graph is still JavaScript and TypeScript. Buildkite, Datadog, and GitHub Actions history are not imported. Sigstore and `verify --github` are not in the CLI. OpenSSF Gold is not earned. Scorecard is not 10.

## 0.7.2 - 2026-12-14

### Changed
- `scripts/ci-gate.mjs` reads Node's TAP reporter on stdout through `ingestText`. It no longer matches the spec-reporter summary with a regular expression. If that report cannot be read, or the test process did not exit, it still refuses to invent counts. The evidence file stays schema `1.0.0`. `github.workflow` is still required before a GitHub object is stored.

### Not claimed
- This does not add a public-sample corpus, sample CI for seven ecosystems, or a coverage-guided fuzzer. There is no precision number for 20 repositories and no 80% number for 10 pull requests. The import graph is still JavaScript and TypeScript. Buildkite, Datadog, and GitHub Actions history are not imported. Sigstore and `verify --github` are not in the CLI. OpenSSF Gold is not earned. Scorecard is not 10.

## 0.7.1 - 2026-12-13

### Fixed
- `release-check` passes the loaded policy into the scan. `maxSkipAgeDays` now applies to `SKIP_AGED` from git blame, not only to the evidence timestamp check. The default stays 30 days when no policy sets the key.

### Added
- `fixtures/smell-rules` is covered by a test for `EMPTY_TEST_BODY`, `SLEEP_WAIT`, `NETWORK_IN_UNIT`, `SWALLOW_CATCH`, `MOCK_UNDER_TEST`, and `RETRY_UNTIL_GREEN`.

### Not claimed
- This is not a precision study on 20 repositories. Buildkite, Datadog, and GitHub Actions history are still not imported. Sigstore is not in the CLI. OpenSSF Gold is not earned. Scorecard is not 10.

## 0.7.0 - 2026-12-13

### Added
- `ingest` reads a local SARIF 2.1.0 file. Error-level results are the failed count. Warning-level results are `sections.sarifWarnings`. A missing level counts as a warning. Note-level results are ignored. The file is not uploaded.
- Lighthouse ingest also sets `sections.lighthouse` to the same 0–100 performance score as `sections.performance`.
- When evidence has `tests[].durationMs` and no `sections.p95`, the loader sets `sections.p95` to the nearest-rank 95th percentile. A supplied `sections.p95` is kept. `minSections` can floor `p95` or `lighthouse`.
- `schemas/evidence-1.1.0.schema.json` documents the object `loadEvidence` returns. The running check is still `evidence.mjs`. The schema file is not executed. Policy `schemaVersion` stays `1.0.0`.

### Not claimed
- Diff coverage is still a percent already in the evidence file. There is no coverage-guided fuzzer, no 7-ecosystem sample CI, and no public-sample corpus beyond the unit fixtures. There is no precision number for 20 repositories and no 80% number for 10 pull requests. Buildkite, Datadog, and GitHub Actions history are not imported. Sigstore keyless, `verify --github`, and GitHub artifact attestations are not in the CLI. OpenSSF Gold is not earned. Scorecard is not 10.

## 0.6.0 - 2026-12-12

### Added
- Evidence JSON may be schema `1.1.0` or `1.0.0`. `1.1.0` can carry coverage percents, per-test retries and duration, a mutation score, survivor file and line, section numbers, and an OpenAPI added/removed/changed count. Unknown keys still fail closed. The policy file `schemaVersion` stays `1.0.0` and still cannot turn on automated deployment.
- Policy keys `minCoverageLines`, `minCoverageBranches`, `minDiffCoverage`, `minMutationScore` (0 to 100), `maxSkipAgeDays`, `blockOnFlakyPass`, and `minSections`. A value under a set floor makes the gate `NO_GO`. Strict policy blocks a flaky pass. Recommended does not set those floors.
- `ingest` reads lcov, Cobertura, and JaCoCo. Covered lines are the passed count. Missed lines are the failed count. A document type or entity in those XML reports is refused.
- Stryker and PIT survivors with a file and line are copied into the evidence and shown in the Markdown report, the HTML report, and SARIF as `MUTATION_SURVIVOR`.
- `openapi-diff --from <base.json> --to <head.json>` compares path operations offline. A removed path or method exits 2.
- `flaky` ranks names that both passed and failed in `.pramanasutra/history`. Skip lines older than `maxSkipAgeDays` use read-only `git blame` author-time. `--changed` can use a static JS/TS import graph and writes `impact.json`. Extra smell lines cover an empty test body, a sleep, a swallowed catch, a network call in a unit test, mocking the file under test, and retry-until-green config.

### Not claimed
- `minDiffCoverage` gates a percent the evidence file already contains. This release does not compute diff coverage from executed lines. There is no coverage-guided fuzzer and no public-sample corpus beyond the unit fixtures. There is no precision number for 20 repositories and no 80% number for 10 pull requests. Sigstore keyless, `verify --github`, and GitHub artifact attestations are not in the CLI. OpenSSF Gold is not earned. Scorecard is not 10.

## 0.5.7 - 2026-12-10

### Fixed
- `--help` and `-h` work after a subcommand (`attest --help`, `verify -h`, `ingest --help`, `scan --help`, `release-check --help`). They print the full usage and exit 0. Before, they printed the subcommand's usage error and exited 1.

### Not claimed
- No new evidence adapter, no new attestation feature. Schema stays `1.0.0`. Sigstore, `verify --github`, coverage percent, mutation-score threshold, OpenAPI diff and the 20-repo and 10-PR studies are still not built. OpenSSF Gold is not earned. Scorecard is not 10.

## 0.5.6 - 2026-12-10

### Added
- `attest --key <ed25519-private.pem>` signs the evidence digest with a key you supply and writes an in-toto Statement v1 in a DSSE envelope (predicate type `https://pramanasutra.dev/evidence/v1`). It uses Node `crypto`. No dependency was added.
- `verify` and `release-check` accept `--pubkey <ed25519-public.pem>`. They check the signature and the evidence SHA-256 offline. A changed evidence file, a wrong key, or a missing `--pubkey` is an error. The private key is never written to the attestation.

### Not claimed
- This is not Sigstore keyless signing and not `verify --github`. It does not prove who holds the key. You decide which public key to trust. The strict policy still accepts a matching local hash attestation. No network call, no transparency log, no SLSA provenance. Schema stays `1.0.0`. OpenSSF Gold is not earned. Scorecard is not 10.

## 0.5.5 - 2026-12-10

### Added
- `ingest` reads go-mutesting output (killed versus survived), Pa11y JSON (each `error` issue is a failing count), and Dredd JSON (`stats`). `ingest` now has 21 report formats. Several more tools work through the JUnit reader (surefire, PHPUnit, mutmut `junitxml`, Schemathesis JUnit output), but that is the existing reader, not a new one.
- A seeded random and mutated-input test runs 3000 rounds against `ingestText`. Every round must either throw an `Error` or return non-negative integer counts. It is a self-written test with a fixed seed. It is not a coverage-guided fuzzer, not OSS-Fuzz, and it adds no dependency.

### Not claimed
- No coverage percent, diff coverage, retry or duration analytics. No mutation-score threshold in policy. No OpenAPI diff. No Sigstore, in-toto or `verify --github`. No precision study on 20 repositories and no 80% study on 10 pull requests. Schema stays `1.0.0`. OpenSSF Gold is not earned. Scorecard is not 10.

## 0.5.4 - 2026-12-10

### Added
- `ingest` reads NUnit XML (`test-run` counts), xUnit XML (`assembly` counts, summed), and RSpec JSON (`summary`). It also reads two mutation reports: PIT `mutations.xml` and cargo-mutants `outcomes.json`. A surviving or uncovered PIT mutant, or a missed cargo-mutants mutant, is a failing count, so the gate is `NO_GO`. Counts above one million are refused.
- `pit` and `cargo-mutants` evidence is a killed-versus-missed count. It is not a mutation-score threshold and it does not list mutants by line.

### Fixed
- 0.5.3 is on npm. Its publish job moved to Node 24.24.0 because Node 22's npm 10 signs provenance and then the registry returns 404.

### Not claimed
- Still not 20 adapters: no lcov, Cobertura, JaCoCo, surefire-specific, or PHPUnit-specific reader, and no fuzzer. No Sigstore, no `verify --github`, no coverage percent, no mutation-score policy, no study on real repositories. Schema stays `1.0.0`. OpenSSF Gold is not earned. Scorecard is not 10.

## 0.5.3 - 2026-12-09

### Added
- `WEAK_ASSERTION` (high) when a line asserts a constant against itself. An assertion of a real value is not flagged.
- `HIDES_FAILURE` (high) when a script or workflow forces success, continues after an error, or allows a run with no tests.
- `.pramanasutra/baseline.json` stores `{ "passed": N }`. If new evidence passed fewer than half of those tests, the recommended policy stays `REVIEW_REQUIRED`. `policies/strict.json` sets `blockOnTestCountDrop`, and that drop is `NO_GO`.
- `.pramanasutra/quarantine.json` with an expiry in the past is `QUARANTINE_EXPIRED` (high). A future expiry is not.
- Up to 20 JSON files in `.pramanasutra/history`. A test name that is `pass` in one file and `fail` in another is `FLAKY_TEST` (high). No analytics service is contacted.
- `CHANGED_WITHOUT_TEST` (high) when `--changed` lists a source file and no test file uses the same stem. The match is a file name, not a call graph.
- `ingest` reads Playwright JSON, Cypress JSON (`stats` plus `results`), and a k6 summary. A k6 threshold recorded as false becomes a failing count. The CLI still does not run those tools.

### Not claimed
- This is not Sigstore, not in-toto, and there is no `verify --github`.
- Ingest is not 20 adapters. There is no fuzzer, no coverage percent, and no PIT, mutmut, cargo-mutants, or go-mutesting adapter.
- No precision number on real repositories, and no study of ten pull requests.
- The evidence schema stays `1.0.0`. OpenSSF Gold is not earned. Scorecard is not 10. Publishing this version to npm is a separate step from this commit.

## 0.5.2 - 2026-12-09

### Fixed
- A `.pramanasutraignore` line that starts with `!` restores that path. An earlier rule can still hide other tests, and that still blocks ready.
- `--changed --base <ref>` adds names from `ref...HEAD`. `GITHUB_BASE_REF` is used when `--base` is omitted. The list still does not run tests.
- `.feature`, `.robot`, `.jmx`, and `postman_collection` JSON count as test files. A Rust file with `#[cfg(test)]` is scanned, so `#[ignore]` inside it is visible. `CMakeLists.txt`, `Makefile`, `mix.exs`, `build.sbt`, `Package.swift`, `Pipfile`, `setup.py`, `deno.json`, and `*.fsproj` count as manifests.

### Changed
- `npm run quality` fails when `00-start-here.md` disagrees with `package.json`, when `ROADMAP.md` says `v0.1 starter`, or when a placeholder `packages/*` readme does not say planned.

### Not claimed
- macOS CI is still not scheduled. A protected publish environment with a required reviewer is still off, because that lock would block the only npm publisher.
- OpenSSF Gold is not earned. Scorecard is not 10. This is not Sigstore.

## 0.5.1 - 2026-12-08

### Fixed
- `test.describe.skip` and `it.skip.each` are skipped-test findings.
- Evidence whose passed count is lower than the number of detected test files stays inconclusive. It cannot reach ready.
- SARIF rules include `helpUri` and `defaultConfiguration.level`. Repository findings still do not use uri `.`.

### Changed
- `publish.yml` runs `npm run gate` after `npm test` and before `npm publish`. A GitHub Release still needs the npm trusted publisher. Until that is connected, publish from the maintainer account and do not open the GitHub Release.
- Handbook status no longer says the product is only 0.3.7.

### Not claimed
- OpenSSF Gold is not earned. Silver is not earned while one account is the only npm publisher.
- Scorecard is not 10. No macOS job was added. `!` negation in `.pramanasutraignore` is not implemented. `--changed` still does not diff `main...HEAD`.

## 0.5.0 - 2026-12-07

### Added
- `ingest` reads JUnit, TRX, TAP, Jest, Mocha, pytest, Go, axe, Lighthouse and Stryker reports into the evidence schema. It does not run those tools.
- `attest` and `verify --attestation` check a local sha256 of the evidence bytes. This is not Sigstore and not a signature. Under `policies/strict.json`, a `github` object with no matching local attestation cannot reach ready.
- `passport` writes an unsigned release summary. `export` writes a map from rule ids to practice names. The map says it is not a certification.
- `ask` and `mcp` answer from a local report file. They do not call a model or a CVE feed.
- Scan patterns for a credential-shaped string, an unpinned GitHub Action, hidden Unicode, a Node 16 or 18 engine range, `0.0.0.0/0` in Terraform, `FROM ...:latest`, a database URL with a password, and a workspace package with no detected tests. These are text patterns. No advisory feed is bundled.
- Skipped tests that outnumber passed tests stay inconclusive.
- `Dockerfile` (Node 22 Alpine, not published) and `packaging/homebrew/pramanasutra.rb` (not in a tap, no invented digest).
- Logo files from the Google Drive brand folder: mark and horizontal lockups, used in the README and on the docs pages.

### Not claimed
- No CVE database, cloud scan, live database check, mutation run, or browser run.
- No Sigstore, in-toto, or GitHub artifact attestation.
- Docker Hub and Homebrew taps were not published.
- npm trusted publishing is still unconnected. This version is not on npm until `npm view pramanasutra version` says `0.5.0`.

## 0.4.0 - 2026-12-07

### Fixed
- Focused-test detection now includes `test.describe.only`, `it.concurrent.only`, `*.only.each`, and RSpec `fit "..."`.
- A `.pramanasutraignore` rule that hides a test path or uses a glob cannot reach `READY_FOR_HUMAN_APPROVAL`.
- Evidence with a future `executedAt`, an `executedAt` older than 120 days, or a commit/sha that does not match the scanned `HEAD`, cannot reach ready.
- Build-output directory names (`reports`, `bin`, `dist`, and the same set) are skipped only at the repository root. `src/reports/__tests__` is scanned.
- `--changed` uses NUL-delimited git output, includes untracked files, and paths are relative to the scanned directory.
- SARIF results no longer use `uri: "."`. Each result has a fingerprint, and each rule has help text. Finding ids no longer collide on a truncated path.
- A file name that contains a backtick stays inside one Markdown code span.
- `--path=<dir>` is accepted. `--json` without `--out` prints JSON and does not create `./pramanasutra-reports`. Unknown commands suggest the nearest command.

### Added
- `--quiet`, `--format json|sarif|md`, and `--fail-on critical|high|medium|low`.
- `package.json` `main` and `exports` point at the scanner. The npm tarball no longer ships `docs/`, `documents/`, or `examples/`.
- Reusable workflow `.github/workflows/reusable-pramanasutra.yml`, called from CI in `doctor` mode. Weekly copy-paste example: `examples/workflows/weekly-pramanasutra.yml`.
- `CODEOWNERS` names `@shahvatsalofficial`.

### Not in this version
- Evidence adapters (JUnit, TAP, attestation, mutation, browser), Release Intel, passport, monorepo, Docker/Homebrew, and the compliance export remain open. They are not stubbed.

## Unreleased

### Added
- `attest --hash` accepts `sha256` (the default), `sha384`, or `sha512`. SHA-1 is rejected. The result is still a local hash, not a signature.
- Policy, evidence, attestation, ingest format, CLI flags, and `ask`/`mcp` report files are allowlisted. A NUL, an overlong field, an unknown attestation field, or a symlink is rejected.
- `npm test` fails on a Node deprecation. `npm run quality` rejects `require()`, `var`, CRLF, and a set of deprecated Node APIs in `packages/cli` and `tests`.
- The npm tarball `pramanasutra-0.5.0.tgz` has an ed25519 signature in `packaging/signatures/`. `node scripts/verify-release.mjs` checks it. The private key is not in the repository. This is not npm provenance and not Sigstore.
- Review requests also go to @vatsalshah-ai. That account is not an admin and cannot publish npm. Branch protection still does not require a second approval.
- Report sentences can be replaced with `--lang` and a catalog in `packages/cli/locales/`. English remains the default. Documentation pages keep a skip link, a main landmark, and named controls. The test suite checks every page in `docs/`.
- `GOVERNANCE.md`, `CODE_OF_CONDUCT.md`, and `ASSURANCE.md`. `SECURITY.md` now says how a vulnerability report is acknowledged, fixed, and disclosed. `CONTRIBUTING.md` states the Developer Certificate of Origin, the review bar, and three small first tasks.
- The README links the OpenSSF Passing badge. The docs homepage counts 6 static rules and 67/67 tests.
- The docs footer and the README link to bug reports, contributing, and private vulnerability reporting.
- `.github/workflows/weekly-status.yml` comments on one open status issue each Monday. It does not open a new issue every week.

### Fixed
- The Docker base image is pinned by digest. `SECURITY.md` links to private vulnerability reporting and the security document, so the policy is not only a file name.
- A backslash in report text is escaped in Markdown, so `\|` can no longer split a table cell.
- Policy, evidence, ignore and test files are checked and read through one file descriptor; a swapped file or link cannot slip between the check and the read.
- The CI gate writes its evidence in a private temporary directory.
- A skill frontmatter test used a broken regular expression.

### Added
- Workflows: Quality (repository rules, coverage floor, generated-file drift, package contents), Security (dependency review, gitleaks, zizmor), OpenSSF Scorecard. CodeQL also scans the workflows with the security-extended queries. Checkouts do not keep credentials.
- One shared `AGENTS.md` for Claude Code, Cursor and Antigravity, and `npm run release:prep`. Current state lives in the gitignored workspace file `steering/pramanasutra.md`, not in this repository and not in ClickUp. No CLI behavior changed.

## 0.3.7 - 2026-11-24

### Changed
- The documentation site is redesigned as a website: a landing page (hero, facts, features, three steps, gate outcomes, scenario cards, docs map, limits, FAQ, call to action) and a docs layout with grouped navigation, an on-this-page rail, mobile drawer, search that ranks title matches first, and previous/next pages.
- Light is the default theme everywhere. A visible toggle switches to dark and remembers the choice. The system colour scheme is no longer used, so nobody lands on dark by accident.
- Every diagram has a dark variant (`*-dark.svg`) that swaps in with the theme.
- Phone layout checked at 375 px: no sideways scroll, 44 px touch targets, tables and code scroll inside their own box.
- Chapter order follows how people read: Get started, Understand, Trust, Operate.
- Removed an old hand-drawn inline diagram from the architecture chapter in favour of the generated ones.

### Fixed
- The mobile menu markup no longer shows on desktop.
- No scanner, gate, evidence or report behavior changed.

## 0.3.6 - 2026-11-23

### Added
- 15 diagrams in `documents/pramanasutra/diagrams/` (generated by `scripts/make-diagrams.mjs`): overview, release-gate flowchart, report files, evidence states and binding, trust boundaries, CI pipeline, skills team, component map, rules table, recorded-results graphs, quick start and scenario figures. Each is a self-contained SVG with a text alternative.
- New chapter `16-real-world-scenarios.md`: eight stories using real terminal output captured from the committed fixtures.
- The documentation site and the README now show the diagrams. The site accepts `![alt](path.svg)` as a captioned, click-to-open figure.

### Changed
- Content width on the site is wider so diagrams are readable.
- No scanner, gate, evidence or report behavior changed.

## 0.3.5 - 2026-11-16

### Added
- Node 24 (current LTS) joins the required CI matrix: Ubuntu and Windows, Node 20, 22 and 24.
- Reports, the documentation site and package metadata link the author site https://shahvatsal.com.

### Changed
- Version bump only for code: no scanner, gate or evidence behavior changed.

### Not in this release
- The CLI still does not run the target's tests, a browser, a load generator, or a vulnerability scanner.
- Evidence JSON is still unsigned. macOS stays off the required CI matrix.

## 0.3.4 - 2026-11-07

### Added
- `report.sarif.json` (SARIF 2.1.0) is written with `report.md`, `report.html` and `report.json`. Nothing uploads it.
- `--changed` on `scan` and `release-check` lists names from `git diff`. It does not select or run tests. A directory that is not a Git checkout says git diff was not available.
- Reports state an evidence binding: `none`, `unbound`, or `ci-environment`. `ci-environment` means the JSON names a repository, commit, run id and workflow. It is not a signature.
- `scripts/ci-gate.mjs` writes that `github` object when `GITHUB_REPOSITORY`, `GITHUB_SHA`, `GITHUB_RUN_ID` and `GITHUB_WORKFLOW` are set.
- CI file detection also matches CircleCI (`.circleci/config.yml`), Buildkite (`.buildkite/pipeline.yml`), Drone (`.drone.yml`) and Woodpecker (`woodpecker.yml`).
- The 17 skill workflows are different procedures. A test rejects a copied Safe workflow.
- The documentation site opens on a product page. The 16 handbook chapters stay linked from it.
- `scan` and `release-check` use the same exit codes. Exit 0 is only `READY_FOR_HUMAN_APPROVAL`. A scan with no evidence file exits 3.
- The Windows symlink test uses a directory junction when the OS refuses a symlink.

### Not in this release
- The CLI still does not run the target's tests, a browser, a load generator, or a vulnerability scanner.
- Evidence JSON is still unsigned. A person can hand-write a `ci-environment` file.
- macOS stays off the required CI matrix.
- The twelve `packages/*` READMEs that say planned are still notes.

## 0.3.3 - 2026-11-06

### Fixed
- The npm page for `pramanasutra` showed a blank README. The file began with a raw HTML `<div align="center">`, which npmjs.com does not render. The README is Markdown only, and its links are absolute so they work on the package page.

## 0.3.2 - 2026-11-06

### Added
- `.github/workflows/publish.yml` publishes `pramanasutra` when a GitHub Release is published. Login is npm trusted publishing (OIDC). There is no stored npm token. `ci.yml` still only runs tests.

### Fixed
- `@vatsalshah/pramanasutra` cannot be published. npm user `shahvatsal` does not own that scope (registry 404).
- `@shahvatsal/pramanasutra@0.3.1` was published, then deleted, because the install name showed the scope. The public package name is the unscoped name `pramanasutra`.
- `bin` path no longer starts with `./`, which npm 11 rewrote and reported as removed.

## 0.3.0 - 2026-11-06

### Added
- Canonical documentation pack at `documents/pramanasutra/`: executive, functional, architecture, technical, user, rules, skills, security, legal, proof, CI, roadmap, FAQ and maintainer pages, in Markdown and generated HTML.
- Self-audit of this repository as `documents/pramanasutra/audit/report.md` and `report.html`, produced by the CLI from a real unit-test run.
- Sample audits copied beside the docs. Evidence counts are now a section in both Markdown and HTML reports, not only a state word.
- `.pramanasutraignore` so labeled bad fixtures are excluded from a scan and the exclusion is written into the report. `..` entries are rejected.
- `scripts/ci-gate.mjs`: CI runs the tests, parses the summary, and release-checks this repo. It exits 1 if it cannot read the counts.
- Skip detection for `test.todo` / `xtest`, `pytest.skip()`, `pytest.xfail()`, `self.skipTest` and `raise unittest.SkipTest`.
- Binary test files (NUL byte) are skipped and the scan is marked partial, so the gate cannot go ready.
- `version` and `--version`. `doctor` includes the version from `package.json`.

### Fixed
- Required CI no longer requests macOS. Run 41884015367 failed because both macOS jobs were cancelled in the queue with zero steps. A follow-up workflow on `macos-14` was cancelled the same way in about a second, with no runner (run 42098256304), so that workflow was removed. Ubuntu and Windows stay required. macOS execution is unverified in Actions.
- `--help` and `--version` were rejected as unknown options.
- Markdown reports escape `<` and `>` so a hostile path is not raw HTML on GitHub.
- The malicious-filename escape test no longer depends on creating a file the OS forbids, so it runs on Windows.

### Changed
- Reports lead with how to read them, a findings table, the test files seen, and the workflows seen.
- `actions/checkout` and `actions/setup-node` are pinned to commit SHAs.
- Documentation HTML does not load a chart library from a CDN.

## 0.2.0 - 2026-11-04

### Added
- `release-check --evidence <file>` and `verify --evidence <file>`: schema-validated test-evidence ingestion. The gate can now reach `READY_FOR_HUMAN_APPROVAL`, only with passing `local-executed` or `ci-ingested` evidence and clean static checks.
- `--policy <file>`: fail-closed policy loader (unknown keys rejected, safety flags cannot be weakened). New policy keys `blockOnSkippedTests`, `requireCi`, `requireLicense`, `requireTests`.
- Reports are now written by default to `./pramanasutra-reports` as `report.md`, `report.html` and `report.json`; `--no-report` disables. Redesigned Markdown and HTML reports (summary, capabilities, findings with fixes, gate reasons, limitations; light/dark, printable).
- Skip detection for pytest, unittest, JUnit and Go; test-file detection for Java, Kotlin, C#, Swift, Scala, PHP, Dart and Ruby naming conventions.
- Six labeled fixtures, generated sample reports (`examples/sample-output`), captured test results and fixture evaluation (`docs/proof`).
- Full handbook (13 pages) and a generated HTML documentation site in `docs/`; `llms.txt`, `CITATION.cff`, `THIRD_PARTY_NOTICES.md`, `SUPPORT.md`, CodeQL and Dependabot.

### Fixed
- CI failed on Windows/Node 20 because `node --test tests/*.test.mjs` depended on shell globbing; the test file is now named explicitly.
- `scan` no longer recurses into its own `pramanasutra-reports` output.
- Reports no longer print "tests not run" ambiguously when evidence is supplied.

### Changed
- GitHub Actions bumped to `checkout@v7`, `setup-node@v7`, `codeql-action@v4`.

## 0.1.0 - Starter snapshot

- Dependency-free local QA scanner, conservative release gate, Markdown/JSON/HTML reports, portable specialist skills, IDE skill installer and CLI tests.
