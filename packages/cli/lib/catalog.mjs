/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Rule and error-code catalogue behind `explain` and the error footer.
 * Rule families that come from the intel tables are derived from those tables, so they cannot drift.
 */

import { AGENT_RULES, CLOUD_RULES, DATABASE_RULES, PIPELINE_RULES, SECRET_RULES } from './intel.mjs';

export const DOCS = 'https://shahvatsalofficial.github.io/pramanasutra-ai';
const RULE_DOC = `${DOCS}/07-rule-catalog.html`;
const ERROR_DOC = `${DOCS}/14-faq-and-glossary.html#error-codes`;

const r = (id, severity, why, fix, waive = true) => [id, { id, severity, why, fix, waive }];

const STATIC = new Map([
  r('FOCUSED_TEST', 'high', 'A focused test (.only, fit, fdescribe) runs one case and drops the rest, so a green run proves little.', 'Remove the focus marker and run the full suite.'),
  r('SKIPPED_TEST', 'low', 'A skipped test is a case that did not run. It blocks only when blockOnSkippedTests is true.', 'Un-skip it, or keep the skip with a tracked reason.'),
  r('SKIP_AGED', 'medium', 'A skip older than maxSkipAgeDays (from git blame) is probably forgotten.', 'Un-skip and fix the case, or refresh the skip with a reason.'),
  r('IGNORED_TESTS', 'high', 'A .pramanasutraignore rule can hide test paths, so tests were not inspected.', 'Remove test paths from .pramanasutraignore.'),
  r('NO_TESTS', 'medium', 'No test file matched the supported naming conventions.', 'Add tests, or confirm the test folder naming.'),
  r('NO_CI', 'medium', 'No recognised CI configuration was found in the files scanned.', 'Add a CI pipeline that runs the tests.'),
  r('NO_LICENSE', 'low', 'No recognised license file at the root.', 'Add the license file you intend to ship under.'),
  r('PACKAGE_NO_TESTS', 'medium', 'A workspace package has no detected test file.', 'Add tests in that package.'),
  r('CHANGED_WITHOUT_TEST', 'high', 'A changed source file has no matching test by import graph or file name.', 'Add a test that imports the file, or review the change by hand.'),
  r('QUARANTINE_EXPIRED', 'high', 'A quarantined test is still listed after its expiry date.', 'Fix the test and remove the entry, or set a new expiry.'),
  r('FLAKY_TEST', 'high', 'One test name has both pass and fail in local history files.', 'Reproduce the flip locally and fix the cause.'),
  r('SECRET_PATTERN', 'high', 'A line matches a known token prefix. The value is hashed, never stored.', 'Remove the token and rotate it if it was real.'),
  r('WEAK_ASSERTION', 'high', 'An assertion compares a constant to itself or asserts true, so it cannot fail.', 'Assert the value the test is meant to prove.'),
  r('HIDES_FAILURE', 'high', 'A script or workflow forces success or allows a run with no tests.', 'Remove the override so a failing test fails the job.'),
  r('DB_CREDENTIAL', 'high', 'A database URL carries a password.', 'Move the password to a secret store and rotate it.'),
  r('PUBLIC_NETWORK', 'high', 'A Terraform file contains 0.0.0.0/0.', 'Restrict the range.'),
  r('FLOATING_BASE', 'high', 'A Dockerfile FROM uses :latest, which can change without a commit.', 'Pin the image by digest or exact version.'),
  r('HIDDEN_UNICODE', 'high', 'A zero-width or direction character can hide text from a reviewer.', 'Delete the character and review the line.'),
  r('UNPINNED_ACTION', 'high', 'A GitHub Action is referenced by tag or branch, which can move.', 'Pin uses: to a 40-character commit SHA.'),
  r('NODE_EOL', 'high', 'The declared Node range includes a release this tool snapshot treats as end of life.', 'Raise engines.node.'),
  r('RETRY_UNTIL_GREEN', 'high', 'A CI or test config retries failures until green, which hides flakes.', 'Remove automatic retries or quarantine the flake with an expiry.'),
  r('EMPTY_TEST_BODY', 'medium', 'A test declaration has an empty body.', 'Add an assertion.'),
  r('SLEEP_WAIT', 'medium', 'A fixed sleep in a unit test makes it timing-dependent.', 'Use a deterministic wait or an injected clock.'),
  r('NETWORK_IN_UNIT', 'medium', 'A unit test appears to call the network.', 'Mock the client or move the case to an integration suite.'),
  r('SWALLOW_CATCH', 'medium', 'An empty catch block hides failures.', 'Let the error fail the test or assert the error type.'),
  r('MOCK_UNDER_TEST', 'high', 'The test mocks a module named like the file under test.', 'Mock collaborators, not the unit under test.'),
  r('WAIVER_EXPIRED', 'medium', 'A waiver in the config passed its expiry date and no longer applies.', 'Fix the finding and remove the waiver, or renew it with a reason.', false),
  r('HYG_BREAKING_WITHOUT_MAJOR', 'medium', 'The newest CHANGELOG section has a Breaking heading and the version is not a major bump.', 'Bump the major version, or move the note out of a Breaking heading.'),
  r('HYG_ENGINES_UNPINNED', 'medium', 'package.json has no engines.node range, or the range is *.', 'Set engines.node to a range such as >=20.'),
  r('HYG_VERSION_CHANGELOG', 'medium', 'package.json version and the newest CHANGELOG heading disagree.', 'Add the heading for this version, or fix package.json.'),
  r('HYG_NO_RUNBOOK', 'medium', 'No RUNBOOK.md and no README heading with the word runbook.', 'Add a short RUNBOOK.md.'),
  r('HYG_TAG_MISMATCH', 'medium', 'The release tag does not match package.json.', 'Tag v<version>, or bump package.json first.'),
  r('HYG_README_VERSION', 'medium', 'README pins an install version that is not the current version.', 'Update the install line or drop the pin.'),
  r('HYG_NO_LOCKFILE', 'medium', 'Dependencies are declared and no lockfile is committed.', 'Commit the lockfile.'),
  r('HYG_LOCK_STALE', 'medium', 'The lockfile root does not list the same dependency names as package.json.', 'Reinstall and commit the lockfile.'),
  r('HYG_LICENSE_MISMATCH', 'medium', 'The LICENSE text does not look like the license package.json declares.', 'Make them agree.'),
  r('HYG_NO_ROLLBACK', 'medium', 'No rollback plan file or README heading was found.', 'Add a short ROLLBACK.md.'),
  r('HYG_NO_HEALTH', 'medium', 'A service-shaped project has no health endpoint or probe.', 'Add a health endpoint or HEALTHCHECK.'),
  r('HYG_FLAG_NO_REMOVAL', 'medium', 'A feature flag is read with no removal note in the file.', 'Add a dated removal note or delete the flag.'),
  r('HYG_MIGRATION_NO_DOWN', 'medium', 'A migration has an up step and no down step.', 'Add the down step, or say why it cannot be reversed.'),
  r('PUBLISH_ENV', 'high', 'A .env file is inside the package.', 'Exclude it from the package and rotate anything real.', false),
  r('PUBLISH_MAP_SECRET', 'high', 'A packaged source map matches a secret pattern.', 'Rebuild the map without the secret and rotate it.', false),
  r('PUBLISH_ARCHIVE', 'high', 'The tarball could not be read, was too large, or had a bad entry.', 'Pass a local .tar or .tgz under 8 MiB.', false),
  r('ENV_PARITY', 'medium', 'Prod has a cloud pattern that staging does not.', 'Make staging match prod, or record why they differ.'),
  r('INTEL_BUNDLE_MISSING', 'medium', 'release-check --intel found no bundle.', 'Supply a signed bundle with --bundle.', false),
  r('INTEL_BUNDLE_STALE', 'medium', 'The bundle is older than the allowed age.', 'Supply a newer signed bundle.', false),
  r('INTEL_BUNDLE_TAMPERED', 'high', 'The bundle signature or digest did not verify.', 'Obtain the bundle again from a source you trust.', false),
  r('INTEL_BUNDLE_PARTIAL', 'medium', 'The bundle lacks a section the check needs.', 'Supply a full bundle.', false),
  r('INTEL_ADVISORY', 'medium', 'A package version in the lockfile matches an advisory in the bundle.', 'Upgrade to the fixed version.'),
  r('INTEL_KEV', 'high', 'A package version matches a known-exploited entry in the bundle.', 'Upgrade now.'),
  r('INTEL_MALICIOUS', 'high', 'A package version matches a malicious-package entry in the bundle.', 'Remove it and rotate anything it could read.'),
  r('INTEL_EOL', 'high', 'The declared runtime range includes an end-of-life release in the bundle.', 'Raise the runtime range.'),
  r('INTEL_NO_INTEGRITY', 'medium', 'A lockfile entry has no integrity hash.', 'Reinstall to record integrity.'),
  r('INTEL_UNTRUSTED_RESOLVED', 'medium', 'A lockfile entry resolves from an unexpected host.', 'Check the registry setting.')
]);

function families() {
  const rows = [];
  for (const rule of SECRET_RULES) rows.push([rule.id, { id: rule.id, severity: 'high', family: 'secret', why: 'A credential-shaped string was found. Only a hash is stored.', fix: 'Remove it and rotate the credential.', waive: true }]);
  for (const rule of PIPELINE_RULES) rows.push([rule.id, { id: rule.id, severity: 'high', family: `pipeline (${rule.kind})`, why: 'A pipeline file contains a pattern that widens trust or hides a change.', fix: 'Pin, narrow permissions, or remove the remote fetch.', waive: true }]);
  for (const rule of DATABASE_RULES) rows.push([rule.id, { id: rule.id, severity: 'medium', family: `database (${rule.family})`, why: 'A database config or query pattern that is unsafe by default.', fix: 'Bind to localhost or add authentication; use parameters, not string joins.', waive: true }]);
  for (const rule of CLOUD_RULES) rows.push([rule.id, { id: rule.id, severity: 'high', family: `cloud (${rule.provider}, ${rule.iac})`, why: 'An infrastructure file opens a resource to the world or removes a guard. This is a text match, not an account scan.', fix: 'Narrow the range or enable the guard.', citation: rule.citation, waive: true }]);
  for (const rule of AGENT_RULES) rows.push([rule.id, { id: rule.id, severity: 'high', family: 'agent instruction file', why: 'An agent instruction file carries a pattern that can make an assistant run or leak something.', fix: 'Remove it, or narrow it to a reviewed command.', waive: true }]);
  return new Map(rows);
}

let cache = null;
export function ruleCatalog() {
  if (!cache) cache = new Map([...families(), ...STATIC]);
  return cache;
}

/** Error codes. The first pattern that matches the message wins. PS-E000 is the catch-all. */
export const ERRORS = Object.freeze([
  { code: 'PS-E001', pattern: /^Unknown (?:option|command)/, title: 'Unknown option or command', fix: 'Run pramanasutra help. The error may suggest the nearest command.' },
  { code: 'PS-E002', pattern: /^(?:Use |Missing value for )/, title: 'Missing required option or value', fix: 'Add the option the message names.' },
  { code: 'PS-E003', pattern: /regular file|symlink|real directory/i, title: 'Path is not a regular file or real directory', fix: 'Point the option at a real file, not a symlink, folder or device.' },
  { code: 'PS-E004', pattern: /too large|exceeds|at most \d+ characters/i, title: 'Input is larger than the limit', fix: 'Use a smaller file, or split it. Limits are listed in the technical reference.' },
  { code: 'PS-E005', pattern: /^Invalid (?:policy|config)|^Policy |unknown key/i, title: 'Policy or config is invalid', fix: 'Fix the key the message names. Unknown keys fail closed on purpose.' },
  { code: 'PS-E006', pattern: /evidence/i, title: 'Evidence file is invalid or does not match', fix: 'Regenerate it with ingest, or fix the field the message names.' },
  { code: 'PS-E009', pattern: /--base|--since|git ref|git diff/i, title: 'Git ref or git data problem', fix: 'Use a tag or branch name such as main, and run inside a checkout.' },
  { code: 'PS-E011', pattern: /applies to|cannot be combined|^--[a-z-]+ must be|--format|--fail-on|--lang/i, title: 'Option used in the wrong place or with a bad value', fix: 'Check the option list for that command in help.' },
  { code: 'PS-E007', pattern: /attestation|signature|signed|pubkey|public key|private key|--key|--hash/i, title: 'Attestation, signature or key problem', fix: 'Check the key file, the attestation file and that the evidence bytes did not change.' },
  { code: 'PS-E008', pattern: /bundle|intel/i, title: 'Intel bundle problem', fix: 'Check the bundle, its attestation and the public key. Nothing is downloaded.' },
  { code: 'PS-E010', pattern: /history|compare|run-history|baseline/i, title: 'History or baseline file problem', fix: 'Pass a file written by --history or baseline create.' },
  { code: 'PS-E012', pattern: /Unsafe|\.pramanasutraignore|cannot be weakened/i, title: 'Unsafe or forbidden value', fix: 'Remove the value. The tool refuses it by design.' },
  { code: 'PS-E013', pattern: /passport/i, title: 'Passport problem', fix: 'Check the passport file and, if signed, the public key.' },
  { code: 'PS-E014', pattern: /schema|migrat/i, title: 'Schema version problem', fix: 'Run migrate, or use a file written by this version.' },
  { code: 'PS-E000', pattern: /[\s\S]*/, title: 'Other error', fix: 'Read the message. If it looks like a bug, open an issue with the command and version.' }
]);

export function classifyError(message) {
  const text = String(message);
  return ERRORS.find((item) => item.pattern.test(text)) || ERRORS[ERRORS.length - 1];
}

export function errorFooter(message) {
  const { code } = classifyError(message);
  return `[${code}] See ${ERROR_DOC}`;
}

/** Looks up a rule id (FOCUSED_TEST) or an error code (PS-E003). Returns null when unknown. */
export function explain(key) {
  const text = String(key).trim();
  if (/^PS-E\d{3}$/i.test(text)) {
    const hit = ERRORS.find((item) => item.code === text.toUpperCase());
    return hit ? { kind: 'error', code: hit.code, title: hit.title, fix: hit.fix, docs: ERROR_DOC } : null;
  }
  const rule = ruleCatalog().get(text.toUpperCase());
  if (!rule) return null;
  return {
    kind: 'rule', ...rule, docs: RULE_DOC,
    howToWaive: rule.waive ? `Add a waiver to pramanasutra.config.json: {"rule":"${rule.id}","path":"<glob>","reason":"<10+ characters>","owner":"<name>","expires":"YYYY-MM-DD"}. It expires within 366 days.` : 'This rule cannot be waived in config. Fix the cause.'
  };
}

/** Closest rule ids for a mistyped key, for the "did you mean" line. */
export function nearRules(key, limit = 3) {
  const q = String(key).toUpperCase();
  return [...ruleCatalog().keys()].filter((id) => id.includes(q) || q.includes(id) || id.startsWith(q.slice(0, 4))).slice(0, limit);
}
