/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Extra output formats for CI systems: JUnit XML, GitLab Code Quality JSON,
 * GitHub workflow annotations and a short step summary. Pure string builders. Nothing is sent anywhere.
 */

import { createHash } from 'node:crypto';

// XML 1.0 forbids most control characters, so they are dropped rather than escaped.
const xml = (value) => String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const where = (f) => `${f.evidence.path}${f.evidence.line ? `:${f.evidence.line}` : ''}`;
const FAILING = new Set(['critical', 'high', 'medium']);

export function junit(report) {
  const gate = report.releaseGate;
  const cases = report.findings.map((f) => {
    const head = `<testcase classname="${xml(f.ruleId)}" name="${xml(where(f))}">`;
    return FAILING.has(f.severity)
      ? `${head}<failure type="${xml(f.severity)}" message="${xml(f.title)}">${xml(`${f.description} Fix: ${f.recommendation}`)}</failure></testcase>`
      : `${head}<system-out>${xml(`${f.severity}: ${f.title}`)}</system-out></testcase>`;
  });
  const gateBad = gate && gate.decision !== 'READY_FOR_HUMAN_APPROVAL';
  cases.unshift(`<testcase classname="release-gate" name="${xml(gate ? gate.decision : 'not-evaluated')}">${gateBad ? `<failure type="${xml(gate.decision)}" message="${xml(gate.reasons[0] || gate.decision)}">${xml(gate.reasons.join(' '))}</failure>` : ''}</testcase>`);
  const failures = report.findings.filter((f) => FAILING.has(f.severity)).length + (gateBad ? 1 : 0);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="PramanaSutra AI"><testsuite name="pramanasutra" tests="${cases.length}" failures="${failures}" errors="0" timestamp="${xml(report.generatedAt)}">${cases.join('')}</testsuite></testsuites>\n`;
}

const GL = { critical: 'critical', high: 'critical', medium: 'major', low: 'minor', info: 'info' };
export function codeQuality(report) {
  return report.findings.map((f) => ({
    description: f.title,
    check_name: f.ruleId,
    fingerprint: createHash('sha256').update(f.id).digest('hex'),
    severity: GL[f.severity] || 'info',
    location: { path: !f.evidence.path || f.evidence.path === '.' ? 'pramanasutra-repository-root' : f.evidence.path, lines: { begin: f.evidence.line || 1 } }
  }));
}

const escData = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const escProp = (s) => escData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
const GH = { critical: 'error', high: 'error', medium: 'warning', low: 'notice', info: 'notice' };
/** GitHub caps annotations per step, so each level is limited and the rest are counted. */
export function annotations(report, perLevel = 10) {
  const used = { error: 0, warning: 0, notice: 0 };
  const lines = [];
  let dropped = 0;
  for (const f of report.findings) {
    const level = GH[f.severity] || 'notice';
    if (used[level] >= perLevel) { dropped += 1; continue; }
    used[level] += 1;
    const file = f.evidence.path && f.evidence.path !== '.' ? `file=${escProp(f.evidence.path)},` : '';
    const line = f.evidence.line ? `line=${f.evidence.line},` : '';
    lines.push(`::${level} ${file}${line}title=${escProp(f.ruleId)}::${escData(f.title)}`);
  }
  if (dropped) lines.push(`::notice title=${escProp('PramanaSutra')}::${escData(`${dropped} more finding(s) are in report.md. GitHub limits annotations per step.`)}`);
  return lines.join('\n');
}

const cell = (s) => String(s).replace(/[\\|`<>&]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/\r?\n/g, ' ');
/** Short Markdown for $GITHUB_STEP_SUMMARY. */
export function stepSummary(report) {
  const gate = report.releaseGate;
  const lines = ['## PramanaSutra release check', '', `**Decision:** ${gate ? gate.decision : 'not evaluated'}`, ''];
  if (gate) for (const reason of gate.reasons.slice(0, 5)) lines.push(`- ${cell(reason)}`);
  lines.push('', `Findings: ${report.findings.length}. Tests executed by this tool: no. Evidence: ${gate ? gate.evidenceState : 'n/a'}.`, '');
  if (report.findings.length) {
    lines.push('| Severity | Rule | Where |', '|---|---|---|');
    for (const f of report.findings.slice(0, 10)) lines.push(`| ${cell(f.severity)} | ${cell(f.ruleId)} | ${cell(where(f))} |`);
    if (report.findings.length > 10) lines.push('', `${report.findings.length - 10} more in the full report.`);
  }
  lines.push('');
  return lines.join('\n');
}

const SONAR = { critical: 'BLOCKER', high: 'CRITICAL', medium: 'MAJOR', low: 'MINOR', info: 'INFO' };
/** SonarQube generic issue import. One issue per finding, capped at 500. */
export function sonar(report) {
  return {
    issues: report.findings.slice(0, 500).map((f) => ({
      engineId: 'pramanasutra',
      ruleId: f.ruleId,
      severity: SONAR[f.severity] || 'INFO',
      type: 'CODE_SMELL',
      primaryLocation: {
        message: String(f.title).slice(0, 500),
        filePath: !f.evidence.path || f.evidence.path === '.' ? 'pramanasutra-repository-root' : f.evidence.path,
        textRange: { startLine: f.evidence.line || 1 }
      }
    }))
  };
}

/** Markdown body for one pull-request comment. Includes the trend when the report has one. */
export function commentBody(report) {
  const base = stepSummary(report);
  if (!report.trend) return base;
  return `${base}## Trend\n\nLast ${report.trend.runs} recorded run(s). Decision \`${report.trend.decision}\`. Findings \`${report.trend.findings}\`.\n`;
}
