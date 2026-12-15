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

## Every rule id

Run `pramanasutra explain <RULE_ID>` for the reason, the fix and the waiver line. A rule marked "no" cannot be waived in the config. Rule families that come from the intel tables (secret, pipeline, database, cloud, agent) are listed with the same severity the tables give them.

| Rule | Severity | Waivable | Why |
|---|---|---|---|
| `AGENT_BASE64` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_BIDI` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_CURL` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_DANGER` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_DISABLE` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_EXFIL` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_FS_HOME` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_FS_ROOT` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_HTTP` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_NPX` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_REMOTE_EVAL` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_TAG` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_TOKEN` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_UVX` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `AGENT_ZERO_WIDTH` | high | yes | An agent instruction file carries a pattern that can make an assistant run or leak something. |
| `CHANGED_WITHOUT_TEST` | high | yes | A changed source file has no matching test by import graph or file name. |
| `CLOUD_AWS_OPEN` | high | yes | An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan. |
| `CLOUD_AZURE_OPEN` | high | yes | An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan. |
| `CLOUD_BICEP_OPEN` | high | yes | An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan. |
| `CLOUD_CDK_OPEN` | high | yes | An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan. |
| `CLOUD_CF_TLS` | high | yes | An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan. |
| `CLOUD_CFN_OPEN` | high | yes | An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan. |
| `CLOUD_DO_OPEN` | high | yes | An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan. |
| `CLOUD_GCP_OPEN` | high | yes | An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan. |
| `CLOUD_HELM_HOST` | high | yes | An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan. |
| `CLOUD_K8S_PRIV` | high | yes | An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan. |
| `CLOUD_OCI_OPEN` | high | yes | An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan. |
| `CLOUD_PULUMI_OPEN` | high | yes | An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan. |
| `CLOUD_SLS_STAR` | high | yes | An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan. |
| `DB_CACHE_BIND` | medium | yes | A database config or query pattern that is unsafe by default. |
| `DB_CREDENTIAL` | high | yes | A database URL carries a password. |
| `DB_EMBED_TMP` | medium | yes | A database config or query pattern that is unsafe by default. |
| `DB_GRAPH_NONE` | medium | yes | A database config or query pattern that is unsafe by default. |
| `DB_NOSQL_WHERE` | medium | yes | A database config or query pattern that is unsafe by default. |
| `DB_SEARCH_OPEN` | medium | yes | A database config or query pattern that is unsafe by default. |
| `DB_SQL_CONCAT` | medium | yes | A database config or query pattern that is unsafe by default. |
| `DB_STREAM_PLAIN` | medium | yes | A database config or query pattern that is unsafe by default. |
| `DB_TS_NO_AUTH` | medium | yes | A database config or query pattern that is unsafe by default. |
| `DB_VECTOR_ANON` | medium | yes | A database config or query pattern that is unsafe by default. |
| `EMPTY_TEST_BODY` | medium | yes | A test declaration has an empty body. |
| `ENV_PARITY` | medium | yes | Prod has a cloud pattern that staging does not. |
| `FLAKY_TEST` | high | yes | One test name has both pass and fail in local history files. |
| `FLOATING_BASE` | high | yes | A Dockerfile FROM uses :latest, which can change without a commit. |
| `FOCUSED_TEST` | high | yes | A focused test (.only, fit, fdescribe) runs one case and drops the rest, so a green run proves little. |
| `HIDDEN_UNICODE` | high | yes | A zero-width or direction character can hide text from a reviewer. |
| `HIDES_FAILURE` | high | yes | A script or workflow forces success or allows a run with no tests. |
| `HYG_BREAKING_WITHOUT_MAJOR` | medium | yes | The newest CHANGELOG section has a Breaking heading and the version is not a major bump. |
| `HYG_ENGINES_UNPINNED` | medium | yes | package.json has no engines.node range, or the range is *. |
| `HYG_FLAG_NO_REMOVAL` | medium | yes | A feature flag is read with no removal note in the file. |
| `HYG_LICENSE_MISMATCH` | medium | yes | The LICENSE text does not look like the license package.json declares. |
| `HYG_LOCK_STALE` | medium | yes | The lockfile root does not list the same dependency names as package.json. |
| `HYG_MIGRATION_NO_DOWN` | medium | yes | A migration has an up step and no down step. |
| `HYG_NO_HEALTH` | medium | yes | A service-shaped project has no health endpoint or probe. |
| `HYG_NO_LOCKFILE` | medium | yes | Dependencies are declared and no lockfile is committed. |
| `HYG_NO_ROLLBACK` | medium | yes | No rollback plan file or README heading was found. |
| `HYG_NO_RUNBOOK` | medium | yes | No RUNBOOK.md and no README heading with the word runbook. |
| `HYG_README_VERSION` | medium | yes | README pins an install version that is not the current version. |
| `HYG_TAG_MISMATCH` | medium | yes | The release tag does not match package.json. |
| `HYG_VERSION_CHANGELOG` | medium | yes | package.json version and the newest CHANGELOG heading disagree. |
| `IGNORED_TESTS` | high | yes | A .pramanasutraignore rule can hide test paths, so tests were not inspected. |
| `INTEL_ADVISORY` | medium | yes | A package version in the lockfile matches an advisory in the bundle. |
| `INTEL_BUNDLE_MISSING` | medium | no | release-check --intel found no bundle. |
| `INTEL_BUNDLE_PARTIAL` | medium | no | The bundle lacks a section the check needs. |
| `INTEL_BUNDLE_STALE` | medium | no | The bundle is older than the allowed age. |
| `INTEL_BUNDLE_TAMPERED` | high | no | The bundle signature or digest did not verify. |
| `INTEL_EOL` | high | yes | The declared runtime range includes an end-of-life release in the bundle. |
| `INTEL_KEV` | high | yes | A package version matches a known-exploited entry in the bundle. |
| `INTEL_MALICIOUS` | high | yes | A package version matches a malicious-package entry in the bundle. |
| `INTEL_NO_INTEGRITY` | medium | yes | A lockfile entry has no integrity hash. |
| `INTEL_UNTRUSTED_RESOLVED` | medium | yes | A lockfile entry resolves from an unexpected host. |
| `MOCK_UNDER_TEST` | high | yes | The test mocks a module named like the file under test. |
| `NETWORK_IN_UNIT` | medium | yes | A unit test appears to call the network. |
| `NO_CI` | medium | yes | No recognised CI configuration was found in the files scanned. |
| `NO_LICENSE` | low | yes | No recognised license file at the root. |
| `NO_TESTS` | medium | yes | No test file matched the supported naming conventions. |
| `NODE_EOL` | high | yes | The declared Node range includes a release this tool snapshot treats as end of life. |
| `PACKAGE_NO_TESTS` | medium | yes | A workspace package has no detected test file. |
| `PIPE_AZURE_PERSIST` | high | yes | A pipeline file contains a pattern that widens trust or hides a change. |
| `PIPE_BITBUCKET_PIPE` | high | yes | A pipeline file contains a pattern that widens trust or hides a change. |
| `PIPE_CIRCLE_CURL` | high | yes | A pipeline file contains a pattern that widens trust or hides a change. |
| `PIPE_CURL_BASH` | high | yes | A pipeline file contains a pattern that widens trust or hides a change. |
| `PIPE_GITLAB_REMOTE` | high | yes | A pipeline file contains a pattern that widens trust or hides a change. |
| `PIPE_JENKINS_CURL` | high | yes | A pipeline file contains a pattern that widens trust or hides a change. |
| `PIPE_PRT_CHECKOUT` | high | yes | A pipeline file contains a pattern that widens trust or hides a change. |
| `PIPE_SCRIPT_INJECTION` | high | yes | A pipeline file contains a pattern that widens trust or hides a change. |
| `PIPE_SECRETS_INHERIT` | high | yes | A pipeline file contains a pattern that widens trust or hides a change. |
| `PIPE_SELF_HOSTED` | high | yes | A pipeline file contains a pattern that widens trust or hides a change. |
| `PIPE_UNPINNED` | high | yes | A pipeline file contains a pattern that widens trust or hides a change. |
| `PIPE_WRITE_ALL` | high | yes | A pipeline file contains a pattern that widens trust or hides a change. |
| `PUBLIC_NETWORK` | high | yes | A Terraform file contains 0.0.0.0/0. |
| `PUBLISH_ARCHIVE` | high | no | The tarball could not be read, was too large, or had a bad entry. |
| `PUBLISH_ENV` | high | no | A .env file is inside the package. |
| `PUBLISH_MAP_SECRET` | high | no | A packaged source map matches a secret pattern. |
| `QUARANTINE_EXPIRED` | high | yes | A quarantined test is still listed after its expiry date. |
| `RETRY_UNTIL_GREEN` | high | yes | A CI or test config retries failures until green, which hides flakes. |
| `SECRET_AWS_ACCESS_KEY` | high | yes | A credential-shaped string was found. Only a hash is stored. |
| `SECRET_GITHUB_PAT` | high | yes | A credential-shaped string was found. Only a hash is stored. |
| `SECRET_GOOGLE_API` | high | yes | A credential-shaped string was found. Only a hash is stored. |
| `SECRET_PATTERN` | high | yes | A line matches a known token prefix. The value is hashed, never stored. |
| `SECRET_PRIVATE_KEY` | high | yes | A credential-shaped string was found. Only a hash is stored. |
| `SECRET_SLACK_TOKEN` | high | yes | A credential-shaped string was found. Only a hash is stored. |
| `SECRET_STRIPE_LIVE` | high | yes | A credential-shaped string was found. Only a hash is stored. |
| `SKIP_AGED` | medium | yes | A skip older than maxSkipAgeDays (from git blame) is probably forgotten. |
| `SKIPPED_TEST` | low | yes | A skipped test is a case that did not run. It blocks only when blockOnSkippedTests is true. |
| `SLEEP_WAIT` | medium | yes | A fixed sleep in a unit test makes it timing-dependent. |
| `SWALLOW_CATCH` | medium | yes | An empty catch block hides failures. |
| `UNPINNED_ACTION` | high | yes | A GitHub Action is referenced by tag or branch, which can move. |
| `WAIVER_EXPIRED` | medium | no | A waiver in the config passed its expiry date and no longer applies. |
| `WEAK_ASSERTION` | high | yes | An assertion compares a constant to itself or asserts true, so it cannot fail. |
