import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { classifyEvidence, readRegular } from './evidence.mjs';
import { DEFAULT_POLICY } from './policy.mjs';
import { scanSmellLine } from './smells.mjs';
import { collectHistoryStats, flakeScore, rankFlakyTests } from './flaky.mjs';
import { computeChangeImpact, sourcesWithoutTests } from './impact.mjs';

export { rankFlakyTests, computeChangeImpact };

const SKIP_ALWAYS = new Set(['.git', 'node_modules', '.venv', 'venv', '.next', '.nuxt', '.turbo', '.cache', '.idea', '.gradle']);
const SKIP_ROOT = new Set(['dist', 'build', 'target', 'coverage', 'reports', 'pramanasutra-reports', 'vendor', 'bin', 'obj']);
const SOURCE_EXT = /\.(?:[cm]?[jt]sx?|py|go|rs|rb|php|java|kt|swift|dart|cs|vue|svelte|c|cc|cpp|cxx|h|hpp|scala|ex|exs|feature|clj|cljs|hs|lua|r|robot|jmx)$/i;
const TEST_PATH = /(?:^|\/)(?:tests?|__tests__|specs?|e2e)(?:\/|$)|(?:\.test\.|\.spec\.|_test\.(?:go|py|rb|dart|exs?)|_spec\.rb$|(?:^|\/)test_[^/]*\.py$|(?:^|\/)(?:test|spec)[^/]*\.(?:c|cc|cpp|cxx|h|hpp)$|\.feature$|\.robot$|\.jmx$|postman_collection[^/]*\.json$)/i;
const MANIFEST = /(?:^|\/)(?:package\.json|pyproject\.toml|requirements\.txt|pom\.xml|build\.gradle(?:\.kts)?|Cargo\.toml|go\.mod|Gemfile|composer\.json|pubspec\.yaml|CMakeLists\.txt|Makefile|mix\.exs|build\.sbt|Package\.swift|Pipfile|setup\.py|deno\.json|[^/]+\.sln|[^/]+\.csproj|[^/]+\.fsproj)$/;
const TEST_NAME = /[a-z0-9](?:Tests?|Spec|IT)\.(?:java|kt|cs|swift|scala|php|dart)$/;
const FOCUSED = /^\s*(?:(?:await\s+)?(?:(?:test|it|describe)(?:\.[A-Za-z_$]+)*\.only(?:\.[A-Za-z_$]+)*|(?:fit|fdescribe))\s*(?:\(|['"]))/;
const SKIPPED = /^\s*(?:(?:await\s+)?(?:(?:test|it|describe)(?:\.[A-Za-z_$]+)*\.(?:skip|todo)(?:\.[A-Za-z_$]+)*|(?:xit|xtest|xdescribe))\s*(?:\(|['"]))/;
const SKIPPED_ALT = /^\s*(?:@pytest\.mark\.(?:skip|xfail)|@unittest\.skip\w*|@Ignore\b|@Disabled\b|(?:\w+\.)?t\.Skip(?:Now)?\s*\(|pytest\.(?:skip|xfail)\s*\(|self\.skipTest\s*\(|raise\s+unittest\.SkipTest\b|\[(?:Fact|Theory)\(Skip\s*=|\[Ignore(?:Attribute)?\b|#\[ignore(?:\s*=|\])|DISABLED_[A-Z0-9_]+\s*\(|@tag\s+:skip\b)/;
const CONFIG_OR_CI = /(?:^|\/)(?:package\.json|jest\.config\.[^/]+|vitest\.config\.[^/]+|playwright\.config\.[^/]+|cypress\.config\.[^/]+|\.github\/workflows\/[^/]+\.ya?ml|\.gitlab-ci\.yml|Jenkinsfile|azure-pipelines\.yml|bitbucket-pipelines\.yml|\.circleci\/config\.yml)$/i;
const MAX_DEPTH = 22;
const MAX_FILES = 20000;
const MAX_SOURCE_SIZE = 2_000_000;
/** Default skip-age policy when policy.mjs is not extended. Days since blame author-time. */
const DEFAULT_MAX_SKIP_AGE_DAYS = 30;

function toolVersion() {
  try { return JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')).version; }
  catch { return 'unknown'; }
}

function finding(ruleId, severity, confidence, title, description, evidence, recommendation) {
  const hash = createHash('sha256').update(`${ruleId}|${evidence.path || ''}|${evidence.line || 0}|${title}`).digest('hex').slice(0, 12);
  return { id: `PS-${ruleId}-${hash}`, ruleId, severity, confidence, title, description, evidence, recommendation, status: 'observed' };
}
function isTestFile(rel) { return TEST_PATH.test(rel) || TEST_NAME.test(rel); }
function loadIgnore(root) {
  const file = path.join(root, '.pramanasutraignore');
  let text;
  try { text = readRegular(file, 100_000, '.pramanasutraignore must be a regular file (not a symlink)', '.pramanasutraignore is too large').toString('utf8'); }
  catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return []; throw e; }
  const rules = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const negate = line.startsWith('!');
    const body = (negate ? line.slice(1) : line).replace(/\\/g, '/').replace(/^\.\//, '');
    if (!body || body.startsWith('!') || body.includes('..') || body.startsWith('/') || body.startsWith('\\') || line.includes('\0')) throw new Error(`Unsafe .pramanasutraignore entry: ${line}`);
    rules.push(negate ? `!${body}` : body);
  }
  return rules;
}
function ruleToRegExp(rule) {
  let body = '';
  for (let i = 0; i < rule.length; i++) {
    const c = rule[i];
    if (c === '*' && rule[i + 1] === '*') { body += '.*'; i += 1; if (rule[i + 1] === '/') i += 1; }
    else if (c === '*') body += '[^/]*';
    else if (c === '?') body += '[^/]';
    else body += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^(?:${body})(?:/|$)`);
}
function ruleMatches(rel, body) {
  const bare = body.replace(/\/$/, '');
  if (/[*?]/.test(bare)) return ruleToRegExp(bare).test(rel);
  if (body.endsWith('/')) return rel === bare || rel.startsWith(`${bare}/`);
  return rel === body || rel.startsWith(`${body}/`);
}
function isIgnored(rel, rules) {
  let ignored = false;
  for (const rule of rules) {
    const negate = rule.startsWith('!');
    const body = negate ? rule.slice(1) : rule;
    if (ruleMatches(rel, body)) ignored = !negate;
  }
  return ignored;
}
function negationMightEnter(rel, rules) {
  return rules.some((rule) => {
    if (!rule.startsWith('!')) return false;
    const body = rule.slice(1).replace(/\/$/, '');
    return body === rel || body.startsWith(`${rel}/`) || /[*?]/.test(body);
  });
}
function ruleHidesTests(rule) {
  if (rule.startsWith('!')) return false;
  const bare = rule.replace(/\/$/, '');
  return /[*?]/.test(rule) || isTestFile(bare) || /(?:^|\/)(?:tests?|__tests__|specs?|e2e)$/i.test(bare);
}
function existsFile(root, rel) {
  try { return fs.statSync(path.join(root, rel)).isFile(); } catch { return false; }
}

function gitZ(cwd, args) {
  const res = spawnSync('git', ['-C', cwd, ...args], { encoding: 'buffer' });
  if (res.status !== 0) return null;
  return res.stdout.toString('utf8').split('\0').map((line) => line.trim()).filter(Boolean);
}
function safeBase(ref) {
  return typeof ref === 'string' && /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(ref) && !ref.includes('..') ? ref : null;
}
function readChanged(root, baseRef) {
  const unavailable = { files: null, note: 'git diff was not available for this directory, so no changed-file list was collected.' };
  const top = spawnSync('git', ['-C', root, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  if (top.status !== 0) return unavailable;
  const canonical = (p) => { try { return fs.realpathSync.native(p); } catch { return fs.realpathSync(p); } };
  const toplevel = canonical(top.stdout.trim());
  const prefix = path.relative(toplevel, canonical(root)).split(path.sep).join('/');
  const diff = gitZ(toplevel, ['diff', '-z', '--name-only', 'HEAD']);
  if (!diff) return unavailable;
  const names = [
    ...diff,
    ...(gitZ(toplevel, ['diff', '-z', '--name-only', '--cached']) || []),
    ...(gitZ(toplevel, ['ls-files', '-z', '--others', '--exclude-standard']) || [])
  ];
  const base = safeBase(baseRef);
  let baseNote = '';
  if (base) {
    const triple = gitZ(toplevel, ['diff', '-z', '--name-only', `${base}...HEAD`]);
    if (triple) {
      names.push(...triple);
      baseNote = ` Includes names from ${base}...HEAD.`;
    } else baseNote = ` Diff against ${base}...HEAD was not available.`;
  }
  const files = [...new Set(names.map((name) => name.split(path.sep).join('/')).filter((name) => !prefix || name === prefix || name.startsWith(`${prefix}/`)).map((name) => (prefix ? name.slice(prefix.length).replace(/^\//, '') : name)))].sort();
  return { files, note: `Changed-file list is names from git diff, including untracked files.${baseNote} It is not a selection of tests to run.` };
}

export function scanProject(target, options = {}) {
  const targetPath = path.resolve(target);
  const info = fs.lstatSync(targetPath);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('Scan target must be a real directory (not a symlink)');
  const entries = [];
  const limitations = [];
  let skippedSymlinks = 0;
  let oversizedFiles = 0;
  let binaryFiles = 0;
  let ignoredPaths = 0;
  let truncated = false;
  const ignore = loadIgnore(targetPath);
  const stack = [{ absolute: targetPath, depth: 0 }];
  while (stack.length) {
    const { absolute, depth } = stack.pop();
    if (depth > MAX_DEPTH) { truncated = true; continue; }
    let children;
    try { children = fs.readdirSync(absolute, { withFileTypes: true }); }
    catch (e) { limitations.push(`Unreadable directory: ${path.relative(targetPath, absolute) || '.'} (${e.code || 'error'})`); continue; }
    children.sort((a,b)=>a.name.localeCompare(b.name));
    for (const child of children) {
      const full = path.join(absolute, child.name);
      const rel = path.relative(targetPath, full).split(path.sep).join('/');
      if (isIgnored(rel, ignore)) {
        ignoredPaths++;
        if (!(child.isDirectory() && negationMightEnter(rel, ignore))) continue;
      }
      if (child.isSymbolicLink()) { skippedSymlinks++; continue; }
      if (child.isDirectory()) {
        const skip = SKIP_ALWAYS.has(child.name) || (depth === 0 && SKIP_ROOT.has(child.name));
        if (!skip) stack.push({ absolute: full, depth: depth + 1 });
      } else if (child.isFile()) {
        entries.push(path.relative(targetPath, full).split(path.sep).join('/'));
        if (entries.length >= MAX_FILES) { truncated = true; stack.length = 0; break; }
      }
    }
  }
  entries.sort();
  if (skippedSymlinks) limitations.push(`Skipped ${skippedSymlinks} symbolic link(s); they were not followed.`);
  if (truncated) limitations.push('File/depth limit reached; scan is incomplete.');
  const testFiles = entries.filter(isTestFile);
  for (const rel of entries) {
    if (!rel.endsWith('.rs') || isTestFile(rel)) continue;
    try {
      const buf = readRegular(path.join(targetPath, ...rel.split('/')), MAX_SOURCE_SIZE);
      if (!buf.includes(0) && /^\s*#\[cfg\(test\)\]/m.test(buf.toString('utf8'))) testFiles.push(rel);
    } catch { /* unreadable or oversized rust files stay out of the test list */ }
  }
  const findings = [];
  const skipSites = [];
  const manifests = entries.filter(p => MANIFEST.test(p));
  const workflows = entries.filter(p => /^\.github\/workflows\/[^/]+\.ya?ml$/.test(p) || /(?:^|\/)(?:\.gitlab-ci\.yml|Jenkinsfile|azure-pipelines\.yml|bitbucket-pipelines\.yml|\.circleci\/config\.yml|\.buildkite\/pipeline\.yml|\.drone\.yml|woodpecker\.ya?ml)$/.test(p));
  for (const rel of testFiles) {
    if (!SOURCE_EXT.test(rel)) continue;
    const full=path.join(targetPath,...rel.split('/'));
    let lines;
    try {
      const buf = readRegular(full, MAX_SOURCE_SIZE);
      if (buf.includes(0)) { binaryFiles++; continue; }
      lines = buf.toString('utf8').split(/\r?\n/);
    } catch (e) { if (e.code === 'TOO_BIG') oversizedFiles++; continue; }
    for (let i=0; i<lines.length; i++) {
      const line=lines[i];
      // Deliberately small heuristic rule set. Not a language parser.
      if (FOCUSED.test(line)) findings.push(finding('FOCUSED_TEST','high','medium','Focused test found','A focused test declaration may silently omit other tests.',{path:rel,line:i+1},'Remove .only / fit / fdescribe, then execute the full suite.'));
      if (SKIPPED.test(line) || SKIPPED_ALT.test(line)) {
        findings.push(finding('SKIPPED_TEST','low','medium','Skipped test found','A skipped test needs review before release.',{path:rel,line:i+1},'Confirm the skip is intended, tracked and does not conceal a required case.'));
        skipSites.push({ path: rel, line: i + 1 });
      }
      scanSmellLine(rel, line, i + 1, findings, finding);
    }
  }
  for (const rel of entries) {
    if (!CONFIG_OR_CI.test(rel) || testFiles.includes(rel)) continue;
    let lines;
    try {
      const buf = readRegular(path.join(targetPath, ...rel.split('/')), MAX_SOURCE_SIZE);
      if (buf.includes(0)) continue;
      lines = buf.toString('utf8').split(/\r?\n/);
    } catch { continue; }
    for (let i = 0; i < lines.length; i++) scanSmellLine(rel, lines[i], i + 1, findings, finding);
  }
  flagAgedSkips(targetPath, skipSites, findings, options, limitations);
  if (oversizedFiles) limitations.push(`Skipped inspecting ${oversizedFiles} large test file(s) (> ${MAX_SOURCE_SIZE} bytes).`);
  if (binaryFiles) limitations.push(`Skipped inspecting ${binaryFiles} binary test file(s); they contain NUL bytes and were not treated as source.`);
  if (ignoredPaths) limitations.push(`Excluded ${ignoredPaths} path(s) listed in .pramanasutraignore. Excluded content was not inspected.`);
  if (ignore.some(ruleHidesTests)) {
    findings.push(finding('IGNORED_TESTS', 'high', 'high', 'Ignore rule can hide tests', 'A .pramanasutraignore rule matches a test path or a glob. Hidden tests were not inspected, so the gate cannot be ready.', { path: '.pramanasutraignore', line: null }, 'Remove test paths from .pramanasutraignore, or accept that this scan stays incomplete.'));
  }
  let changedFiles = null;
  let impact = null;
  if (options.changed) {
    const changed = readChanged(targetPath, options.base || process.env.GITHUB_BASE_REF);
    changedFiles = changed.files;
    limitations.push(changed.note);
    impact = computeChangeImpact(targetPath, changedFiles, entries);
    limitations.push(impact.note);
  }
  scanIntel(targetPath, entries, findings, limitations);
  const baselinePassed = readLocalStore(targetPath, findings);
  flagChangedWithoutTest(changedFiles, entries, findings, impact);
  if (!testFiles.length) findings.push(finding('NO_TESTS','medium','medium','No tests discovered','No test files matched the starter\'s supported path conventions.',{path:'.',line:null},'Confirm test framework location; add and execute relevant tests.'));
  if (!workflows.length) findings.push(finding('NO_CI','medium','medium','No recognized CI workflow discovered','No recognized CI configuration was found in the files scanned.',{path:'.',line:null},'Verify your CI configuration and enforce required test gates.'));
  const license = entries.some(p => /^(?:LICENSE|LICENSE\.md|LICENSE\.txt|COPYING)$/i.test(p));
  if (!license) findings.push(finding('NO_LICENSE','low','high','No license file at root','A recognized open-source license file was not found at the root.',{path:'.',line:null},'Review intended licensing and add the correct LICENSE file before publication.'));
  const output = {
    schemaVersion: '1.0.0', product: 'PramanaSutra AI', toolVersion: toolVersion(), generatedAt: new Date().toISOString(), scannedPath: path.basename(targetPath) || ".",
    capabilities: { staticAudit:'executed', testExecution:'not-run', browser:'not-supported', securityScan:'pattern-only', performanceTest:'not-run', aiInference:'not-run' },
    inventory: { fileCount:entries.length, testFiles, manifests, ciWorkflows:workflows, changedFiles, baselinePassed, head: gitHead(targetPath), skippedSymlinks, oversizedFiles, binaryFiles, ignoredPaths, partial:truncated || oversizedFiles > 0 || binaryFiles > 0 || ignore.some(ruleHidesTests) || limitations.some(x=>x.startsWith('Unreadable')) },
    findings, limitations, impact,
    releaseGate: null
  };
  return output;
}

const SECRET = /(?:AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk_live_[A-Za-z0-9]{8,}|xox[baprs]-[A-Za-z0-9-]{10,})/;
const HIDDEN = /[\u200b\u200c\u200d\u202a-\u202e\u2066-\u2069]/;
const TEXT = /\.(?:mjs|js|cjs|ts|tsx|py|rb|go|java|cs|yml|yaml|json|md|toml|xml|env|txt|tf|sql)$/i;

function readJsonLimited(root, rel) {
  try {
    return JSON.parse(readRegular(path.join(root, ...rel.split('/')), 100_000, 'not a regular file', 'too large').toString('utf8'));
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null;
    throw e;
  }
}

function readLocalStore(targetPath, findings) {
  let baselinePassed = null;
  const baseline = readJsonLimited(targetPath, '.pramanasutra/baseline.json');
  if (baseline) {
    if (!Number.isInteger(baseline.passed) || baseline.passed < 0 || baseline.passed > 1_000_000) throw new Error('baseline.json passed must be an integer from 0 to 1000000');
    baselinePassed = baseline.passed;
  }
  const quarantine = readJsonLimited(targetPath, '.pramanasutra/quarantine.json');
  if (quarantine) {
    const tests = Array.isArray(quarantine.tests) ? quarantine.tests.slice(0, 500) : [];
    const now = Date.now();
    for (const item of tests) {
      if (!item || typeof item.id !== 'string' || item.id.length < 1 || item.id.length > 200 || item.id.includes('\0')) throw new Error('quarantine.json test id is invalid');
      const expires = Date.parse(item.expires);
      if (Number.isNaN(expires)) throw new Error('quarantine.json expires is not a date');
      if (expires < now) findings.push(finding('QUARANTINE_EXPIRED', 'high', 'high', 'Quarantine expired', 'A listed test is still quarantined and its expiry is in the past. The test id is not copied here.', { path: '.pramanasutra/quarantine.json', line: null }, 'Fix the test and remove the quarantine entry, or set a new expiry.'));
    }
  }
  const stats = collectHistoryStats(targetPath);
  let flakes = 0;
  for (const row of stats.values()) {
    if (flakes >= 50) break;
    if (!(row.pass > 0 && row.fail > 0)) continue;
    flakes += 1;
    const score = flakeScore(row);
    findings.push(finding('FLAKY_TEST', 'high', 'high', 'Test both passed and failed in local history', `One test name is pass in one history file and fail in another. Offline flake score ${score} (fail rate plus capped duration variance). The name is not copied here. No analytics service was contacted.`, { path: '.pramanasutra/history', line: null }, 'Reproduce the flip locally. This is a file comparison, not a hosted flake score.'));
  }
  return baselinePassed;
}

function resolveMaxSkipAgeDays(options = {}) {
  const n = options.maxSkipAgeDays ?? options.policy?.maxSkipAgeDays ?? DEFAULT_MAX_SKIP_AGE_DAYS;
  return Number.isInteger(n) && n > 0 && n <= 3650 ? n : DEFAULT_MAX_SKIP_AGE_DAYS;
}

/** Read-only git blame author-time for one line. Returns epoch seconds or null. */
function blameAuthorTime(root, rel, line) {
  if (!Number.isInteger(line) || line < 1 || line > 1_000_000) return null;
  if (typeof rel !== 'string' || !rel || rel.includes('\0') || rel.includes('..')) return null;
  const res = spawnSync('git', ['-C', root, 'blame', '-L', `${line},${line}`, '--porcelain', '--', rel], { encoding: 'utf8' });
  if (res.status !== 0) return null;
  const match = res.stdout.match(/^author-time\s+(\d+)$/m);
  if (!match) return null;
  const epoch = Number(match[1]);
  return Number.isFinite(epoch) && epoch > 0 ? epoch : null;
}

function flagAgedSkips(root, skipSites, findings, options, limitations) {
  if (!skipSites.length) return;
  const maxDays = resolveMaxSkipAgeDays(options);
  const nowSec = Math.floor((options.now instanceof Date ? options.now.getTime() : Date.now()) / 1000);
  let blamed = 0;
  let unavailable = 0;
  for (const site of skipSites.slice(0, 100)) {
    const epoch = blameAuthorTime(root, site.path, site.line);
    if (epoch == null) {
      unavailable += 1;
      continue;
    }
    blamed += 1;
    const ageDays = Math.floor((nowSec - epoch) / 86400);
    if (ageDays > maxDays) {
      findings.push(finding('SKIP_AGED', 'medium', 'high', 'Skipped test older than policy age', `A skip line is older than maxSkipAgeDays (${maxDays}). Age is from git blame author-time only.`, { path: site.path, line: site.line }, 'Un-skip and fix the case, or refresh the skip with a tracked reason.'));
    }
  }
  if (blamed === 0 && unavailable > 0) {
    limitations.push('git blame was not available for skipped lines, so skip age was not evaluated. No dates were invented.');
  }
}

function flagChangedWithoutTest(changedFiles, entries, findings, impact) {
  if (!Array.isArray(changedFiles)) return;
  const missing = impact ? sourcesWithoutTests(impact) : null;
  if (missing) {
    for (const rel of missing) {
      findings.push(finding('CHANGED_WITHOUT_TEST', 'high', 'high', 'Changed source has no matching test', 'A changed source file has no affected test via the JS/TS import graph and no same-stem test file. The match is static, not a bundler resolve.', { path: rel, line: null }, 'Add a test that imports this module, or a same-stem test file, or review the change without treating this scan as proof of coverage.'));
    }
    return;
  }
  const source = /\.(?:[cm]?[jt]sx?|py|go)$/i;
  for (const rel of changedFiles) {
    if (!source.test(rel) || isTestFile(rel)) continue;
    const base = rel.split('/').pop().replace(/\.[^.]+$/, '');
    if (base.length < 1 || base.length > 80) continue;
    const related = entries.some((item) => item.endsWith(`/${base}.test.js`) || item.endsWith(`/${base}.spec.js`) || item.endsWith(`/${base}.test.ts`) || item.endsWith(`/${base}_test.py`) || item === `${base}.test.js` || item === `test_${base}.py`);
    if (!related) findings.push(finding('CHANGED_WITHOUT_TEST', 'high', 'high', 'Changed source has no matching test name', 'A changed source file has no test file that uses the same stem. The match is a file name, not a call graph.', { path: rel, line: null }, 'Add a test named after this file, or review the change without treating this scan as proof of coverage.'));
  }
}

function scanIntel(targetPath, entries, findings, limitations) {
  limitations.push('Secret, workflow pin, hidden-character and Node engine checks are text patterns. No CVE database, cloud API, database or browser was contacted.');
  for (const rel of entries) {
    if (!TEXT.test(rel) && !/(^|\/)Dockerfile$/.test(rel) && !rel.startsWith('.github/workflows/')) continue;
    const full = path.join(targetPath, ...rel.split('/'));
    let lines;
    try {
      const buf = readRegular(full, 256_000);
      if (buf.includes(0)) continue;
      lines = buf.toString('utf8').split(/\r?\n/);
    } catch { continue; }
    const workflow = /^\.github\/workflows\/[^/]+\.ya?ml$/.test(rel);
    lines.forEach((line, index) => {
      if (SECRET.test(line)) findings.push(finding('SECRET_PATTERN', 'high', 'high', 'Credential-shaped string', 'A line matches a known token prefix. The value is not copied into this finding.', { path: rel, line: index + 1 }, 'Remove the token from the file and rotate it if it was real. This match is a pattern, not a proof of a live secret.'));
      if (/expect\(\s*true\s*\)\.toBe\(\s*true\s*\)/.test(line) || /\bassert\s+True\b/.test(line) || /assert(?:\.strictEqual|\.equal|\.deepEqual)\(\s*([A-Za-z_$][\w$]*)\s*,\s*\1\s*\)/.test(line)) findings.push(finding('WEAK_ASSERTION', 'high', 'high', 'Assertion that cannot fail', 'The assertion compares a constant to itself or asserts true. A real result is not checked.', { path: rel, line: index + 1 }, 'Assert the value the test is meant to prove.'));
      if (/\|\|\s*true\b/.test(line) || /continue-on-error:\s*true\b/.test(line) || line.includes('--passWith' + 'NoTests')) findings.push(finding('HIDES_FAILURE', 'high', 'high', 'Command can hide a test failure', 'A script or workflow forces success, continues after an error, or allows a run with no tests.', { path: rel, line: index + 1 }, 'Remove the success override so a failing test fails the job.'));
      if (/(?:postgres|mysql|mongodb):\/\/[^:\s]+:[^@\s]+@/.test(line)) findings.push(finding('DB_CREDENTIAL', 'high', 'high', 'Database URL with a password', 'A connection string includes a password. The value is not copied into this finding.', { path: rel, line: index + 1 }, 'Remove the password from the file. Use a secret store. This is a pattern match, not a live database check.'));
      if (/\.tf$/.test(rel) && /0\.0\.0\.0\/0/.test(line)) findings.push(finding('PUBLIC_NETWORK', 'high', 'high', 'Network open to the world', 'A Terraform file contains 0.0.0.0/0. No cloud account was queried.', { path: rel, line: index + 1 }, 'Restrict the range. This is a text match, not a cloud scan.'));
      if (/(^|\/)Dockerfile$/.test(rel) && /^\s*FROM\s+\S+:latest\b/.test(line)) findings.push(finding('FLOATING_BASE', 'high', 'high', 'Container base uses latest', 'FROM :latest can change without a commit. No registry was contacted.', { path: rel, line: index + 1 }, 'Pin the base image by digest or an exact version.'));
      if (HIDDEN.test(line)) findings.push(finding('HIDDEN_UNICODE', 'high', 'high', 'Hidden Unicode in source', 'A zero-width or direction character is on this line. It can hide text from a reviewer.', { path: rel, line: index + 1 }, 'Delete the hidden character and review the line in a hex view.'));
      if (!workflow) return;
      const uses = line.match(/^\s*-?\s*uses:\s*([^\s#]+)/);
      if (!uses) return;
      const ref = uses[1];
      if (ref.startsWith('./') || ref.startsWith('$/') || /@[0-9a-f]{40}$/.test(ref)) return;
      if (ref.includes('@')) findings.push(finding('UNPINNED_ACTION', 'high', 'high', 'GitHub Action is not pinned', 'A workflow uses a tag or branch. That ref can move.', { path: rel, line: index + 1 }, 'Pin uses: to a 40-character commit SHA.'));
    });
  }
  const manifest = entries.includes('package.json') ? path.join(targetPath, 'package.json') : null;
  if (!manifest) return;
  let pkg;
  try { pkg = JSON.parse(readRegular(manifest, 256_000).toString('utf8')); } catch { return; }
  const engines = pkg.engines && typeof pkg.engines.node === 'string' ? pkg.engines.node : '';
  if (/(?:^|[^\d])(?:16|18)(?:[^\d]|$)/.test(engines)) {
    findings.push(finding('NODE_EOL', 'high', 'high', 'Node range includes an end-of-life release', 'This tool snapshot treats Node 16 and Node 18 as end of life. The check is a dated list, not a live feed.', { path: 'package.json', line: null }, 'Raise engines.node above those releases. Confirm the date of this snapshot before treating it as current.'));
  }
  const spaces = Array.isArray(pkg.workspaces) ? pkg.workspaces : (pkg.workspaces && Array.isArray(pkg.workspaces.packages) ? pkg.workspaces.packages : []);
  for (const pattern of spaces) {
    if (typeof pattern !== 'string' || !pattern.endsWith('/*')) continue;
    const parent = pattern.slice(0, -2);
    const prefix = parent ? `${parent}/` : '';
    const children = new Set(entries.filter((item) => item.startsWith(prefix) && item.slice(prefix.length).includes('/')).map((item) => item.slice(prefix.length).split('/')[0]));
    for (const name of children) {
      const root = `${prefix}${name}/`;
      if (!entries.some((item) => item.startsWith(root) && TEST_PATH.test(item))) {
        findings.push(finding('PACKAGE_NO_TESTS', 'medium', 'medium', 'Workspace package has no detected tests', `${root} is a workspace package and no test file was found inside it.`, { path: root, line: null }, 'Add tests in that package, or do not treat this scan as coverage of it.'));
      }
    }
  }
}

function gitHead(root) {
  const probe = spawnSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' });
  return probe.status === 0 ? probe.stdout.trim() : null;
}

export function evaluateGate(report, evidence = null, policy = DEFAULT_POLICY, context = {}) {
  const blocking = report.findings.filter(f =>
    ['critical', 'high'].includes(f.severity) ? (f.ruleId !== 'FOCUSED_TEST' || policy.blockOnFocusedTests)
      : (f.ruleId === 'SKIPPED_TEST' && policy.blockOnSkippedTests));
  const ev = classifyEvidence(evidence, {
    head: report.inventory?.head || null,
    now: context.now,
    testFiles: report.inventory?.testFiles?.length || 0,
    baselinePassed: report.inventory?.baselinePassed ?? null,
    blockOnTestCountDrop: policy.blockOnTestCountDrop === true,
    blockOnFlakyPass: policy.blockOnFlakyPass === true,
    minCoverageLines: policy.minCoverageLines,
    minCoverageBranches: policy.minCoverageBranches,
    minDiffCoverage: policy.minDiffCoverage,
    minMutationScore: policy.minMutationScore,
    maxSkipAgeDays: policy.maxSkipAgeDays,
    minSections: policy.minSections
  });
  const reasons = [];
  let decision;
  if (blocking.length) {
    decision = 'NO_GO'; reasons.push(`Found ${blocking.length} blocking static finding(s) under policy "${policy.name}".`);
  } else if (ev.state === 'failing') {
    decision = 'NO_GO'; reasons.push(...ev.reasons);
  } else {
    const missing = [];
    if (policy.releaseRequiresExecutedEvidence && ev.state !== 'passing') missing.push(...ev.reasons);
    if (report.inventory.partial) missing.push('Scan is incomplete; treat uninspected content as unknown.');
    if (policy.requireTests && !report.inventory.testFiles.length) missing.push('No test files detected by supported naming conventions.');
    if (policy.requireCi && !report.inventory.ciWorkflows.length) missing.push('No recognized CI workflow detected.');
    if (policy.requireLicense && report.findings.some(f => f.ruleId === 'NO_LICENSE')) missing.push('No license file at root.');
    if (policy.name === 'strict' && evidence && evidence.github && !context.attestationOk) missing.push('Strict policy refuses a github object with no matching local attestation. That object can be typed by hand.');
    if (report.findings.some((item) => item.ruleId === 'PACKAGE_NO_TESTS')) missing.push('A workspace package has no detected tests.');
    if (report.intel && report.intel.review && report.intel.reason) missing.push(report.intel.reason);
    if (missing.length) { decision = 'REVIEW_REQUIRED'; reasons.push(...missing); }
    else { decision = 'READY_FOR_HUMAN_APPROVAL'; reasons.push('All policy checks satisfied by supplied evidence and static inspection. A human must still approve and deploy.'); }
  }
  return { decision, policy: policy.name, reasons, requiresHumanApproval: true, executedTestEvidence: ev.state === 'passing' || ev.state === 'failing', evidenceState: ev.state, automatedDeploymentAuthorized: false };
}
