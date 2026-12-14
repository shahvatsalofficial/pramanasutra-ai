# Rule catalog

<!-- summary: Static rules PramanaSutra AI 0.5.0 can emit, with severity, what the line looks like, a committed sample, and the misses to expect. -->

The six rules below are regular expressions on a single line of a file already classified as a test. Version 0.7.5 also has opt-in intel patterns (secrets, pipeline, database, cloud, agent files) in `packages/cli/lib/intel.mjs`. Those do not run unless you call the intel command or `release-check --intel`. A secret finding stores a hash, not the matched text. `publish-check` also reads a local `.tar` or `.tgz`. Cloud rules have a fixture directory per provider and IaC language under `fixtures/intel/cloud/`. They are not ASTs. Confidence is `medium` unless noted. Status on a finding is `observed`, which means "the pattern matched", not "a test was executed".

A line that is a string in the middle of other code does not match, because the pattern is anchored at the start of the line (after whitespace). A line that is only the declaration does match. That is why a fixture string inside `const fixture = 'test.only(...)'` is not a finding, and a real `test.only` line is.

![The six rules, their severity and their effect on the gate](diagrams/rules-overview.svg)

## FOCUSED_TEST

| | |
|---|---|
| Severity | high |
| Default gate | `NO_GO` when `blockOnFocusedTests` is true (the default) |
| Why | A focused test runs one case and silently drops the rest. CI can be green and meaningless |
| Matches | Line starts with optional `await`, then `describe.only(`, `test.only(`, `it.only(`, `test.describe.only(`, `it.concurrent.only(`, `it.only.each(`, or `fit(`, `fit "`, `fdescribe(` |
| Fix text | Remove `.only` / `fit` / `fdescribe`, then execute the full suite |
| Sample | [samples/focused-test](samples/focused-test/report.md) |

Does not match `test.only` split across two lines, or a custom wrapper such as `only(test(`. Rust `#[ignore]` and C# `[Fact(Skip=...)]` are `SKIPPED_TEST`, not this rule. A team that uses a helper named `test.only` for something else will get a false positive.

## IGNORED_TESTS

| | |
|---|---|
| Severity | high |
| Default gate | `NO_GO` |
| Why | A `.pramanasutraignore` rule that names a test path, a test directory, or a glob can hide a focused test |
| Matches | The ignore file, not a source line |
| Fix text | Remove test paths from `.pramanasutraignore` |
| Sample | No committed sample. The product ignore lists `fixtures/` and `examples/sample-app/`, which are not test-path names, so this rule does not fire on this repository |

## SKIPPED_TEST

| | |
|---|---|
| Severity | low |
| Default gate | Reported. Blocks only when `blockOnSkippedTests` is true (`policies/strict.json`) |
| Why | A skip can be an honest pending test or a buried failure. The tool cannot tell |
| Matches | `describe.skip(`, `test.skip(`, `it.skip(`, `test.todo(`, `xit(`, `xtest(`, `xdescribe(` |
| Also matches | `@pytest.mark.skip`, `@pytest.mark.xfail` (including `skipif`, because `skip` is a prefix), `@unittest.skip...`, `@Ignore`, `@Disabled`, `t.Skip(` and `t.SkipNow(` (Go), `pytest.skip(`, `pytest.xfail(`, `self.skipTest(`, `raise unittest.SkipTest` |
| Fix text | Confirm the skip is intended, tracked, and does not hide a required case |
| Sample | [samples/multi-language](samples/multi-language/report.md) (pytest decorator, JUnit `@Disabled`, Go `t.Skip`) |

Does not match a skip buried in a helper, `pending(` in Mocha, `it.skip` if the call is not at the start of the line, or Rust `#[ignore]`. `@Disabled` with a trailing word and a word boundary will not match `@DisabledIf`.

## NO_TESTS

| | |
|---|---|
| Severity | medium |
| Default gate | `REVIEW_REQUIRED` when `requireTests` is true and the test list is empty |
| Why | The supported naming conventions found nothing. The project may still have tests under an unknown layout |
| Evidence | `path` is `.`, no line |
| Fix text | Confirm the framework location; add and execute relevant tests |
| Sample | [samples/missing-tests](samples/missing-tests/report.md) |

False positive: tests live in a folder this regex does not treat as tests, and none of the file names match. False negative: a file is named like a test and contains no assertions. The rule does not read assertions.

## NO_CI

| | |
|---|---|
| Severity | medium |
| Default gate | `REVIEW_REQUIRED` when `requireCi` is true and no workflow file matched |
| Recognises | `.github/workflows/*.yml` and `.yaml`, `.gitlab-ci.yml`, `Jenkinsfile`, `azure-pipelines.yml`, `bitbucket-pipelines.yml`, `.circleci/config.yml`, `.buildkite/pipeline.yml`, `.drone.yml`, `woodpecker.yml` |
| Does not recognise | A CI config with another name, a workflow that exists only in a hosted UI, or a file that is present but never runs |
| Sample | [samples/missing-ci](samples/missing-ci/report.md) |

Finding a workflow file does not mean the workflow runs tests. The rule is presence, not semantics.

## NO_LICENSE

| | |
|---|---|
| Severity | low |
| Confidence | high (it is a file name check) |
| Default gate | `REVIEW_REQUIRED` when `requireLicense` is true |
| Recognises | `LICENSE`, `LICENSE.md`, `LICENSE.txt`, `COPYING` at the repository root only, any case |
| Sample | [samples/multi-language](samples/multi-language/report.md) includes this finding together with the skips |

A license inside `docs/` or a `package.json` `"license"` field without a file is not detected. The recommendation is to review intended licensing, not to invent a license the project did not choose.

## Pattern checks

These are not the six test-file rules above. They read text. They do not call a CVE feed, a cloud API, a database, or a browser.

| Rule | Severity | What it matches |
|---|---|---|
| `SECRET_PATTERN` | high | A known token prefix. The value is not copied into the finding |
| `UNPINNED_ACTION` | high | `uses:` in `.github/workflows` that is not a 40-character commit or a local path |
| `HIDDEN_UNICODE` | high | A zero-width or direction character |
| `NODE_EOL` | high | `package.json` `engines.node` includes 16 or 18 in this dated snapshot |
| `PUBLIC_NETWORK` | high | `0.0.0.0/0` in a `.tf` file |
| `FLOATING_BASE` | high | `FROM image:latest` in a Dockerfile |
| `DB_CREDENTIAL` | high | A postgres, mysql or mongodb URL with a password. The value is not copied |
| `PACKAGE_NO_TESTS` | medium | A `packages/*` workspace package with no detected test file. This keeps the gate at `REVIEW_REQUIRED` |
| `WEAK_ASSERTION` | high | A constant compared with itself. An assertion of a real value does not match |
| `HIDES_FAILURE` | high | A line that forces success, continues after an error, or allows a run with no tests |
| `QUARANTINE_EXPIRED` | high | `.pramanasutra/quarantine.json` lists a test whose expiry is in the past |
| `FLAKY_TEST` | high | The same test name is `pass` in one `.pramanasutra/history` file and `fail` in another. No service is contacted |
| `CHANGED_WITHOUT_TEST` | high | `--changed` lists a source file and no test file uses the same stem |

A clean fixture pins `actions/checkout` to a commit so `UNPINNED_ACTION` does not fire there. The unpinned case is locked in `tests/release-pack.test.mjs`.

## Gate interaction

Blocking findings are evaluated before evidence. A high finding (or a focused test while that block is on, or a skip while the strict block is on) is `NO_GO` even if evidence passes. If nothing blocks and evidence is `failing`, the decision is still `NO_GO`. Only then does the gate look at missing evidence, a partial scan, missing tests, missing CI and a missing license. Any of those yield `REVIEW_REQUIRED`. If none of them fire, the decision is `READY_FOR_HUMAN_APPROVAL`.

## Adding a rule

Do not add a rule that the tests do not lock with a true positive and a false positive. The [maintainer guide](15-maintainer-guide.md) is the procedure. Update this page in the same change, then rebuild the HTML.
