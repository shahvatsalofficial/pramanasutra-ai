# Testing and proof

<!-- summary: How PramanaSutra AI is tested, the captured results, the labeled fixtures, and the limits of that evidence. Numbers below come from scripts/generate-proof.mjs, not from memory. -->

Trust the files, then the prose. If they disagree, the files win, and this page is stale.

| Artifact | What it is |
|---|---|
| [proof/test-results.txt](proof/test-results.txt) | The stdout of `node --test --test-reporter=spec tests/cli.test.mjs`, with the Node version and OS on the first lines |
| [proof/eval-results.json](proof/eval-results.json) | Per-fixture expected rules versus found rules, plus precision and recall **on those fixtures** |
| [audit/report.md](audit/report.md) | Release check of this repository using that test run as evidence |
| [audit/report.html](audit/report.html) | The same audit |
| [samples/](samples) | The six fixtures rendered to Markdown, HTML and JSON |

Regenerate all of them with:

```bash
node scripts/generate-proof.mjs
```

The sample reports pin `generatedAt` to `2026-11-06T00:00:00.000Z` so a review is not a wall of timestamp noise. The test-results file is not pinned. It is the command output.

## Release workflow in 0.8.0

`tests/release-workflow.test.mjs` covers config presets, waivers, the baseline, each hygiene check, history prune and compare, workspace gating on a six-package fixture, passport digest, verify, diff and badge, JUnit, code quality and annotation output, the programmatic API, `migrate`, `doctor` and the error codes. Golden files live in `tests/golden/`. JSON Schemas live in `schemas/`.

On 2026-12-15, `npm test` reported 161 pass and 0 fail. Coverage on that run was 94.53% lines, 81.45% branches and 95.68% functions, above the floors of 90, 70 and 85. `scripts/bench-workspaces.mjs` on a generated tree of 19,951 files and 50 packages took 61,599 ms to scan and 87 ms to gate packages, on Node v24.15.0, win32 x64. That tree is synthetic. The scanner cap that day was 20,000 files.

On 2026-12-16, `npm run coverage` reported 163 pass and 0 fail. Coverage was 94.63% lines, 81.39% branches and 95.76% functions, above the floors of 90, 70 and 85. The scanner cap is 50,000. The same script, asked for 50,000 files and 50 packages, scanned 49,951 files. The generator writes 100 fewer source files than the cap, then adds package manifests, so the scanner did not drop files. Scan took 276,266 ms. The per-package gate took 614 ms. Node v24.15.0, win32 x64. The JSON field `clampedToScannerCap` was true on that run because the generator stops 100 files under the cap, not because the scanner truncated the tree. Synthetic. One machine. Not a promise.

`node scripts/ci-gate.mjs` on the same day ended `READY_FOR_HUMAN_APPROVAL` with evidence passing (160 passed, 0 failed, 1 skipped). One medium `NETWORK_IN_UNIT` finding remained in `tests/intel.test.mjs`. It does not change the gate under the default policy.

## Intel corpus in 0.7.5

`publish-check` is tested on a directory and on a `.tgz` built in the test. The tarball contains a `.env` and a source map with a credential-shaped string. Both findings are high, and the token is absent from the finding JSON. A clean `.tgz`, a bad checksum, a non-gzip `.tgz`, and a missing `.tgz` are also asserted. Cloud rules are read from `fixtures/intel/cloud/<provider>/<iac>/{bad,ok}.txt`, and `fixtures/intel/cloud/parity/` is the staging-versus-prod sample.

## Intel corpus in 0.7.4

`tests/intel.test.mjs` builds 100 secret-shaped lines and 100 decoys and records precision 1 and recall 1. That corpus is author-written. It is not field accuracy and it was not compared with gitleaks. The same file counts every pipeline rule on the 20 workflow copies in `fixtures/intel/real-workflows`. A count of zero is a count, not a claim that those files are safe.

## Captured unit run


![Recorded results: 43 of 43 tests, 6 of 6 fixtures, 6 of 6 CI jobs](diagrams/proof-graphs.svg)

On the run captured for version 0.3.7 the summary was:

- tests: 43
- pass: 43
- fail: 0
- skipped: 0

`nested symlink is skipped rather than followed` now runs on this Windows machine. A real symlink is refused, so the test creates a directory junction and checks the scanner does not follow it. On a machine that allows symlinks, the same test uses a symlink. Do not quote "43 passed" as a universal CI number. Quote the file, and quote the CI run for Ubuntu and Windows.

The command does not use a network and does not need `npm install`.

## What the tests lock

The suite in `tests/cli.test.mjs` covers doctor, the 17 skills' frontmatter and distinct Safe workflow bodies, focused and skipped tests, missing tests/CI/license, CircleCI recognition, shared `scan` and `release-check` exit codes, HTML and Markdown escaping, default report paths, SARIF 2.1.0, evidence classification, the unbound and ci-environment binding sentences, `--changed` when git is unavailable, policy rejection, Java/C#/Ruby file names, the multi-language fixture, ignore-file traversal, binary test files, and `pytest.skip` / `test.todo`.

It does not cover a live IDE. It does not measure recall on a corpus the author did not write.

## Labeled fixtures

| Fixture | Expected rules | Expected gate |
|---|---|---|
| `fixtures/clean-project` | none | `READY_FOR_HUMAN_APPROVAL` (its `evidence.json` is passing and `ci-ingested`) |
| `fixtures/focused-test` | `FOCUSED_TEST` | `NO_GO` |
| `fixtures/missing-ci` | `NO_CI` | `REVIEW_REQUIRED` |
| `fixtures/missing-tests` | `NO_TESTS` | `REVIEW_REQUIRED` |
| `fixtures/unsafe-names` | `FOCUSED_TEST` | `NO_GO` |
| `fixtures/multi-language` | `SKIPPED_TEST` three times, `NO_CI`, `NO_LICENSE` | `REVIEW_REQUIRED` |

`eval-results.json` records true positives, false positives and false negatives against that table. A value of 1.0 for precision and recall means every expected rule was found and no extra rule was found **in these six trees**. The file's `caveat` field says the fixtures were written by the rule author. Repeat that caveat wherever you quote the ratio. It is a regression lock.

## Self-audit

`generate-proof.mjs` scans the repository root, attaches evidence built from the test summary (`source: local-executed`, counts copied from the reporter, not typed), and writes `documents/pramanasutra/audit`. `.pramanasutraignore` excludes `fixtures/` and `examples/sample-app/` because those trees contain deliberate `test.only` lines. The limitation section of the audit says they were excluded. Read that section or you will misread a ready gate.

The HTML documentation is generated after the audit file. A file count in the audit does not include pages that did not exist yet. Run `npm run proof` again after a large file add if you need the count to match the tree you are looking at.

`node scripts/ci-gate.mjs` is the same idea for CI: run the tests, parse `pass` and `fail` from the reporter, refuse to continue if the summary cannot be parsed, then `release-check` this repo. Exit code is the gate. On the maintainer run that gate was `READY_FOR_HUMAN_APPROVAL` with 0 findings. CI must show the same for the commit you care about. Do not paste this sentence over a red Actions run.

## What would falsify the claims

- A unit test fails. The claim "37 passed" is then false for that run.
- A fixture in the table gains or loses a rule. `eval-results.json` will show `pass: false` and the script exits 1.
- `ci-gate` cannot parse the reporter. It exits 1 and writes no ready evidence. That is preferred to a made-up count.
- A ready gate appears while `releaseGate.evidenceState` is not `passing`. That would be a defect. The tests forbid it for the cases they construct.

## Not in this proof

Field accuracy, mutation testing, a comparison against a commercial SAST tool, performance on a monorepo of tens of thousands of files beyond the documented caps, and any IDE transcript. Those are absent, not implied.
