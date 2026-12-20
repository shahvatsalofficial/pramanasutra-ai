# CI and release

<!-- summary: How PramanaSutra AI uses GitHub Actions, why macOS is not scheduled, how to fail a build on NO_GO, and how this project itself is released. -->

## Workflows in this repository


![A pull request through tests, evidence, the gate and a human decision to release](diagrams/ci-pipeline.svg)

| File | What it gates | Badge |
|---|---|---|
| `.github/workflows/ci.yml` | Ubuntu and Windows, Node 20, 22 and 24. Unit tests, `doctor`, then `scripts/ci-gate.mjs`. Does not publish | The CI badge on the README |
| `.github/workflows/publish.yml` | On a GitHub Release: Node 24.24.0 (npm 11.21.3), then `npm test`, `npm run gate`, and `npm publish --provenance` for the unscoped package `pramanasutra`. npm 10 (the Node 22 default) signs provenance and then the registry returns 404 | None. It is not a required check |
| `.github/workflows/codeql.yml` | CodeQL `javascript-typescript` and `actions`, security-extended queries | CodeQL badge |
| `.github/workflows/quality.yml` | `npm run quality`, coverage floor (lines 90, branches 70, functions 85), generated diagrams and site match their sources, `npm pack --dry-run` | None |
| `.github/workflows/security.yml` | Dependency review on pull requests, gitleaks over history, zizmor over the workflows | None |
| `.github/workflows/scorecard.yml` | OpenSSF Scorecard on `main` and weekly. It reports a score; it is not a gate and not a certification | None |
| `.github/workflows/intel-watch.yml` | Daily `brief` on `fixtures/intel/sample-inventory.json`. Offline. No Slack post | None |
| `.github/dependabot.yml` | Update PRs for Actions. `github/codeql-action` updates are grouped so init, analyze, and upload-sarif move together | None |
| `.github/workflows/dependabot-automerge.yml` | Hourly, and on demand. Merges a Dependabot pull request only when it changes `.github` workflows, stays on a patch or minor version, keeps every CodeQL pin on one commit, and every check has passed. A major update, a split CodeQL pin, or a failed check stays open | None |

`actions/checkout` and `actions/setup-node` are pinned to commit SHAs. Timeouts are 20 minutes. Concurrency cancels a superseded run on the same ref.

## Why macOS is not scheduled

On 4 November 2026, Actions run [41884015367](https://github.com/shahvatsalofficial/pramanasutra-ai/actions/runs/41884015367) finished as a failure. Ubuntu and Windows jobs succeeded. Both `macos-latest` jobs were **cancelled with zero steps**. They never checked out the repo. That failure painted the only CI badge red.

A separate `macos-14` workflow was tried on the 0.3.0 push. Run [42098256304](https://github.com/shahvatsalofficial/pramanasutra-ai/actions/runs/42098256304) cancelled both jobs in about a second. `runner_name` was empty. No step ran. Scheduling that workflow again would only add a red badge. It was removed. macOS test execution in GitHub Actions is **unverified**. The unit suite has been run on the maintainer's Windows machine, and the required workflow covers Ubuntu and Windows.

## What the gate job proves

`scripts/ci-gate.mjs`:

1. Runs `node --test --test-reporter=tap` on `tests/cli.test.mjs`, `tests/release-pack.test.mjs`, `tests/intel.test.mjs`, and `tests/release-workflow.test.mjs`.
2. Reads pass, fail, and skipped counts from that TAP report with `ingestText`.
3. If it cannot read them, exits 1. It does not invent a passing evidence file.
4. Writes a temporary evidence file with `source: ci-ingested` and those counts. When `GITHUB_REPOSITORY`, `GITHUB_SHA`, `GITHUB_RUN_ID` and `GITHUB_WORKFLOW` are all set, it also writes `github` with those four strings. The report then says `ci-environment`. That is not a signature. A checkout outside Actions omits `github`, and the report says `unbound`.
5. Runs `release-check` on the repository root with that file.
6. Exits with the gate code.

Because `fixtures/` and `examples/sample-app/` contain intentional focused tests, they are listed in `.pramanasutraignore`. The gate is about the product, and the report names the exclusion. A pull request that adds `test.only` under `tests/` or `packages/` fails this job with exit 2.

## Use it on your repository

Copy `examples/workflows/pramanasutra.yml` to `.github/workflows/pramanasutra.yml`. That workflow checks out your repository and calls `.github/actions/pramanasutra`. The action installs one strict `x.y.z` version from npm with `--ignore-scripts`, then runs `doctor`, `scan`, `release-check`, or `ingest`. The install contacts the npm registry. The command does not, and it does not run your tests.

`doctor` exits 0 when Node is new enough. `scan` and `release-check` exit 2 for `NO_GO` and 3 for `REVIEW_REQUIRED`. Without an evidence file you produced, the gate stays in review and the step fails. Pass `evidence` only for a file your own test job wrote. Do not point it at a fixture from this repository.

```yaml
- uses: shahvatsalofficial/pramanasutra-ai/.github/actions/pramanasutra@v0.8.0
  with:
    version: "0.7.3"
    command: release-check
    path: .
    evidence: evidence.json
```

Exit 2 fails the step. Exit 3 also fails a step, because it is non-zero. If you want review to be a comment and only `NO_GO` to be red, branch on the status in the shell and upload `report.md` as an artifact either way:

```bash
set +e
npx --yes pramanasutra@0.7.5 release-check --path . --evidence evidence.json --out pramanasutra-reports
code=$?
set -e
if [ "$code" -eq 2 ]; then exit 2; fi
if [ "$code" -eq 1 ]; then exit 1; fi
exit 0
```

Exit 3 is then visible in the log and the report, and the job stays green. Do this on purpose. Do not "fix" a red gate by deleting findings.

Upload `pramanasutra-reports/report.md` and `report.html` as build artifacts so reviewers can read them without re-running.

## GitHub Pages

Pages serves the `/docs` directory on `main`. `scripts/build-docs.mjs` writes the site to `documents/pramanasutra/html` and copies it to `docs/`, including `index.html`, `sitemap.xml` and `robots.txt`. Old handbook URLs under `docs/handbook/` redirect to the new pages.

The site URL is `https://shahvatsalofficial.github.io/pramanasutra-ai/`.

`robots.txt` allows general crawlers and names common answer-engine crawlers as allowed. The content is public documentation. Do not put a private report in `docs/`.

## Releasing this project

This is the one release process. It is the same for Claude Code, Cursor, Antigravity and a person. A release happens only when the owner asks, from an up to date `main`.

| Step | Who | Action |
|---|---|---|
| 1 | Tool | `git pull --ff-only`, then branch `<tool>/release-X.Y.Z` |
| 2 | Tool | Write the `## X.Y.Z - YYYY-MM-DD` entry in `CHANGELOG.md` |
| 3 | Tool | `npm run release:prep -- X.Y.Z`. It bumps the version, rebuilds diagrams, proof and the site, and runs the tests. It does not commit or publish |
| 4 | Tool | Read `git diff` and `documents/pramanasutra/audit/report.md`. Stop if the gate is not what you expect |
| 5 | Tool | Commit, push the branch, open a pull request |
| 6 | Owner | Merge when CI is green. Do not claim macOS passed |
| 7 | Tool or owner | `gh release create vX.Y.Z --target main` with the changelog entry as notes. This runs `publish.yml` |
| 8 | Tool | Check `gh run list -w Publish`, `npm view pramanasutra version` and the Pages site |
| 9 | Tool | Update `../steering/pramanasutra.md`. Do not commit it |

Step 7 publishes only after the owner has added, once, a trusted publisher on npm for the package `pramanasutra`: repository `shahvatsalofficial/pramanasutra-ai`, workflow `publish.yml`. Until the steering file says that is done, do not create the release first. The owner runs `npm publish` in their own terminal and approves the 2FA prompt, and the GitHub Release is skipped or its Publish run is expected to fail. A hand publish carries no provenance attestation.

npm name is the unscoped package `pramanasutra`. `@shahvatsal/pramanasutra@0.3.1` was published and then deleted so the install name would not show that scope. `publish.yml` runs only when a GitHub Release is published, uses `id-token: write`, and does not store an npm token. `ci.yml` must not publish.

If a release is wrong, do not reuse the number. Fix, bump to the next patch and release again.

## What this project will not automate

Deploy and tag signing are not implemented. `publish.yml` passes `--provenance` so npm can attach its own provenance attestation to the tarball. That is not a deploy, and it is not a separate SLSA workflow in this repository. Do not add a badge that implies either.

## CI templates and the release passport (0.8.0)

`templates/ci/` holds copy-paste files for GitLab CI, Azure Pipelines, Jenkins, CircleCI, Bitbucket Pipelines, pre-commit, Lefthook and Husky. Each pins `pramanasutra@0.8.0`. The hook templates treat exit code 3 (no evidence supplied) as fine and stop only on an error or NO_GO.

The composite Action accepts `report-format` (`json`, `sarif`, `md`, `junit`, `codequality`, `github`, `sonar`, `comment`), `hygiene`, `summary`, `comment` and `github-token`. `sonar` and `comment` need pramanasutra 0.8.1 or newer. `comment: true` posts one pull-request comment and skips a fork. The job that sets `comment` needs `pull-requests: write`. `github` prints workflow annotations, capped at ten per level.

`packaging/Dockerfile` builds an offline image (`node:24.15.0-bookworm-slim`, user id 10001) and `.github/workflows/docker.yml` runs `doctor` in it. That workflow is not a required check. `.github/workflows/single-executable.yml` builds one executable with `scripts/build-sea.mjs` and runs `doctor` on Ubuntu and Windows. That workflow is not a required check. `.github/workflows/pull-request-comment.yml` runs `scan --history` twice, then posts the second run as a comment, so the body can include a trend. A fresh checkout has no earlier history, which is why the job records two runs. The Homebrew formula records the sha256 of the 0.8.1 npm tarball. It is not in a tap, and `brew install` was not run. Scoop and winget are not published.

`.github/workflows/release-passport.yml` runs on a published GitHub release, runs the gate, and uploads `passport.json`, `passport.html` and `passport-badge.svg` to that release. The passport is a local summary with a digest. It is not a deploy order, and the optional signature is an Ed25519 key you supply. `ROLLBACK.md` says what to do when a release is bad: deprecate, never unpublish, revert by pull request.