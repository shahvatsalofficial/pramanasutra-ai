#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { scanProject, evaluateGate } from '../lib/scanner.mjs';
import { loadPolicy } from '../lib/policy.mjs';
import { loadEvidence } from '../lib/evidence.mjs';
import { markdown, sarif, writeReports } from '../lib/report.mjs';
import { supportedIdes, listAgents, installSkills } from '../lib/installer.mjs';

const VERSION = (() => { try { return JSON.parse(fs.readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')).version; } catch { return 'unknown'; } })();
const HELP = `PramanaSutra AI v${VERSION} — evidence-first QA & release review (by Vatsal Shah)
Usage:
  pramanasutra version
  pramanasutra doctor [--json]
  pramanasutra agents list [--json]
  pramanasutra scan --path <dir> [--changed] [--out <dir>] [--no-report] [--json] [--quiet] [--format json|sarif] [--fail-on critical|high|medium|low]
  pramanasutra release-check --path <dir> [--evidence <file>] [--policy <file>] [--changed] [--out <dir>] [--no-report] [--json] [--quiet] [--format json|sarif] [--fail-on critical|high|medium|low]
  pramanasutra verify --evidence <file> [--json]
  pramanasutra init --ide <${supportedIdes.join('|')}|all> --target <existing-dir> [--force]
  pramanasutra help

Exit codes: 0 READY_FOR_HUMAN_APPROVAL or a non-gate command; 1 invalid input/error; 2 NO_GO; 3 REVIEW_REQUIRED.
Every scan and release-check writes report.md, report.html, report.json and report.sarif.json unless you pass --no-report.
scan and release-check use the same exit codes. Exit 0 is only READY_FOR_HUMAN_APPROVAL. A scan with no evidence file is REVIEW_REQUIRED.
Default directory: ./pramanasutra-reports. Change it with --out. --json without --out prints JSON and does not write a folder. --changed lists git diff names, including untracked files. It does not choose tests.
Static audit NEVER executes project tests. No additional AI key required.`;
const OPTION_VALUE = new Set(['--path','--out','--ide','--target','--evidence','--policy','--format','--fail-on']);
const OPTION_FLAG = new Set(['--force','--json','--no-report','--changed','--quiet']);
const COMMANDS = ['version','doctor','agents','scan','release-check','verify','init','help'];
function parse(raw) {
  const flags={}; const words=[];
  for(let i=0;i<raw.length;i++) {
    const word=raw[i];
    const eq = word.indexOf('=');
    if (eq > 2 && word.startsWith('--') && OPTION_VALUE.has(word.slice(0, eq))) {
      flags[word.slice(2, eq)] = word.slice(eq + 1);
      continue;
    }
    if(OPTION_FLAG.has(word)) {flags[word.slice(2)]=true;continue;}
    if(OPTION_VALUE.has(word)) {
      if(!raw[i+1] || raw[i+1].startsWith('--')) throw new Error(`Missing value for ${word}`);
      flags[word.slice(2)]=raw[++i];continue;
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
    if(command==='help' || command==='--help' || command==='-h') {console.log(HELP);return 0;}
    if(command==='version' || command==='--version' || command==='-v') {emit(flags.json?{product:'PramanaSutra AI',version:VERSION}:`PramanaSutra AI ${VERSION}`,!!flags.json);return 0;}
    if(command==='doctor') {
      const major=Number(process.versions.node.split('.')[0]);
      const obj={product:'PramanaSutra AI',version:VERSION,node:process.version,platform:process.platform,ok:major>=20,offline:true,aiInference:false,root:process.cwd()};
      emit(flags.json?obj:`PramanaSutra doctor: v${VERSION}, Node ${process.version}, ${process.platform}. ${obj.ok?'Ready for offline static QA.':'Node 20+ required.'} No additional AI key needed.`,!!flags.json);
      return obj.ok?0:1;
    }
    if(command==='agents' && words[1]==='list') {const value=listAgents(); emit(flags.json?value:value.map(s=>' - '+s).join('\n'));return 0;}
    if(command==='init') {
      if(!flags.ide || !flags.target) throw new Error('Use init --ide <name> --target <existing-directory>');
      const result=installSkills({ide:flags.ide,target:flags.target,force:!!flags.force});
      emit(flags.json?result:`Installed ${result.count} skill directories into ${result.targets.join(', ')}. No AI model called.`,!!flags.json);
      return 0;
    }
    if(command==='verify') {
      if(!flags.evidence) throw new Error('Use verify --evidence <file>');
      const ev=loadEvidence(flags.evidence);
      emit(flags.json?ev:`Evidence valid: source=${ev.source}, passed=${ev.passed}, failed=${ev.failed}, exitCode=${ev.exitCode}. Provenance is only as trustworthy as its source.`,!!flags.json);
      return 0;
    }
    if(command==='scan' || command==='release-check') {
      if(!flags.path) throw new Error(`Use ${command} --path <existing directory>`);
      if(command==='scan' && (flags.evidence||flags.policy)) throw new Error('--evidence and --policy apply to release-check only');
      const report=scanProject(flags.path, { changed: !!flags.changed });
      const evidence=flags.evidence && command==='release-check' ? loadEvidence(flags.evidence) : null;
      report.releaseGate=evaluateGate(report,evidence,loadPolicy(flags.policy));
      if(evidence) {
        report.capabilities.testExecution='evidence-supplied';
        report.evidence={source:evidence.source,command:evidence.command,executedAt:evidence.executedAt,exitCode:evidence.exitCode,passed:evidence.passed,failed:evidence.failed,skipped:evidence.skipped,environment:evidence.environment,commit:evidence.commit,github:evidence.github};
      }
      const RANK = { critical: 4, high: 3, medium: 2, low: 1 };
      if (flags['fail-on']) {
        const bar = RANK[flags['fail-on']];
        if (!bar) throw new Error('--fail-on must be critical, high, medium or low');
        if (report.findings.some((item) => (RANK[item.severity] || 0) >= bar) && report.releaseGate.decision !== 'NO_GO') {
          report.releaseGate = { ...report.releaseGate, decision: 'NO_GO', reasons: [...report.releaseGate.reasons, `--fail-on ${flags['fail-on']} matched a finding.`] };
        }
      }
      const write = !flags['no-report'] && !(flags.json && !flags.out) && flags.format !== 'json';
      const outputs = write ? writeReports(report, flags.out || 'pramanasutra-reports') : [];
      if (flags.json || flags.format === 'json') emit(report, true);
      else if (flags.format === 'sarif') console.log(JSON.stringify(sarif(report), null, 2));
      else if (flags.format === 'md') console.log(markdown(report));
      else if (!flags.quiet) console.log(`PramanaSutra ${command}: ${report.inventory.fileCount} file(s), ${report.inventory.testFiles.length} test file(s), ${report.findings.length} finding(s). Gate: ${report.releaseGate.decision}. Tests executed by this tool: NO. Evidence: ${report.releaseGate.evidenceState}.\n${outputs.length?'Reports (Markdown, HTML, JSON, SARIF): '+outputs.join(', '):'Reports not written (--no-report or --json without --out).'}`);
      return ({NO_GO:2,REVIEW_REQUIRED:3}[report.releaseGate.decision]??0);
    }
    throw new Error(`Unknown command: ${words.join(' ')}.${suggest(command)}`);
  } catch(err) {
    console.error(`PramanaSutra error: ${err.message}`);
    return 1;
  }
}
process.exitCode=main();
