#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanProject, evaluateGate, rankFlakyTests } from '../lib/scanner.mjs';
import { loadPolicy } from '../lib/policy.mjs';
import { loadEvidence, readRegular } from '../lib/evidence.mjs';
import { ingestText } from '../lib/ingest.mjs';
import { diffOpenapi } from '../lib/openapi.mjs';
import { attestBytes, signEvidence, verifyAttestation } from '../lib/attest.mjs';
import { passport, controlMap, verifyPassport, diffPassports, badgeSvg, badgeEndpoint, passportHtml } from '../lib/passport.mjs';
import { applyConfig, createBaseline, discoverConfig, proposeConfig } from '../lib/config.mjs';
import { errorFooter, explain, nearRules, ruleCatalog } from '../lib/catalog.mjs';
import { runDoctor } from '../lib/doctor.mjs';
import { annotations, codeQuality, commentBody, junit, sonar, stepSummary } from '../lib/formats.mjs';
import { commitSubjects, draftNotes } from '../lib/hygiene.mjs';
import { compareRuns, compareText, listRuns, readRunFile, recordRun, trendOf } from '../lib/history.mjs';
import { migrateDocument } from '../lib/migrate.mjs';
import { gateWorkspaces, workspaceMarkdown } from '../lib/workspaces.mjs';
import { handleMcp } from '../lib/mcp.mjs';
import { anonymizeReport, markdown, sarif, writeReports } from '../lib/report.mjs';
import { writeImpactJson } from '../lib/impact.mjs';
import { supportedIdes, listAgents, installSkills, uninstallSkills } from '../lib/installer.mjs';
import { assessIntel, briefDeltas, briefText, parseNpmLock, publishCheck, scanAgentTree, toCycloneDx, verifyIntelBundle } from '../lib/intel.mjs';
import { completionScript } from '../lib/completions.mjs';
import { approvalFresh, approvalOf, auditFramework, exportBundle, installOfflineGuard, networkContacts, verifySelf, waiverEntry, writeWaiverFile } from '../lib/trust.mjs';
import { coverageDiffReport, gitUnifiedDiff, parseChangedLinesJson, parseUnifiedDiffLines } from '../lib/coverage-diff.mjs';
import { auditProtection, parseProtectionPolicy, policyFromRuleset } from '../lib/protect.mjs';

const VERSION = (() => { try { return JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')).version; } catch { return 'unknown'; } })();
const HELP = `PramanaSutra AI v${VERSION} — evidence-first QA & release review (by Vatsal Shah)
Usage:
  pramanasutra version
  pramanasutra faq [--json]
  pramanasutra completions <bash|zsh|fish|powershell>
  pramanasutra doctor [--json] [--path <dir>] [--policy <file>] [--evidence <file>]
  pramanasutra explain <RULE_ID|PS-E000> [--json]   (explain --list prints every rule id)
  pramanasutra agents list [--json]
  pramanasutra scan --path <dir> [--changed] [--base <ref>] [--changed-since <ref>] [--out <dir>] [--no-report] [--no-config] [--hygiene] [--history] [--summary] [--anonymize] [--json] [--quiet] [--format json|sarif|md|junit|codequality|github|sonar|comment] [--fail-on critical|high|medium|low] [--lang <code>]
  pramanasutra release-check --path <dir> [--evidence <file>] [--attestation <file>] [--policy <file>] [--changed] [--base <ref>] [--changed-since <ref>] [--out <dir>] [--no-report] [--no-config] [--hygiene] [--history] [--summary] [--json] [--quiet] [--format json|sarif|md|junit|codequality|github|sonar|comment] [--fail-on critical|high|medium|low]
  pramanasutra workspaces --path <dir> [--evidence <file>] [--policy <file>] [--changed] [--base <ref>] [--affected] [--out <dir>] [--json]
  pramanasutra config init --path <dir> [--out <file>] [--force]
  pramanasutra config show --path <dir> [--json]
  pramanasutra baseline create --path <dir> --out <baseline.json> --reason <text>
  pramanasutra history --path <dir> [--json]
  pramanasutra compare --path <dir> | --from <run.json> --to <run.json> [--json]
  pramanasutra release-notes --path <dir> [--since <ref>] [--out <file>]
  pramanasutra migrate --input <file> --out <file>
  pramanasutra flaky --path <dir> [--json]
  pramanasutra openapi-diff --from <base.json> --to <head.json> [--out <diff.json>] [--json]
  pramanasutra ingest --input <report> --out <evidence.json> [--format auto|junit|trx|tap|jest|mocha|pytest|go|axe|lighthouse|stryker|playwright|cypress|k6|nunit|xunit|rspec|pit|cargo-mutants|go-mutesting|pa11y|dredd|lcov|cobertura|jacoco|sarif]
  pramanasutra coverage-diff --input <lcov|cobertura|jacoco> (--diff <unified.diff|lines.json> | --path <repo> [--base <ref>]) [--threshold <0-100>] [--out <evidence.json>] [--format auto|lcov|cobertura|jacoco] [--json]
  pramanasutra protect --input <policy-or-ruleset.json> [--json]
  pramanasutra attest --evidence <file> --out <attestation.json> [--hash sha256|sha384|sha512 | --key <ed25519-private.pem>]
  pramanasutra verify --evidence <file> [--attestation <file>] [--pubkey <ed25519-public.pem>] [--json]
  pramanasutra passport --path <dir> --out <passport.json> [--evidence <file>] [--policy <file>] [--key <ed25519-private.pem>] [--approver <name> [--approval-note <text>]] [--badge <file.svg>] [--html <file.html>]
  pramanasutra passport verify --input <passport.json> [--pubkey <ed25519-public.pem>] [--json]
  pramanasutra passport diff --from <old.json> --to <new.json> [--json]
  pramanasutra export --path <dir> --out <map.json>
  pramanasutra ask --report <report.json> --question <text>
  pramanasutra mcp --report <report.json>
  pramanasutra intel verify --bundle <file> --attestation <file> --pubkey <pem> [--max-age <days>]
  pramanasutra intel status --bundle <file> [--max-age <days>]
  pramanasutra brief --inventory <previous.json> --bundle <file>
  pramanasutra publish-check --path <dir-or-tarball>
  pramanasutra agent-scan --path <dir> [--out <sarif.json>]
  pramanasutra sbom --path <dir> --out <bom.json>
  pramanasutra init --ide <${supportedIdes.join('|')}|all> --target <existing-dir> [--force] [--dry-run]
  pramanasutra init --uninstall --target <existing-dir> [--force]
  pramanasutra help

Exit codes: 0 READY_FOR_HUMAN_APPROVAL or a non-gate command; 1 invalid input/error; 2 NO_GO; 3 REVIEW_REQUIRED.
ingest writes evidence JSON. It does not run tests. ingest --format sarif reads a local SARIF 2.1.0 file. An error-level result is a failure. It does not upload that file. attest writes a local sha256, sha384, or sha512. It is not Sigstore. passport is unsigned unless you pass your own --key. export is a control-name map, not a certification.
Config: a pramanasutra.config.json at the scanned root is read automatically (presets, per-path rules, dated waivers, baseline). --no-config ignores it. --policy replaces the policy part of the config. Waived and baselined findings stay listed in the report.
--history writes one small summary per run under .pramanasutra/history/runs/ in the scanned folder. Nothing else is written there.
Every error prints a PS-E code and a docs link. Run explain with that code.
flaky ranks tests from local .pramanasutra/history offline. It does not run tests or call a hosted flake service.
openapi-diff compares two local OpenAPI JSON files. A removed path or method exits 2. It is not a full specification diff and it makes no network call.
coverage-diff computes changed-line coverage from a local lcov, Cobertura or JaCoCo report. It does not run tests. Below --threshold exits 2 and lists files to fix.
protect reads a local branch-protection policy or ruleset file and fails when a bypass path remains. It does not call the GitHub API.
ask and mcp read a local report. They do not call a model or a CVE feed. The question text is not copied into the answer.
intel verify checks a local Ed25519 signature on a bundle file. It does not download OSV, KEV, EPSS or endoflife.date. It is not Sigstore.
release-check --intel applies a local bundle. Without --intel the gate does not require a bundle. A missing, stale, tampered or partial bundle is REVIEW_REQUIRED, not a silent pass.
sbom writes CycloneDX 1.6 fields from package-lock.json. That is not an official schema validation.
Every scan and release-check writes report.md, report.html, report.json and report.sarif.json unless you pass --no-report.
When --changed writes reports, impact.json is written beside them. A suggested test command may be printed; it is never executed.
scan and release-check use the same exit codes. Exit 0 is only READY_FOR_HUMAN_APPROVAL. A scan with no evidence file is REVIEW_REQUIRED.
Default directory: ./pramanasutra-reports. Change it with --out. --json without --out prints JSON and does not write a folder. --changed lists git diff names, including untracked files, plus base...HEAD when --base or GITHUB_BASE_REF is set. It does not choose tests.
Static audit NEVER executes project tests. No additional AI key required.`;
const OPTION_VALUE = new Set(['--reason','--since','--changed-since','--approver','--approval-note','--badge','--html','--path','--out','--ide','--target','--evidence','--policy','--format','--fail-on','--input','--attestation','--report','--question','--hash','--lang','--base','--key','--pubkey','--from','--to','--bundle','--bundle-attestation','--inventory','--max-age','--owner','--expires','--ticket','--as','--framework','--commit','--approval','--diff','--threshold']);
const HASHES = new Set(['sha256', 'sha384', 'sha512']);
function assign(flags, key, value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > 4096 || /[\0\r\n]/.test(value)) {
    throw new Error(`--${key} must be one line of at most 4096 characters`);
  }
  if (key === 'hash' && !HASHES.has(value)) throw new Error('--hash must be sha256, sha384, or sha512');
  if (key === 'lang' && !/^[a-z]{2}(?:-[a-z0-9]{2,8})?$/.test(value)) throw new Error('--lang must be a language code such as en or en-us');
  if ((key === 'base' || key === 'since' || key === 'changed-since') && (!/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(value) || value.includes('..'))) throw new Error('--base must be a git ref such as main or origin/main');
  if (key === 'threshold') {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error('--threshold must be a number from 0 to 100');
    flags[key] = n;
    return;
  }
  flags[key] = value;
}
const OPTION_FLAG = new Set(['--hygiene','--history','--affected','--summary','--no-config','--list','--force','--json','--no-report','--changed','--quiet','--dry-run','--uninstall','--intel','--anonymize','--offline','--network']);
const COMMANDS = ['version','doctor','agents','scan','release-check','flaky','openapi-diff','verify','verify-self','init','help','ingest','coverage-diff','protect','attest','passport','export','ask','mcp','intel','brief','publish-check','agent-scan','sbom','explain','compare','history','baseline','config','workspaces','release-notes','migrate','faq','waive','approve','audit','completions'];
function parse(raw) {
  const flags={}; const words=[];
  for(let i=0;i<raw.length;i++) {
    const word=raw[i];
    const eq = word.indexOf('=');
    if (eq > 2 && word.startsWith('--') && OPTION_VALUE.has(word.slice(0, eq))) {
      assign(flags, word.slice(2, eq), word.slice(eq + 1));
      continue;
    }
    if(OPTION_FLAG.has(word)) {flags[word.slice(2)]=true;continue;}
    if(OPTION_VALUE.has(word)) {
      if(!raw[i+1] || raw[i+1].startsWith('--')) throw new Error(`Missing value for ${word}`);
      assign(flags, word.slice(2), raw[++i]);continue;
    }
    if(word==='--help'||word==='-h'||word==='--version'||word==='-v') { words.push(word); continue; }
    if(word.startsWith('-')) throw new Error(`Unknown option: ${word}`);
    words.push(word);
  }
  return { flags, words };
}
function suggest(word) {
  let best = '';
  let score = 0;
  for (const command of COMMANDS) {
    let same = 0;
    for (let i = 0; i < Math.min(command.length, word.length); i++) if (command[i] === word[i]) same++;
    if (same > score) { score = same; best = command; }
  }
  return score >= 2 ? ` Did you mean "${best}"?` : '';
}
function emit(value, json=false) { if(json) console.log(JSON.stringify(value,null,2)); else if(typeof value==='string') console.log(value); else console.log(JSON.stringify(value,null,2)); }
export function main(rawArgs=process.argv.slice(2)) {
  try {
    const { flags, words }=parse(rawArgs);
    const command=words[0] || 'help';
    if (flags.offline || process.env.PRAMANASUTRA_OFFLINE === '1') installOfflineGuard();
    if (flags.hash && command !== 'attest') throw new Error('--hash applies to attest only');
    if (flags.key && command !== 'attest' && !(command === 'passport' && !words[1])) throw new Error('--key applies to attest and passport only');
    if (flags.key && flags.hash) throw new Error('--key and --hash cannot be combined');
    if (flags.pubkey && command !== 'verify' && command !== 'release-check' && !(command === 'intel' && words[1] === 'verify') && !(command === 'passport' && words[1] === 'verify')) throw new Error('--pubkey applies to verify, release-check, intel verify and passport verify only');
    if (flags['changed-since']) { flags.changed = true; flags.base = flags['changed-since']; }
    const pubkey = flags.pubkey ? readRegular(flags.pubkey, 20_000, '--pubkey must be a regular file (not a symlink)').toString('utf8') : null;
    if(command==='help' || command==='--help' || command==='-h' || words.includes('--help') || words.includes('-h')) {console.log(HELP);return 0;}
    if(command==='version' || command==='--version' || command==='-v') {
      const line = process.env.NO_COLOR ? `PramanaSutra AI ${VERSION}` : `PramanaSutra AI ${VERSION}\nOffline QA and release check. A person decides.`;
      emit(flags.json?{product:'PramanaSutra AI',version:VERSION,offline:true}:line,!!flags.json);return 0;
    }
    if(command==='faq') {
      const file = new URL('../faq.json', import.meta.url);
      const items = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (flags.json) emit({ items }, true);
      else for (const item of items) console.log(`${item.q}\n${item.a}\n`);
      return 0;
    }
    if(command==='completions') {
      process.stdout.write(completionScript(words[1] || '', COMMANDS));
      return 0;
    }
    if(command==='verify-self') {
      const here = flags.path ? path.resolve(flags.path) : fileURLToPath(new URL('../../..', import.meta.url));
      const doc = verifySelf(here);
      emit(flags.json ? doc : `${doc.name}@${doc.version}. Public key file: ${doc.publicKeyPresent ? 'present' : 'absent'}. Sigstore: no. Contacts: none. ${doc.note}`, !!flags.json);
      return doc.publicKeyPresent ? 0 : 3;
    }
    if(command==='waive') {
      if (!words[1] || !flags.path || !flags.owner || !flags.expires || !flags.reason || !flags.out) throw new Error('Use waive <RULE_ID> --path <glob> --owner <name> --expires YYYY-MM-DD --reason <text> --out <config.json> [--ticket <id>]');
      const entry = waiverEntry({ rule: words[1], glob: flags.path, reason: flags.reason, owner: flags.owner, expires: flags.expires, ticket: flags.ticket });
      const count = writeWaiverFile(path.resolve(flags.out), entry);
      console.log(`Wrote waiver ${entry.rule} to ${flags.out}. ${count} waiver(s) in the file. It stays listed in the report until it expires.`);
      return 0;
    }
    if(command==='approve') {
      if (!flags.report) throw new Error('Use approve --report <file> --approver <name> --out <approval.json>, or approve check --report <file> --approval <file>');
      if (words[1] !== 'check' && !flags.approver) throw new Error('Use approve --report <file> --approver <name> --out <approval.json>');
      const reportBytes = readRegular(flags.report, 5_000_000, '--report must be a regular file (not a symlink)', 'Report is too large');
      if (words[1] === 'check') {
        if (!flags.approval) throw new Error('Use approve check --report <file> --approval <file>');
        const record = JSON.parse(readRegular(flags.approval, 100_000, '--approval must be a regular file (not a symlink)').toString('utf8'));
        const fresh = approvalFresh(record, reportBytes);
        emit(flags.json ? { fresh, reportSha256: record.reportSha256 } : (fresh ? 'Approval matches this report.' : 'Stale. The report bytes changed after the approval.'), !!flags.json);
        return fresh ? 0 : 2;
      }
      if (!flags.out) throw new Error('Use approve --report <file> --as <name> --out <approval.json>');
      const record = approvalOf(reportBytes, flags.approver, flags.commit || '');
      fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true });
      fs.writeFileSync(path.resolve(flags.out), `${JSON.stringify(record, null, 2)}\n`);
      console.log(`Wrote ${flags.out}. Bound to ${record.reportSha256.slice(0, 16)}. Not Sigstore.`);
      return 0;
    }
    if(command==='audit') {
      if (!flags.framework) throw new Error('Use audit --framework soc2|iso27001|nist-ssdf|slsa|asvs|cra');
      const doc = auditFramework(flags.framework);
      emit(flags.json ? doc : `${doc.framework} map ${doc.mapVersion}. ${doc.note}\n` + doc.controls.map((item) => `${item.state.toUpperCase()} ${item.id}: ${item.evidence}`).join('\n'), !!flags.json);
      return 0;
    }
    if(command==='coverage-diff') {
      if (!flags.input) throw new Error('Use coverage-diff --input <lcov|cobertura|jacoco> with --diff <file> or --path <repo>');
      const reportText = readRegular(flags.input, 20_000_000, '--input must be a regular file (not a symlink)', 'Coverage report is too large').toString('utf8');
      let changed;
      if (flags.diff) {
        const diffText = readRegular(flags.diff, 20_000_000, '--diff must be a regular file (not a symlink)', 'Diff file is too large').toString('utf8');
        changed = diffText.trimStart().startsWith('{') ? parseChangedLinesJson(diffText) : parseUnifiedDiffLines(diffText);
      } else if (flags.path) {
        changed = parseUnifiedDiffLines(gitUnifiedDiff(path.resolve(flags.path), flags.base || null));
      } else throw new Error('Use coverage-diff with --diff <unified.diff|lines.json> or --path <repo> [--base <ref>]');
      const threshold = flags.threshold === undefined ? null : flags.threshold;
      const result = coverageDiffReport({ reportText, format: flags.format || 'auto', changed, threshold });
      if (flags.out) {
        const evidence = {
          schemaVersion: '1.1.0',
          source: 'local-executed',
          command: 'coverage-diff',
          executedAt: new Date().toISOString(),
          exitCode: result.below ? 1 : 0,
          passed: result.covered,
          failed: Math.max(0, result.total - result.covered),
          skipped: 0,
          environment: null,
          commit: null,
          coverage: {
            diffPct: result.diffPct,
            format: result.format,
            ...(result.uncoveredFiles.length ? { uncoveredFiles: result.uncoveredFiles } : {})
          }
        };
        fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true });
        fs.writeFileSync(path.resolve(flags.out), `${JSON.stringify(evidence, null, 2)}\n`);
      }
      emit(flags.json ? result : result.message, !!flags.json);
      return result.below ? 2 : 0;
    }
    if(command==='protect') {
      if (!flags.input) throw new Error('Use protect --input <policy-or-ruleset.json>');
      const raw = JSON.parse(readRegular(flags.input, 1_000_000, '--input must be a regular file (not a symlink)', 'Protection policy is too large').toString('utf8'));
      const looksRuleset = !!(raw.required_status_checks || raw.required_pull_request_reviews || raw.bypass_actors || raw.allow_force_pushes || raw.enforce_admins);
      const policy = looksRuleset ? policyFromRuleset(raw) : parseProtectionPolicy(raw);
      const doc = auditProtection(policy);
      emit(flags.json ? doc : `${doc.decision}. ${doc.summary}${doc.bypass.length ? `\nBypass paths:\n- ${doc.bypass.join('\n- ')}` : ''}\n${doc.note}`, !!flags.json);
      return doc.enforced ? 0 : 2;
    }
    if(command==='doctor') {
      const probe = runDoctor({ cwd: flags.path ? path.resolve(flags.path) : process.cwd(), policyFile: flags.policy || null, evidenceFile: flags.evidence || null });
      const contacts = flags.network ? networkContacts() : null;
      const obj={product:'PramanaSutra AI',version:VERSION,node:process.version,platform:process.platform,ok:probe.ok,offline:true,aiInference:false,root:process.cwd(),checks:probe.checks, ...(contacts ? { network: contacts } : {})};
      if (flags.json) emit(obj, true);
      else {
        console.log(`PramanaSutra doctor: v${VERSION}, Node ${process.version}, ${process.platform}. ${obj.ok?'Ready for offline static QA.':'Not ready. See the failing checks.'} No additional AI key needed.`);
        for (const item of probe.checks) console.log(`  ${item.status.toUpperCase().padEnd(4)} ${item.id}: ${item.message}${item.hint ? ` (${item.hint})` : ''}`);
        if (contacts) console.log(`Network: ${contacts.contacts.length} contact(s). ${contacts.note}`);
      }
      return obj.ok?0:1;
    }
    if(command==='explain') {
      if (flags.list) { emit(flags.json ? { rules: [...ruleCatalog().keys()] } : [...ruleCatalog().keys()].join('\n'), !!flags.json); return 0; }
      if (!words[1]) throw new Error('Use explain <RULE_ID or PS-E000 code>, or explain --list');
      const hit = explain(words[1]);
      if (!hit) { const near = nearRules(words[1]); throw new Error(`Unknown rule or error code: ${String(words[1]).slice(0, 60)}.${near.length ? ` Did you mean ${near.join(', ')}?` : ' Run explain --list.'}`); }
      if (flags.json) emit(hit, true);
      else if (hit.kind === 'error') console.log(`${hit.code}: ${hit.title}\nFix: ${hit.fix}\nDocs: ${hit.docs}`);
      else console.log(`${hit.id} (${hit.severity})${hit.family ? ` [${hit.family}]` : ''}\nWhy: ${hit.why}\nFix: ${hit.fix}${hit.citation ? `\nSource: ${hit.citation}` : ''}\nWaive: ${hit.howToWaive}\nDocs: ${hit.docs}`);
      return 0;
    }
    if(command==='config') {
      if (!flags.path || !['init', 'show'].includes(words[1])) throw new Error('Use config init --path <dir> [--out <file>], or config show --path <dir>');
      const root = path.resolve(flags.path);
      if (words[1] === 'show') {
        const found = discoverConfig(root);
        if (!found) { console.log('No pramanasutra.config.json at that folder. Defaults apply.'); return 0; }
        emit(flags.json ? found : `${found.file}: preset ${found.preset || 'none'}, policy "${found.policy.name}", ${found.waivers.length} waiver(s), ${found.paths.length} path rule(s), hygiene ${found.hygiene ? 'on' : 'off'}.`, !!flags.json);
        return 0;
      }
      const proposal = proposeConfig(root);
      const target = flags.out ? path.resolve(flags.out) : null;
      if (!target) { console.log(JSON.stringify(proposal, null, 2)); return 0; }
      fs.mkdirSync(path.dirname(target), { recursive: true });
      try { fs.writeFileSync(target, `${JSON.stringify(proposal, null, 2)}\n`, { flag: flags.force ? 'w' : 'wx' }); }
      catch (e) { if (e.code === 'EEXIST') throw new Error(`${flags.out} already exists. Review the proposal with config init (no --out), or pass --force`); throw e; }
      console.log(`Wrote ${flags.out}. Review it before you commit it.`);
      return 0;
    }
    if(command==='baseline') {
      if (words[1] !== 'create' || !flags.path || !flags.out || !flags.reason) throw new Error('Use baseline create --path <dir> --out <baseline.json> --reason <text>');
      const report = scanProject(flags.path, { policy: loadPolicy() });
      const doc = createBaseline(report, flags.reason);
      fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true });
      fs.writeFileSync(flags.out, `${JSON.stringify(doc, null, 2)}\n`);
      console.log(`Wrote ${flags.out} with ${doc.findings.length} finding(s). Add it to the config as "baseline". New findings after this still count.`);
      return 0;
    }
    if(command==='history') {
      if (!flags.path) throw new Error('Use history --path <dir>');
      const runs = listRuns(path.resolve(flags.path));
      if (flags.json) emit({ runs: runs.map((r) => ({ name: r.name, recordedAt: r.recordedAt, decision: r.decision, findings: r.findings.length })) }, true);
      else console.log(runs.length ? runs.map((r) => `${r.recordedAt} ${r.decision || 'n/a'} findings=${r.findings.length} ${r.name}`).join('\n') : 'No runs recorded. Use scan or release-check with --history.');
      return 0;
    }
    if(command==='compare') {
      let older; let newer;
      if (flags.from && flags.to) { older = readRunFile(flags.from); newer = readRunFile(flags.to); }
      else if (flags.path) {
        const runs = listRuns(path.resolve(flags.path));
        if (runs.length < 2) throw new Error('compare needs two recorded runs in history. Record them with --history');
        [older, newer] = runs.slice(-2);
      } else throw new Error('Use compare --path <dir>, or compare --from <run.json> --to <run.json>');
      const diff = compareRuns(older, newer);
      emit(flags.json ? diff : compareText(diff), !!flags.json);
      return diff.decision.to === 'NO_GO' ? 2 : 0;
    }
    if(command==='release-notes') {
      if (!flags.path) throw new Error('Use release-notes --path <dir> [--since <ref>] [--out <file>]');
      const root = path.resolve(flags.path);
      const got = commitSubjects(root, flags.since || null);
      if (!got) throw new Error('release-notes needs a git checkout (git log was not available for that folder)');
      let version = 'Unreleased';
      try { version = JSON.parse(readRegular(path.join(root, 'package.json'), 256_000, 'package.json must be a regular file').toString('utf8')).version || version; } catch { /* a folder without package.json is Unreleased */ }
      const notes = draftNotes(got.subjects, { version, date: new Date().toISOString().slice(0, 10) });
      if (flags.out) { fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true }); fs.writeFileSync(flags.out, notes); console.log(`Wrote ${flags.out}. Draft only. Nothing was committed or published.`); }
      else console.log(notes);
      return 0;
    }
    if(command==='migrate') {
      if (!flags.input || !flags.out) throw new Error('Use migrate --input <file> --out <file>');
      let doc;
      try { doc = JSON.parse(readRegular(flags.input, 5_000_000, '--input must be a regular file (not a symlink)', 'Input is too large').toString('utf8')); } catch (e) { if (e instanceof SyntaxError) throw new Error(`Cannot migrate: input is not valid JSON (schema): ${e.message}`); throw e; }
      const moved = migrateDocument(doc);
      fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true });
      fs.writeFileSync(flags.out, `${JSON.stringify(moved.document, null, 2)}\n`);
      console.log(`${moved.note} Wrote ${flags.out} (schema ${moved.to}).`);
      return 0;
    }
    if(command==='passport' && words[1]==='verify') {
      if (!flags.input) throw new Error('Use passport verify --input <passport.json> [--pubkey <pem>]');
      const doc = JSON.parse(readRegular(flags.input, 2_000_000, '--input must be a regular file (not a symlink)', 'Passport is too large').toString('utf8'));
      const result = verifyPassport(doc, pubkey);
      emit(flags.json ? result : `Passport OK. Decision ${doc.decision}. Signature: ${result.signature}. ${result.note}`, !!flags.json);
      return 0;
    }
    if(command==='passport' && words[1]==='diff') {
      if (!flags.from || !flags.to) throw new Error('Use passport diff --from <old.json> --to <new.json>');
      const read = (file) => JSON.parse(readRegular(file, 2_000_000, '--from and --to must be regular files (not symlinks)', 'Passport is too large').toString('utf8'));
      const diff = diffPassports(read(flags.from), read(flags.to));
      emit(flags.json ? diff : `Passport diff: decision ${diff.decision.from} -> ${diff.decision.to}${diff.decision.changed ? ' (changed)' : ''}. Findings added ${diff.added.length}, removed ${diff.removed.length}. Approvals ${diff.approvals.from} -> ${diff.approvals.to}.`, !!flags.json);
      return 0;
    }
    if(command==='agents' && words[1]==='list') {const value=listAgents(); emit(flags.json?value:value.map(s=>' - '+s).join('\n'));return 0;}
    if(command==='flaky') {
      if(!flags.path) throw new Error('Use flaky --path <existing directory>');
      const ranked = rankFlakyTests(path.resolve(flags.path));
      if (flags.json) emit({ product: 'PramanaSutra AI', offline: true, tests: ranked }, true);
      else if (!ranked.length) console.log('No flaky tests in local .pramanasutra/history (need both pass and fail). Offline only.');
      else {
        console.log('Flaky tests from local .pramanasutra/history (offline; not executed):');
        for (const row of ranked) console.log(`  score=${row.score} pass=${row.pass} fail=${row.fail} durationVar=${row.durationVariance} ${row.name}`);
      }
      return 0;
    }
    if(command==='openapi-diff') {
      if(!flags.from || !flags.to) throw new Error('Use openapi-diff --from <base.json> --to <head.json>');
      const readJson = (file) => JSON.parse(readRegular(file, 2_000_000, '--from and --to must be regular files (not symlinks)', 'OpenAPI file is too large').toString('utf8'));
      const diff = diffOpenapi(readJson(flags.from), readJson(flags.to));
      if (flags.out) fs.writeFileSync(flags.out, JSON.stringify({ schemaVersion: '1.1.0', openapi: diff }, null, 2));
      emit(flags.json ? diff : `OpenAPI diff: added=${diff.added}, removed=${diff.removed}, changed=${diff.changed}. Removed paths or methods are breaking. Not a full specification diff.`, !!flags.json);
      return diff.removed > 0 ? 2 : 0;
    }
    if(command==='init') {
      if(!flags.target) throw new Error('Use init --ide <name> --target <existing-directory>');
      if(flags.uninstall) {
        const result=uninstallSkills({ide:flags.ide,target:flags.target,force:!!flags.force});
        emit(flags.json?result:`Removed ${result.removed} installed file(s). Files you modified are kept unless --force.`,!!flags.json);
        return 0;
      }
      if(!flags.ide) throw new Error('Use init --ide <name> --target <existing-directory>');
      const result=installSkills({ide:flags.ide,target:flags.target,force:!!flags.force,dryRun:!!flags['dry-run']});
      emit(flags.json?result:(result.dryRun?`Dry run: ${result.count} skill directories would be copied. Nothing written.`:`Installed ${result.count} skill directories into ${result.targets.join(', ')}. No AI model called.`),!!flags.json);
      return 0;
    }
    if(command==='verify') {
      if(!flags.evidence) throw new Error('Use verify --evidence <file>');
      const attestation = flags.attestation ? verifyAttestation(readRegular(flags.evidence, 1_000_000, '--evidence must be a regular file (not a symlink)'), JSON.parse(readRegular(flags.attestation, 100_000, '--attestation must be a regular file (not a symlink)').toString('utf8')), pubkey) : null;
      const ev=loadEvidence(flags.evidence);
      const proof = attestation && attestation.signed ? `Ed25519 signature verified for key ${attestation.keyid.slice(0, 16)}. You choose which key to trust. Not Sigstore.` : 'Local sha256 matches. Not Sigstore.';
      emit(flags.json?{...ev, attestation}:`Evidence valid: source=${ev.source}, passed=${ev.passed}, failed=${ev.failed}, exitCode=${ev.exitCode}. ${attestation?proof:'Provenance is only as trustworthy as its source.'}`,!!flags.json);
      return 0;
    }
    if(command==='ingest') {
      if(!flags.input || !flags.out) throw new Error('Use ingest --input <report> --out <evidence.json>');
      const evidence = ingestText(readRegular(flags.input, 20_000_000, '--input must be a regular file (not a symlink)', 'Input report is too large').toString('utf8'), flags.format || 'auto');
      fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true });
      fs.writeFileSync(flags.out, JSON.stringify(evidence, null, 2));
      emit(flags.json?evidence:`Wrote ${flags.out}. source=${evidence.source}, passed=${evidence.passed}, failed=${evidence.failed}. The runner was not executed.`,!!flags.json);
      return evidence.failed > 0 ? 2 : 0;
    }
    if(command==='attest') {
      if(!flags.evidence || !flags.out) throw new Error('Use attest --evidence <file> --out <attestation.json>');
      const evidenceBytes = readRegular(flags.evidence, 1_000_000, '--evidence must be a regular file (not a symlink)');
      const doc = flags.key
        ? signEvidence(evidenceBytes, readRegular(flags.key, 20_000, '--key must be a regular file (not a symlink)').toString('utf8'), path.basename(flags.evidence))
        : attestBytes(evidenceBytes, flags.hash || 'sha256');
      fs.writeFileSync(flags.out, JSON.stringify(doc, null, 2));
      emit(flags.json?doc:(flags.key ? 'Signed with the supplied Ed25519 key. Verify with --pubkey. Not Sigstore.' : doc.note),!!flags.json);
      return 0;
    }
    if(command==='ask') {
      if(!flags.report) throw new Error('Use ask --report <report.json>');
      const report = JSON.parse(readRegular(flags.report, 5_000_000, '--report must be a regular file (not a symlink)', 'Report file is too large').toString('utf8'));
      if (!report || typeof report !== 'object' || Array.isArray(report)) throw new Error('--report must be a JSON object');
      const response = handleMcp({ jsonrpc:'2.0', id:1, method:'tools/call', params:{ name:'ask', arguments:{ question: flags.question || '' } } }, report);
      console.log(response.result.content[0].text);
      return 0;
    }
    if(command==='mcp') {
      if(!flags.report) throw new Error('Use mcp --report <report.json>');
      const report = JSON.parse(readRegular(flags.report, 5_000_000, '--report must be a regular file (not a symlink)', 'Report file is too large').toString('utf8'));
      if (!report || typeof report !== 'object' || Array.isArray(report)) throw new Error('--report must be a JSON object');
      const raw = fs.readFileSync(0, 'utf8');
      if (raw.length > 1_000_000) throw new Error('MCP input is too large');
      const lines = [];
      for (const line of raw.split(/\r?\n/)) {
        if (!line.trim()) continue;
        const response = handleMcp(line, report);
        if (response) lines.push(JSON.stringify(response));
      }
      if (lines.length) console.log(lines.join('\n'));
      return 0;
    }
    if(command==='intel' && words[1]==='export') {
      if(!flags.bundle || !flags.out) throw new Error('Use intel export --bundle <file> --out <dir>');
      const bytes = readRegular(flags.bundle, 5_000_000, '--bundle must be a regular file (not a symlink)', 'Bundle is too large');
      const doc = JSON.parse(bytes.toString('utf8'));
      const handoff = exportBundle(bytes, doc.generatedAt, path.resolve(flags.out));
      emit(flags.json ? handoff : `Copied the bundle to ${flags.out}. Age ${handoff.ageDays} days. No download.`, !!flags.json);
      return 0;
    }
    if(command==='intel' && words[1]==='verify') {
      if(!flags.bundle || !flags.attestation || !pubkey) throw new Error('Use intel verify --bundle <file> --attestation <file> --pubkey <pem>');
      const maxAge = flags['max-age'] ? Number(flags['max-age']) : 7;
      if(!Number.isInteger(maxAge)) throw new Error('--max-age must be an integer from 1 to 3650');
      const bytes = readRegular(flags.bundle, 5_000_000, '--bundle must be a regular file (not a symlink)', 'Bundle is too large');
      const envelope = JSON.parse(readRegular(flags.attestation, 100_000, '--attestation must be a regular file (not a symlink)').toString('utf8'));
      const checked = verifyIntelBundle(bytes, envelope, pubkey, new Date(), maxAge);
      emit(flags.json ? checked : checked.reason, !!flags.json);
      return checked.ok ? 0 : (checked.code === 'invalid' ? 1 : 2);
    }
    if(command==='intel' && words[1]==='status') {
      if(!flags.bundle) throw new Error('Use intel status --bundle <file>');
      const maxAge = flags['max-age'] ? Number(flags['max-age']) : 7;
      if(!Number.isInteger(maxAge)) throw new Error('--max-age must be an integer from 1 to 3650');
      const doc = JSON.parse(readRegular(flags.bundle, 5_000_000, '--bundle must be a regular file (not a symlink)', 'Bundle is too large').toString('utf8'));
      const generated = new Date(doc.generatedAt);
      if (Number.isNaN(generated.getTime())) throw new Error('generatedAt is not a date');
      const ageDays = Math.round(((Date.now() - generated.getTime()) / 86400000) * 10) / 10;
      const stale = !(ageDays >= 0 && ageDays <= maxAge);
      const row = { generatedAt: doc.generatedAt, ageDays, stale, offline: true, signature: 'not checked by status' };
      emit(flags.json ? row : `Bundle date ${doc.generatedAt}. Age ${ageDays} days. ${stale ? 'Stale.' : 'Inside the age limit.'} Signature is not checked by status. No network call.`, !!flags.json);
      return stale ? 2 : 0;
    }
    if(command==='brief') {
      if(!flags.inventory || !flags.bundle) throw new Error('Use brief --inventory <previous.json> --bundle <file>');
      const previous = JSON.parse(readRegular(flags.inventory, 5_000_000, '--inventory must be a regular file (not a symlink)', 'Inventory is too large').toString('utf8'));
      const next = JSON.parse(readRegular(flags.bundle, 5_000_000, '--bundle must be a regular file (not a symlink)', 'Bundle is too large').toString('utf8'));
      console.log(briefText(briefDeltas(previous, next)));
      return 0;
    }
    if(command==='publish-check') {
      if(!flags.path) throw new Error('Use publish-check --path <existing directory or .tar/.tgz>');
      const findings = publishCheck(path.resolve(flags.path));
      if (flags.json) emit({ findings: findings.map((item) => ({ ruleId: item.ruleId, path: item.evidence.path })) }, true);
      else console.log(findings.length ? findings.map((item) => `${item.ruleId} ${item.evidence.path}`).join('\n') : 'No packaged .env or secret-bearing source map.');
      return findings.length ? 2 : 0;
    }
    if(command==='agent-scan') {
      if(!flags.path) throw new Error('Use agent-scan --path <existing directory>');
      const findings = scanAgentTree(path.resolve(flags.path));
      const doc = sarif({ toolVersion: VERSION, findings });
      if (flags.out) {
        fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true });
        fs.writeFileSync(flags.out, JSON.stringify(doc, null, 2));
      }
      if (flags.json) emit({ findings: findings.map((item) => item.ruleId) }, true);
      else console.log(findings.length ? findings.map((item) => `${item.ruleId} ${item.evidence.path}:${item.evidence.line || 0}`).join('\n') : 'No agent-instruction findings.');
      return findings.length ? 2 : 0;
    }
    if(command==='sbom') {
      if(!flags.path || !flags.out) throw new Error('Use sbom --path <dir> --out <bom.json>');
      const lockPath = path.join(path.resolve(flags.path), 'package-lock.json');
      const packages = parseNpmLock(readRegular(lockPath, 20_000_000, 'package-lock.json must be a regular file (not a symlink)', 'Lockfile is too large').toString('utf8'));
      const bom = toCycloneDx(packages);
      fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true });
      fs.writeFileSync(flags.out, JSON.stringify(bom, null, 2));
      console.log(`Wrote ${flags.out}. components=${bom.components.length}. Structural CycloneDX 1.6 fields only. Not an official schema validation.`);
      return 0;
    }
    if(command==='workspaces') {
      if(!flags.path) throw new Error('Use workspaces --path <existing directory>');
      const root = path.resolve(flags.path);
      const config = flags['no-config'] ? null : discoverConfig(root);
      const policy = flags.policy ? loadPolicy(flags.policy) : (config ? { ...config.policy } : loadPolicy());
      const report = scanProject(root, { changed: !!flags.changed || !!flags.affected, base: flags.base || null, policy });
      if (config) applyConfig(report, config, root);
      const evidence = flags.evidence ? loadEvidence(flags.evidence) : null;
      const doc = gateWorkspaces(root, report, evidence, policy, { changed: report.inventory.changedFiles, affectedOnly: !!flags.affected });
      if (flags.out) {
        fs.mkdirSync(path.resolve(flags.out), { recursive: true });
        fs.writeFileSync(path.join(path.resolve(flags.out), 'workspaces.json'), JSON.stringify(doc, null, 2));
        fs.writeFileSync(path.join(path.resolve(flags.out), 'workspaces.md'), workspaceMarkdown(doc));
      }
      if (flags.json) emit(doc, true);
      else console.log(`PramanaSutra workspaces: ${doc.packages.length} package(s), tool ${doc.tool || 'none detected'}. Roll-up: ${doc.decision}.${flags.out ? ` Wrote workspaces.json and workspaces.md to ${flags.out}.` : ''}`);
      return ({NO_GO:2,REVIEW_REQUIRED:3}[doc.decision]??0);
    }
    if(command==='scan' || command==='release-check' || command==='passport' || command==='export') {
      if(!flags.path) throw new Error(`Use ${command} --path <existing directory>`);
      if ((command === 'scan' || command === 'release-check') && flags.format && !['json', 'sarif', 'md', 'junit', 'codequality', 'github', 'sonar', 'comment'].includes(flags.format)) throw new Error('--format must be json, sarif, md, junit, codequality, github, sonar, or comment');
      if((command==='passport' || command==='export') && !flags.out) throw new Error(`Use ${command} --path <dir> --out <file>`);
      if(command==='scan' && (flags.evidence||flags.policy||flags.attestation||flags.intel||flags.bundle)) throw new Error('--evidence, --policy, --attestation, --intel and --bundle apply to release-check only');
      let attestationOk = false;
      if (flags.attestation) {
        if (command !== 'release-check' || !flags.evidence) throw new Error('--attestation applies to release-check and needs --evidence');
        verifyAttestation(readRegular(flags.evidence, 1_000_000, '--evidence must be a regular file (not a symlink)'), JSON.parse(readRegular(flags.attestation, 100_000, '--attestation must be a regular file (not a symlink)').toString('utf8')), pubkey);
        attestationOk = true;
      }
      const config = flags['no-config'] ? null : discoverConfig(path.resolve(flags.path));
      const policy = command === 'scan' || (!flags.policy && config) ? (config ? { ...config.policy } : loadPolicy()) : loadPolicy(flags.policy);
      const report=scanProject(flags.path, { changed: !!flags.changed, base: flags.base || null, policy, hygiene: !!flags.hygiene || !!(config && config.hygiene) });
      if (command === 'release-check' && (flags.intel || flags.bundle)) {
        const maxAge = flags['max-age'] ? Number(flags['max-age']) : (policy.intelMaxAgeDays || 7);
        if (!Number.isInteger(maxAge)) throw new Error('--max-age must be an integer from 1 to 3650');
        let bundleBytes = null;
        let envelope = null;
        if (flags.bundle) {
          if (!flags['bundle-attestation'] || !pubkey) throw new Error('--bundle on release-check needs --bundle-attestation and --pubkey');
          bundleBytes = readRegular(flags.bundle, 5_000_000, '--bundle must be a regular file (not a symlink)', 'Bundle is too large');
          envelope = JSON.parse(readRegular(flags['bundle-attestation'], 100_000, '--bundle-attestation must be a regular file (not a symlink)').toString('utf8'));
        }
        const root = path.resolve(flags.path);
        let packages = [];
        let enginesNode = '';
        const lockPath = path.join(root, 'package-lock.json');
        if (fs.existsSync(lockPath) && !fs.lstatSync(lockPath).isSymbolicLink()) packages = parseNpmLock(readRegular(lockPath, 20_000_000, 'package-lock.json must be a regular file (not a symlink)', 'Lockfile is too large').toString('utf8'));
        const pkgPath = path.join(root, 'package.json');
        if (fs.existsSync(pkgPath) && !fs.lstatSync(pkgPath).isSymbolicLink()) {
          try {
            const pkg = JSON.parse(readRegular(pkgPath, 256_000, 'package.json must be a regular file', 'package.json is too large').toString('utf8'));
            enginesNode = pkg.engines && typeof pkg.engines.node === 'string' ? pkg.engines.node : '';
          } catch { enginesNode = ''; }
        }
        const intel = assessIntel({ bundleBytes, envelope, publicKeyPem: pubkey, now: new Date(), maxAgeDays: maxAge, packages, enginesNode });
        report.findings.push(...intel.findings);
        report.intel = intel.summary;
        if (intel.summary.securityScan === 'local-bundle') report.capabilities.securityScan = 'local-bundle';
      }
      if (config) applyConfig(report, config, path.resolve(flags.path));
      if (flags.lang) report.locale = flags.lang;
      const evidence=flags.evidence && command!=='scan' ? loadEvidence(flags.evidence) : null;
      report.releaseGate=evaluateGate(report,evidence,policy,{ attestationOk });
      if (report.config && (report.config.waived || report.config.baselined)) {
        report.releaseGate.reasons.push(`${report.config.waived} finding(s) waived and ${report.config.baselined} baselined by ${report.config.file}. They are listed in the report, with owner and expiry for waivers.`);
      }
      if(evidence) {
        report.capabilities.testExecution='evidence-supplied';
        if (/ingest (axe|lighthouse)/.test(evidence.command)) report.capabilities.browser = 'evidence-supplied';
        report.evidence={source:evidence.source,command:evidence.command,executedAt:evidence.executedAt,exitCode:evidence.exitCode,passed:evidence.passed,failed:evidence.failed,skipped:evidence.skipped,environment:evidence.environment,commit:evidence.commit,github:evidence.github,coverage:evidence.coverage,mutation:evidence.mutation,openapi:evidence.openapi};
      }
      if (command === 'passport' || command === 'export') {
        let doc;
        if (command === 'passport') {
          const root = path.resolve(flags.path);
          let lockfileSha256 = null;
          try { lockfileSha256 = createHash('sha256').update(readRegular(path.join(root, 'package-lock.json'), 20_000_000, 'package-lock.json must be a regular file (not a symlink)')).digest('hex'); }
          catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw e; }
          const rollbackPlan = ['ROLLBACK.md', 'docs/ROLLBACK.md', 'docs/rollback.md'].find((rel) => { try { return fs.statSync(path.join(root, rel)).isFile(); } catch { return false; } }) || null;
          if (flags['approval-note'] && !flags.approver) throw new Error('--approval-note needs --approver');
          const approvals = flags.approver ? [{ name: flags.approver, ...(flags['approval-note'] ? { note: flags['approval-note'] } : {}), at: new Date().toISOString() }] : [];
          const key = flags.key ? readRegular(flags.key, 20_000, '--key must be a regular file (not a symlink)').toString('utf8') : null;
          let sbomSha256 = null;
          for (const rel of ['sbom.json', 'bom.json']) {
            try { sbomSha256 = createHash('sha256').update(readRegular(path.join(root, rel), 20_000_000, 'SBOM must be a regular file')).digest('hex'); break; }
            catch (e) { if (e.code !== 'ENOENT' && e.code !== 'ENOTDIR') throw e; }
          }
          doc = passport(report, evidence, { approvals, lockfileSha256, rollbackPlan, key, sbomSha256 });
        } else doc = controlMap(report);
        fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true });
        fs.writeFileSync(flags.out, JSON.stringify(doc, null, 2));
        if (command === 'passport' && flags.badge) { fs.writeFileSync(flags.badge, badgeSvg(doc)); fs.writeFileSync(`${flags.badge}.json`, `${JSON.stringify(badgeEndpoint(doc))}\n`); }
        if (command === 'passport' && flags.html) fs.writeFileSync(flags.html, passportHtml(doc));
        if (!flags.quiet) console.log(command === 'passport' ? `Wrote ${flags.out}. ${doc.signed ? 'Signed with the supplied Ed25519 key. Not Sigstore.' : 'Unsigned.'} Gate: ${report.releaseGate.decision}.` : `Wrote ${flags.out}. Mapping only. Not a certification.`);
        return command === 'export' ? 0 : ({NO_GO:2,REVIEW_REQUIRED:3}[report.releaseGate.decision]??0);
      }
      const RANK = { critical: 4, high: 3, medium: 2, low: 1 };
      if (flags['fail-on']) {
        const bar = RANK[flags['fail-on']];
        if (!bar) throw new Error('--fail-on must be critical, high, medium or low');
        if (report.findings.some((item) => (RANK[item.severity] || 0) >= bar) && report.releaseGate.decision !== 'NO_GO') {
          report.releaseGate = { ...report.releaseGate, decision: 'NO_GO', reasons: [...report.releaseGate.reasons, `--fail-on ${flags['fail-on']} matched a finding.`] };
        }
      }
      if (flags.history) {
        const root = path.resolve(flags.path);
        recordRun(root, report, { keep: config ? config.historyKeep : 50 });
        report.trend = trendOf(listRuns(root));
      }
      if (flags.anonymize) anonymizeReport(report);
      const write = !flags['no-report'] && !(flags.json && !flags.out) && flags.format !== 'json';
      const outDir = flags.out || 'pramanasutra-reports';
      const outputs = write ? writeReports(report, outDir) : [];
      if (write && flags.format === 'junit') { fs.writeFileSync(path.join(outDir, 'report.junit.xml'), junit(report)); outputs.push(path.join(outDir, 'report.junit.xml')); }
      if (write && flags.format === 'codequality') { fs.writeFileSync(path.join(outDir, 'report.codequality.json'), JSON.stringify(codeQuality(report), null, 2)); outputs.push(path.join(outDir, 'report.codequality.json')); }
      if (write && flags.format === 'sonar') { fs.writeFileSync(path.join(outDir, 'report.sonar.json'), JSON.stringify(sonar(report), null, 2)); outputs.push(path.join(outDir, 'report.sonar.json')); }
      if (flags.summary) {
        if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, stepSummary(report));
        else console.error('GITHUB_STEP_SUMMARY is not set, so no step summary was written.');
      }
      if (write && flags.changed && report.impact) {
        const impactFile = writeImpactJson(outDir, report.impact);
        if (impactFile) outputs.push(impactFile);
      }
      if (flags.json || flags.format === 'json') emit(report, true);
      else if (flags.format === 'sarif') console.log(JSON.stringify(sarif(report), null, 2));
      else if (flags.format === 'md') console.log(markdown(report));
      else if (flags.format === 'junit') console.log(junit(report));
      else if (flags.format === 'codequality') console.log(JSON.stringify(codeQuality(report), null, 2));
      else if (flags.format === 'github') console.log(annotations(report));
      else if (flags.format === 'sonar') console.log(JSON.stringify(sonar(report), null, 2));
      else if (flags.format === 'comment') console.log(commentBody(report));
      else if (!flags.quiet) {
        console.log(`PramanaSutra ${command}: ${report.inventory.fileCount} file(s), ${report.inventory.testFiles.length} test file(s), ${report.findings.length} finding(s). Gate: ${report.releaseGate.decision}. Tests executed by this tool: NO. Evidence: ${report.releaseGate.evidenceState}.\n${outputs.length?'Reports (Markdown, HTML, JSON, SARIF): '+outputs.join(', '):'Reports not written (--no-report or --json without --out).'}`);
        if (flags.changed && report.impact?.suggestedCommand) {
          console.log(`Suggested tests (not run): ${report.impact.suggestedCommand}`);
        }
      }
      return ({NO_GO:2,REVIEW_REQUIRED:3}[report.releaseGate.decision]??0);
    }
    throw new Error(`Unknown command: ${words.join(' ')}.${suggest(command)}`);
  } catch(err) {
    console.error(`PramanaSutra error: ${err.message} ${errorFooter(err.message)}`);
    return 1;
  }
}
process.exitCode=main();
