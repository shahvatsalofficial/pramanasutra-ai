import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { text } from './i18n.mjs';

export const escapeHtml = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const escMd = (value) => String(value).replace(/\\/g, '\\\\').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const codeSpan = (value) => {
  const text = escMd(value);
  const ticks = (text.match(/`+/g) || []).reduce((max, run) => Math.max(max, run.length), 0) + 1;
  const fence = '`'.repeat(Math.max(ticks, 1));
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
};
const SEVERITIES = ['critical', 'high', 'medium', 'low', 'info'];
const loc = (f) => `${f.evidence.path}${f.evidence.line ? ':' + f.evidence.line : ''}`;
const sevCounts = (report) => Object.fromEntries(SEVERITIES.map(s => [s, report.findings.filter(f => f.severity === s).length]));
const CI_NONE = 'None recognised (GitHub Actions, GitLab CI, Jenkins, Azure Pipelines, Bitbucket Pipelines, CircleCI, Buildkite, Drone, Woodpecker).';

export function bindingText(ev, messages = text()) {
  if (!ev) return messages['binding.none'];
  if (ev.github) return messages['binding.github'];
  return messages['binding.unbound'];
}
function limits(messages) {
  return [messages['limit.heuristic'], messages['limit.notRun'], messages['limit.support']];
}
function capHelp(messages) {
  return {
    staticAudit: messages['cap.staticAudit'],
    testExecution: messages['cap.testExecution'],
    browser: messages['cap.browser'],
    securityScan: messages['cap.securityScan'],
    performanceTest: messages['cap.performanceTest'],
    aiInference: messages['cap.aiInference']
  };
}

function listOrNote(items, empty) {
  if (!items.length) return [empty, ''];
  const shown = items.slice(0, 40).map(x => `- ${codeSpan(x)}`);
  if (items.length > 40) shown.push(`- … ${items.length - 40} more not listed.`);
  return [...shown, ''];
}

export function markdown(report) {
  const gate = report.releaseGate;
  const c = sevCounts(report);
  const ev = report.evidence || null;
  const messages = text(report.locale);
  const caps = capHelp(messages);
  const L = [];
  L.push('# PramanaSutra AI: QA & Release Audit Report', '');
  L.push('This audit is four files with the same facts: **report.md** (this file), **report.html** (open in a browser), **report.json** (for tools) and **report.sarif.json** (SARIF 2.1.0 for code scanning). A static finding is text the scanner saw. It is not a test PramanaSutra ran.', '');
  L.push('| | |', '|---|---|');
  L.push(`| Project | \`${escMd(report.scannedPath)}\` |`);
  L.push(`| Generated | ${escMd(report.generatedAt)} |`);
  L.push(`| Tool | PramanaSutra AI ${escMd(report.toolVersion || '')} (schema ${escMd(report.schemaVersion)}) |`);
  L.push(`| **Release decision** | **${gate ? gate.decision : 'Not evaluated'}** |`);
  if (gate) L.push(`| Policy | ${escMd(gate.policy)} |`, `| Supplied test evidence | ${escMd(gate.evidenceState)} |`);
  L.push('');
  if (gate) L.push(`> **${gate.decision}.** ${messages[`gate.${gate.decision}`]}`, '');
  L.push('## Summary', '', `- Files inspected: ${report.inventory.fileCount}`, `- Test files detected: ${report.inventory.testFiles.length}`, `- CI workflows detected: ${report.inventory.ciWorkflows.length}`, `- Manifests detected: ${report.inventory.manifests.length}`, `- Findings: ${report.findings.length} (${SEVERITIES.map(s => `${s} ${c[s]}`).join(', ')})`, `- ${messages.notRun}`, '');
  L.push('## Supplied test evidence', '');
  if (!ev) {
    L.push('No evidence file was supplied. Counts below are not test results. The release gate cannot treat the suite as passed.', '');
    L.push(bindingText(ev, messages), '');
  } else {
    L.push('These numbers come from the evidence file the operator supplied. PramanaSutra did not run that command.', '');
    L.push('| Field | Value |', '|---|---|');
    L.push(`| Source | \`${escMd(ev.source)}\` |`);
    L.push(`| Command | \`${escMd(ev.command)}\` |`);
    L.push(`| Executed at | ${escMd(ev.executedAt)} |`);
    L.push(`| Exit code | ${escMd(ev.exitCode)} |`);
    L.push(`| Passed | ${escMd(ev.passed)} |`);
    L.push(`| Failed | ${escMd(ev.failed)} |`);
    L.push(`| Skipped | ${escMd(ev.skipped ?? 0)} |`);
    if (ev.environment) L.push(`| Environment | ${escMd(ev.environment)} |`);
    if (ev.commit) L.push(`| Commit | \`${escMd(ev.commit)}\` |`);
    if (ev.github) {
      L.push(`| GitHub repository | \`${escMd(ev.github.repository)}\` |`);
      L.push(`| GitHub commit | \`${escMd(ev.github.sha)}\` |`);
      L.push(`| GitHub run | \`${escMd(ev.github.runId)}\` |`);
      L.push(`| GitHub workflow | \`${escMd(ev.github.workflow)}\` |`);
    }
    L.push('');
    const survivors = ev.mutation && Array.isArray(ev.mutation.survivors) ? ev.mutation.survivors.slice(0, 50) : [];
    if (survivors.length) {
      L.push('Surviving mutants from the supplied evidence. PramanaSutra did not run a mutation tool.', '');
      L.push('| File | Line | Mutator |', '|---|---|---|');
      for (const item of survivors) L.push(`| ${codeSpan(item.file)} | ${escMd(item.line)} | ${codeSpan(item.mutator || '')} |`);
      L.push('');
    }
    L.push(bindingText(ev, messages), '');
  }
  L.push('## Findings at a glance', '');
  if (!report.findings.length) L.push('No static issues detected. This does **not** mean the project is release-ready; other checks were not run.', '');
  else {
    L.push('| Severity | Rule | Where | Fix |', '|---|---|---|---|');
    for (const f of report.findings) L.push(`| ${f.severity} | ${codeSpan(f.ruleId)} | ${codeSpan(loc(f))} | ${escMd(f.recommendation)} |`);
    L.push('');
  }
  L.push('## Findings', '');
  if (!report.findings.length) L.push('None.', '');
  for (const f of report.findings) {
    L.push(`### ${escMd(f.title)}`, '', `- **Rule:** ${codeSpan(f.ruleId)} | **Severity:** ${f.severity} | **Confidence:** ${f.confidence} | **Status:** ${f.status}`, `- **Where:** ${codeSpan(loc(f))}`, `- **Why it matters:** ${escMd(f.description)}`, `- **Fix:** ${escMd(f.recommendation)}`, '');
  }
  if (report.waived && report.waived.length) {
    L.push('## Waived findings', '', `These findings were waived by ${escMd(report.config.file)}. Each waiver has an owner, a reason and an expiry date. They stay listed so a reviewer can see them.`, '', '| Rule | Where | Owner | Expires | Reason |', '|---|---|---|---|---|');
    for (const w of report.waived) L.push(`| ${codeSpan(w.ruleId)} | ${codeSpan(`${w.path}${w.line ? ':' + w.line : ''}`)} | ${escMd(w.owner)} | ${escMd(w.expires)} | ${escMd(w.reason)} |`);
    L.push('');
  }
  if (report.baselined && report.baselined.length) L.push('## Baselined findings', '', `${report.baselined.length} finding(s) match the baseline named in ${escMd(report.config.file)}${report.config.baselineReason ? ` (${escMd(report.config.baselineReason)})` : ''}. They do not count against the gate. New findings do.`, '');
  if (report.trend) L.push('## Trend', '', `Last ${report.trend.runs} recorded run(s). Decision \`${report.trend.decision}\` (low is NO_GO, high is ready). Findings \`${report.trend.findings}\`.${report.trend.coverageLines ? ` Line coverage \`${report.trend.coverageLines}\`.` : ''}`, '');
  L.push('## Test files seen', '');
  L.push(...listOrNote(report.inventory.testFiles, 'None. Either there are no tests, or they use a naming convention this scanner does not recognise.'));
  L.push('## CI workflows seen', '');
  L.push(...listOrNote(report.inventory.ciWorkflows, CI_NONE));
  if (Array.isArray(report.inventory.changedFiles)) {
    L.push('## Changed files', '', 'These names came from `git diff`. They are not a list of tests to run.', '');
    L.push(...listOrNote(report.inventory.changedFiles, 'git reported no changed files.'));
  }
  L.push('## Capabilities', '', '| Capability | State | What that means |', '|---|---|---|');
  for (const [k, v] of Object.entries(report.capabilities)) L.push(`| ${escMd(k)} | ${escMd(v)} | ${escMd(caps[k] || '')} |`);
  L.push('', '## Release gate reasons', '');
  for (const r of (gate ? gate.reasons : ['Not requested'])) L.push(`- ${escMd(r)}`);
  L.push('', '## Limitations', '');
  for (const lim of [...report.limitations, ...limits(messages)]) L.push(`- ${escMd(lim)}`);
  L.push('', '---', '*Created by [Vatsal Shah](https://shahvatsal.com). Official site: [shahvatsal.com](https://shahvatsal.com). Generated locally; nothing was sent over the network. Same audit: report.html, report.json and report.sarif.json.*', '');
  return L.join('\n');
}

function logoDataUri() {
  try {
    const here = import.meta.url ? fileURLToPath(import.meta.url) : process.execPath;
    const file = path.join(path.dirname(here), '..', '..', '..', 'docs', 'brand', 'logo-mark.svg');
    return `data:image/svg+xml,${encodeURIComponent(fs.readFileSync(file, 'utf8'))}`;
  } catch { return ''; }
}

export function anonymizeReport(report) {
  const seen = new Map();
  const hide = (value) => {
    const raw = String(value ?? '');
    if (!raw || raw === '.') return raw;
    if (!seen.has(raw)) seen.set(raw, `path:${createHash('sha256').update(raw).digest('hex').slice(0, 12)}`);
    return seen.get(raw);
  };
  report.scannedPath = hide(report.scannedPath);
  for (const finding of report.findings || []) if (finding.evidence) finding.evidence.path = hide(finding.evidence.path);
  for (const key of ['testFiles', 'ciWorkflows', 'manifests', 'changedFiles']) {
    if (Array.isArray(report.inventory?.[key])) report.inventory[key] = report.inventory[key].map(hide);
  }
  for (const waiver of report.waived || []) if (waiver.path) waiver.path = hide(waiver.path);
  report.anonymized = true;
  return report;
}

const CSS = `:root{--bg:#F7FBFA;--card:#fff;--ink:#10201D;--mut:#3d524c;--line:#d6e6e2;--ac:#0B5D52;--ok:#166534;--warn:#92400e;--bad:#991b1b}
@media(prefers-color-scheme:dark){body:has(#theme-auto:checked){--bg:#0A1614;--card:#10201D;--ink:#E8F3F0;--mut:#BFEFE4;--line:#1f3a35;--ac:#5EDCC3;--ok:#86efac;--warn:#F5B83D;--bad:#fca5a5}}
body:has(#theme-dark:checked){--bg:#0A1614;--card:#10201D;--ink:#E8F3F0;--mut:#BFEFE4;--line:#1f3a35;--ac:#5EDCC3;--ok:#86efac;--warn:#F5B83D;--bad:#fca5a5}
body:has(#theme-mix:checked){--bg:#F7FBFA;--card:#fff;--ink:#10201D;--ac:#0B5D52}body:has(#theme-mix:checked) .bar{background:#0A1614;color:#E8F3F0}
.bar{display:flex;gap:.75rem;align-items:center;justify-content:space-between;flex-wrap:wrap;margin:0 0 1rem}.bar img{height:34px;width:34px}
.themes,.filters{display:flex;gap:.4rem;flex-wrap:wrap;align-items:center}.themes input,.filters input{position:absolute;opacity:0;width:1px;height:1px}
.themes label,.filters label{border:1px solid var(--line);border-radius:999px;padding:.35rem .7rem;min-height:44px;display:inline-flex;align-items:center}
.themes input:focus-visible+label,.filters input:focus-visible+label{outline:3px solid var(--ac)}
.themes input:checked+label,.filters input:checked+label{background:var(--ac);color:#fff}
body:has(#sev-critical:checked) article.finding:not(.critical),body:has(#sev-high:checked) article.finding:not(.high),body:has(#sev-medium:checked) article.finding:not(.medium),body:has(#sev-low:checked) article.finding:not(.low){display:none}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:980px;margin:0 auto;padding:1.5rem 1rem 4rem}h1{font-size:clamp(1.6rem,3vw,2.1rem);line-height:1.2;margin:.2rem 0 .4rem}h2{margin-top:2.2rem;font-size:1.25rem}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:1.1rem 1.25rem;margin:1rem 0}
.banner{border-left:6px solid var(--ac)}.NO_GO{border-color:var(--bad)}.REVIEW_REQUIRED{border-color:var(--warn)}.READY_FOR_HUMAN_APPROVAL{border-color:var(--ok)}
.pill{display:inline-block;padding:.12rem .7rem;border-radius:999px;font-weight:700;font-size:.85rem;border:1px solid currentColor}
.pill.NO_GO,.pill.critical,.pill.high{color:var(--bad)}.pill.REVIEW_REQUIRED,.pill.medium{color:var(--warn)}.pill.READY_FOR_HUMAN_APPROVAL{color:var(--ok)}.pill.low,.pill.info{color:var(--mut)}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:.75rem}.stat b{display:block;font-size:1.6rem;line-height:1.2}.stat span{color:var(--mut);font-size:.88rem}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.5rem .55rem;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--mut);font-size:.8rem;letter-spacing:.03em}
code{font-family:ui-monospace,Consolas,monospace;background:var(--bg);padding:.05rem .35rem;border-radius:5px;overflow-wrap:anywhere}
.muted{color:var(--mut)}footer{margin-top:2.5rem;color:var(--mut);font-size:.9rem}a{color:var(--ac)}:focus-visible{outline:3px solid var(--ac);outline-offset:2px}
.skip{position:absolute;left:-999px;top:.4rem;background:var(--ac);color:#fff;padding:.4rem .7rem;z-index:2}.skip:focus{left:.4rem}
@media(prefers-color-scheme:dark){.skip{color:#10201f}}
@media print{body{background:#fff;color:#000}.card{break-inside:avoid}.skip,.themes,.filters{display:none}.bar img{filter:grayscale(1)}}
@media(max-width:640px){body{font-size:16px}main{padding-top:4.5rem}.bar{position:sticky;top:0;background:var(--bg);z-index:1;padding:.4rem 0}}
@media(min-width:1280px){main{max-width:1100px}}`;

export function html(report) {
  const gate = report.releaseGate;
  const c = sevCounts(report);
  const e = escapeHtml;
  const ev = report.evidence || null;
  const messages = text(report.locale);
  const capsText = capHelp(messages);
  const lang = e(report.locale || 'en');
  const row = (cells) => `<tr>${cells.map(x => `<td>${x}</td>`).join('')}</tr>`;
  const glance = report.findings.map(f => row([`<span class="pill ${e(f.severity)}">${e(f.severity)}</span>`, `<code>${e(f.ruleId)}</code>`, `<code>${e(loc(f))}</code>`, e(f.recommendation)])).join('');
  const cards = report.findings.map(f => `<article class="card finding ${e(f.severity)}"><h3 style="margin:.1rem 0"><span class="pill ${e(f.severity)}">${e(f.severity)}</span> ${e(f.title)}</h3><p class="muted">Rule <code>${e(f.ruleId)}</code> &middot; confidence ${e(f.confidence)} &middot; ${e(f.status)} &middot; <code>${e(loc(f))}</code></p><p><strong>Why it matters:</strong> ${e(f.description)}</p><p><strong>Fix:</strong> ${e(f.recommendation)}</p></article>`).join('\n');
  const caps = Object.entries(report.capabilities).map(([k, v]) => `<tr><th scope="row">${e(k)}</th><td><code>${e(v)}</code></td><td>${e(capsText[k] || '')}</td></tr>`).join('');
  const reasons = (gate ? gate.reasons : ['Not requested']).map(x => `<li>${e(x)}</li>`).join('');
  const lims = [...report.limitations, ...limits(messages)].map(x => `<li>${e(x)}</li>`).join('');
  const stat = (n, label) => `<div class="stat card"><b>${e(n)}</b><span>${e(label)}</span></div>`;
  const fileList = (items, empty) => items.length ? `<ul>${items.slice(0, 40).map(x => `<li><code>${e(x)}</code></li>`).join('')}${items.length > 40 ? `<li>… ${e(items.length - 40)} more not listed.</li>` : ''}</ul>` : `<p>${e(empty)}</p>`;
  const evidence = !ev
    ? `<p>No evidence file was supplied. Counts on this page are not test results. The release gate cannot treat the suite as passed.</p><p>${e(bindingText(ev, messages))}</p>`
    : `<p>These numbers come from the evidence file the operator supplied. PramanaSutra did not run that command.</p><table><tbody>
<tr><th scope="row">Source</th><td><code>${e(ev.source)}</code></td></tr>
<tr><th scope="row">Command</th><td><code>${e(ev.command)}</code></td></tr>
<tr><th scope="row">Executed at</th><td>${e(ev.executedAt)}</td></tr>
<tr><th scope="row">Exit code</th><td>${e(ev.exitCode)}</td></tr>
<tr><th scope="row">Passed</th><td>${e(ev.passed)}</td></tr>
<tr><th scope="row">Failed</th><td>${e(ev.failed)}</td></tr>
<tr><th scope="row">Skipped</th><td>${e(ev.skipped ?? 0)}</td></tr>
${ev.environment ? `<tr><th scope="row">Environment</th><td>${e(ev.environment)}</td></tr>` : ''}
${ev.commit ? `<tr><th scope="row">Commit</th><td><code>${e(ev.commit)}</code></td></tr>` : ''}
${ev.github ? `<tr><th scope="row">GitHub repository</th><td><code>${e(ev.github.repository)}</code></td></tr><tr><th scope="row">GitHub commit</th><td><code>${e(ev.github.sha)}</code></td></tr><tr><th scope="row">GitHub run</th><td><code>${e(ev.github.runId)}</code></td></tr><tr><th scope="row">GitHub workflow</th><td><code>${e(ev.github.workflow)}</code></td></tr>` : ''}
</tbody></table>${ev.mutation && Array.isArray(ev.mutation.survivors) && ev.mutation.survivors.length ? `<p>Surviving mutants from the supplied evidence. PramanaSutra did not run a mutation tool.</p><table><thead><tr><th scope="col">File</th><th scope="col">Line</th><th scope="col">Mutator</th></tr></thead><tbody>${ev.mutation.survivors.slice(0, 50).map((item) => `<tr><td><code>${e(item.file)}</code></td><td>${e(item.line)}</td><td><code>${e(item.mutator || '')}</code></td></tr>`).join('')}</tbody></table>` : ''}<p>${e(bindingText(ev, messages))}</p>`;
  const logo = logoDataUri();
  const folders = new Map();
  for (const finding of report.findings) {
    const raw = String(finding.evidence?.path || '.');
    const folder = raw.includes('/') ? raw.slice(0, raw.lastIndexOf('/')) : '.';
    folders.set(folder, (folders.get(folder) || 0) + 1);
  }
  const heat = [...folders.entries()].map(([folder, count]) => `<li><code>${e(folder)}</code> ${e(count)}</li>`).join('');
  const filter = (id, label) => `<input type="radio" name="sev" id="${id}"${id === 'sev-all' ? ' checked' : ''}><label for="${id}">${label}</label>`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><meta name="description" content="PramanaSutra AI QA and release audit report. Decision support, not a certification."><title>PramanaSutra AI QA &amp; Release Audit Report</title><style>${CSS}</style></head><body><a class="skip" href="#content">Skip to content</a><main id="content">
<div class="bar">${logo ? `<img src="${logo}" width="34" height="34" alt="PramanaSutra AI">` : ''}<p class="muted" style="margin:0">PramanaSutra AI &middot; QA &amp; Release Audit${report.anonymized ? ' &middot; paths hashed' : ''}</p><div class="themes" role="radiogroup" aria-label="Theme"><input type="radio" name="theme" id="theme-auto" checked><label for="theme-auto">Auto</label><input type="radio" name="theme" id="theme-light"><label for="theme-light">Light</label><input type="radio" name="theme" id="theme-dark"><label for="theme-dark">Dark</label><input type="radio" name="theme" id="theme-mix"><label for="theme-mix">Mix</label></div></div>
<h1>${e(report.scannedPath)}</h1><p class="muted">Generated ${e(report.generatedAt)} &middot; schema ${e(report.schemaVersion)} &middot; tool ${e(report.toolVersion || '')}</p>
${gate ? `<section class="card banner ${e(gate.decision)}" role="status"><p class="muted" style="margin:0">Release decision</p><p style="margin:.35rem 0"><span class="pill ${e(gate.decision)}">${e(gate.decision)}</span></p><p style="margin:.4rem 0 0">${e(messages[`gate.${gate.decision}`])}</p><p class="muted" style="margin:.35rem 0 0">Policy: ${e(gate.policy)} &middot; Supplied test evidence: ${e(gate.evidenceState)}</p></section>` : '<p class="card">Release decision: not evaluated. This was a scan without a gate.</p>'}
<section class="grid" aria-label="Summary">${stat(report.inventory.fileCount, 'files inspected')}${stat(report.inventory.testFiles.length, 'test files')}${stat(report.inventory.ciWorkflows.length, 'CI workflows')}${stat(report.findings.length, 'findings')}${stat(c.critical + c.high, 'critical + high')}</section>
<p class="card"><strong>${e(messages.notRun)}</strong></p>
<h2>Supplied test evidence</h2><div class="card">${evidence}</div>
<h2>Findings at a glance</h2>${report.findings.length ? `<div class="card" style="overflow-x:auto"><table><thead><tr><th scope="col">Severity</th><th scope="col">Rule</th><th scope="col">Where</th><th scope="col">Fix</th></tr></thead><tbody>${glance}</tbody></table></div>` : '<p class="card">No static issues detected. This does <strong>not</strong> mean the project is release-ready; other checks were not run.</p>'}
<h2>Findings by folder</h2>${heat ? `<ul class="card">${heat}</ul>` : '<p class="card">No findings, so there is no folder heat map.</p>'}
<h2>Findings</h2><div class="filters" role="radiogroup" aria-label="Filter by severity">${filter('sev-all', 'All')}${filter('sev-critical', 'Critical')}${filter('sev-high', 'High')}${filter('sev-medium', 'Medium')}${filter('sev-low', 'Low')}</div>${cards || '<p class="card">None.</p>'}
${report.waived && report.waived.length ? `<h2>Waived findings</h2><div class="card" style="overflow-x:auto"><p>Waived by ${e(report.config.file)}. Each waiver has an owner, a reason and an expiry date.</p><table><thead><tr><th scope="col">Rule</th><th scope="col">Where</th><th scope="col">Owner</th><th scope="col">Expires</th><th scope="col">Reason</th></tr></thead><tbody>${report.waived.map((w) => row([`<code>${e(w.ruleId)}</code>`, `<code>${e(`${w.path}${w.line ? ':' + w.line : ''}`)}</code>`, e(w.owner), e(w.expires), e(w.reason)])).join('')}</tbody></table></div>` : ''}
${report.baselined && report.baselined.length ? `<h2>Baselined findings</h2><div class="card"><p>${e(report.baselined.length)} finding(s) match the baseline named in ${e(report.config.file)}. They do not count against the gate. New findings do.</p></div>` : ''}
${report.trend ? `<h2>Trend</h2><div class="card"><p>Last ${e(report.trend.runs)} recorded run(s). Decision <code aria-label="decision history">${e(report.trend.decision)}</code> (low is NO_GO, high is ready). Findings <code aria-label="finding count history">${e(report.trend.findings)}</code>.${report.trend.coverageLines ? ` Line coverage <code aria-label="coverage history">${e(report.trend.coverageLines)}</code>.` : ''}</p></div>` : ''}
<h2>Test files seen</h2><div class="card">${fileList(report.inventory.testFiles, 'None. Either there are no tests, or they use a naming convention this scanner does not recognise.')}</div>
<h2>CI workflows seen</h2><div class="card">${fileList(report.inventory.ciWorkflows, CI_NONE)}</div>
${Array.isArray(report.inventory.changedFiles) ? `<h2>Changed files</h2><div class="card"><p>These names came from git diff. They are not a list of tests to run.</p>${fileList(report.inventory.changedFiles, 'git reported no changed files.')}</div>` : ''}
<h2>Release gate reasons</h2><div class="card"><ul>${reasons}</ul></div>
<h2>Capabilities</h2><div class="card" style="overflow-x:auto"><table><thead><tr><th scope="col">Capability</th><th scope="col">State</th><th scope="col">What that means</th></tr></thead><tbody>${caps}</tbody></table></div>
<h2>Limitations</h2><div class="card"><ul>${lims}</ul></div>
<footer>Created by <a href="https://shahvatsal.com" rel="noopener">Vatsal Shah</a>. Official site: <a href="https://shahvatsal.com" rel="noopener">shahvatsal.com</a>. Generated locally; nothing was sent over the network. Not a compliance certification, a security test, or a release authorization. Open <code>report.md</code> for the same audit in Markdown.</footer></main></body></html>`;
}

export function sarif(report) {
  const rules = [...new Map(report.findings.map((finding) => [finding.ruleId, finding])).values()];
  const survivors = report.evidence && report.evidence.mutation && Array.isArray(report.evidence.mutation.survivors) ? report.evidence.mutation.survivors.slice(0, 50) : [];
  if (survivors.length) rules.push({ ruleId: 'MUTATION_SURVIVOR', title: 'Surviving mutant', description: 'A supplied mutation report lists a mutant the tests did not kill.', recommendation: 'Add a test that fails when this mutant survives.', severity: 'high', evidence: { path: '.', line: null } });
  const level = (severity) => (severity === 'critical' || severity === 'high' ? 'error' : severity === 'medium' ? 'warning' : 'note');
  return {
    version: '2.1.0',
    runs: [{
      tool: {
        driver: {
          name: 'PramanaSutra AI',
          version: String(report.toolVersion || ''),
          informationUri: 'https://github.com/shahvatsalofficial/pramanasutra-ai',
          rules: rules.map((finding) => ({
            id: finding.ruleId,
            shortDescription: { text: finding.title },
            fullDescription: { text: finding.description },
            help: { text: finding.recommendation },
            helpUri: 'https://github.com/shahvatsalofficial/pramanasutra-ai/blob/main/docs/07-rule-catalog.html',
            defaultConfiguration: { level: level(finding.severity) }
          }))
        }
      },
      results: report.findings.map((finding) => ({
        ruleId: finding.ruleId,
        level: level(finding.severity),
        message: { text: finding.title },
        partialFingerprints: {
          primaryLocationLineHash: createHash('sha256').update(`${finding.ruleId}|${finding.evidence.path}|${finding.evidence.line || 0}|${finding.title}`).digest('hex')
        },
        locations: [{
          physicalLocation: {
            artifactLocation: { uri: !finding.evidence.path || finding.evidence.path === '.' ? 'pramanasutra-repository-root' : finding.evidence.path },
            ...(finding.evidence.line ? { region: { startLine: finding.evidence.line } } : {})
          }
        }]
      })).concat(survivors.map((item) => ({
        ruleId: 'MUTATION_SURVIVOR',
        level: 'error',
        message: { text: `Surviving mutant ${item.mutator || ''}`.trim() },
        partialFingerprints: {
          primaryLocationLineHash: createHash('sha256').update(`MUTATION_SURVIVOR|${item.file}|${item.line}|${item.mutator || ''}`).digest('hex')
        },
        locations: [{ physicalLocation: { artifactLocation: { uri: item.file || 'pramanasutra-repository-root' }, region: { startLine: item.line } } }]
      })))
    }]
  };
}

export function writeReports(report, out) {
  if (!out) return [];
  const target = path.resolve(out);
  fs.mkdirSync(target, { recursive: true });
  const outputs = [
    ['report.md', markdown(report)],
    ['report.html', html(report)],
    ['report.json', JSON.stringify(report, null, 2) + '\n'],
    ['report.sarif.json', JSON.stringify(sarif(report), null, 2) + '\n']
  ];
  for (const [file, content] of outputs) fs.writeFileSync(path.join(target, file), content, 'utf8');
  return outputs.map(([file]) => path.join(target, file));
}
