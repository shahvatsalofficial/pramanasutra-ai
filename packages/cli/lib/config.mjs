/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Project config: auto-discovered file, policy presets, per-path overrides,
 * dated waivers and a finding baseline. Everything is local JSON. Nothing is fetched.
 * Config can only tighten or document the gate. It cannot weaken the fixed policy keys.
 */

import fs from 'node:fs';
import path from 'node:path';
import { ruleCatalog } from './catalog.mjs';
import { readRegular } from './evidence.mjs';
import { makeFinding } from './finding.mjs';
import { DEFAULT_POLICY, policyFromObject } from './policy.mjs';

export const CONFIG_FILES = ['pramanasutra.config.json', '.pramanasutra/config.json'];
const MAX_CONFIG_BYTES = 200_000;
const MAX_WAIVERS = 200;
const MAX_PATH_RULES = 100;
const MAX_BASELINE = 5000;
const MAX_WAIVER_DAYS = 366;
const TOP_KEYS = new Set(['schemaVersion', 'preset', 'policy', 'paths', 'waivers', 'baseline', 'hygiene', 'historyKeep']);
const WAIVER_KEYS = new Set(['rule', 'path', 'reason', 'owner', 'expires', 'ticket']);
const PATH_KEYS = new Set(['path', 'blockOnSkippedTests', 'blockOnFocusedTests']);

/** Presets are plain policy objects. They only use keys that loadPolicy accepts. */
export const PRESETS = Object.freeze({
  startup: { name: 'startup', requireCi: false, requireLicense: false },
  balanced: { name: 'balanced' },
  'oss-maintainer': { name: 'oss-maintainer', blockOnSkippedTests: true, blockOnHygiene: true },
  strict: { name: 'strict', blockOnSkippedTests: true, blockOnTestCountDrop: true, blockOnFlakyPass: true, blockOnHygiene: true },
  regulated: { name: 'regulated', blockOnSkippedTests: true, blockOnTestCountDrop: true, blockOnFlakyPass: true, blockOnHygiene: true, minCoverageLines: 80, minCoverageBranches: 70, maxSkipAgeDays: 14, intelMaxAgeDays: 3 }
});

const RULE_ID = /^[A-Z][A-Z0-9_]{2,60}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Glob: ** crosses folders, * stays in one folder, ? is one character. Matches the whole path. */
export function globToRegExp(glob) {
  let body = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') { body += '.*'; i += 1; if (glob[i + 1] === '/') i += 1; }
    else if (c === '*') body += '[^/]*';
    else if (c === '?') body += '[^/]';
    else body += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${body}$`);
}

function safeGlob(value, label) {
  if (typeof value !== 'string' || !value.length || value.length > 200 || /[\0\r\n\\]/.test(value) || value.startsWith('/') || value.split('/').includes('..')) {
    throw new Error(`Invalid config: ${label} must be a relative glob of at most 200 characters with no "..", backslash or control character`);
  }
  return value;
}

function parseDay(value, label) {
  if (typeof value !== 'string' || !DAY.test(value)) throw new Error(`Invalid config: ${label} must be a date like 2027-03-31`);
  const time = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) throw new Error(`Invalid config: ${label} is not a real calendar date`);
  return time;
}

/** Validates a parsed config object. `now` is injectable so expiry can be tested without a real clock. */
export function validateConfig(data, now = new Date()) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid config: must be a JSON object');
  for (const key of Object.keys(data)) if (!TOP_KEYS.has(key)) throw new Error(`Invalid config: unknown key ${key}`);
  if (data.schemaVersion !== '1.0.0') throw new Error('Invalid config: schemaVersion must be "1.0.0"');
  let preset = null;
  if (data.preset !== undefined) {
    if (typeof data.preset !== 'string' || !Object.prototype.hasOwnProperty.call(PRESETS, data.preset)) throw new Error(`Invalid config: preset must be one of ${Object.keys(PRESETS).join(', ')}`);
    preset = data.preset;
  }
  let policy = { ...DEFAULT_POLICY };
  if (preset) policy = policyFromObject(PRESETS[preset], policy, 'config preset');
  if (data.policy !== undefined) policy = policyFromObject(data.policy, policy, 'config policy');
  if (data.hygiene !== undefined && typeof data.hygiene !== 'boolean') throw new Error('Invalid config: hygiene must be a boolean');
  if (data.historyKeep !== undefined && !(Number.isInteger(data.historyKeep) && data.historyKeep >= 1 && data.historyKeep <= 500)) throw new Error('Invalid config: historyKeep must be an integer from 1 to 500');
  let baseline = null;
  if (data.baseline !== undefined) baseline = safeGlob(data.baseline, 'baseline');
  const paths = [];
  if (data.paths !== undefined) {
    if (!Array.isArray(data.paths) || data.paths.length > MAX_PATH_RULES) throw new Error(`Invalid config: paths must be a list of at most ${MAX_PATH_RULES} entries`);
    for (const [index, item] of data.paths.entries()) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`Invalid config: paths[${index}] must be an object`);
      for (const key of Object.keys(item)) if (!PATH_KEYS.has(key)) throw new Error(`Invalid config: paths[${index}] unknown key ${key}`);
      for (const key of ['blockOnSkippedTests', 'blockOnFocusedTests']) {
        if (item[key] !== undefined && typeof item[key] !== 'boolean') throw new Error(`Invalid config: paths[${index}].${key} must be a boolean`);
      }
      paths.push({ ...item, path: safeGlob(item.path, `paths[${index}].path`) });
    }
  }
  const waivers = [];
  if (data.waivers !== undefined) {
    if (!Array.isArray(data.waivers) || data.waivers.length > MAX_WAIVERS) throw new Error(`Invalid config: waivers must be a list of at most ${MAX_WAIVERS} entries`);
    const horizon = now.getTime() + MAX_WAIVER_DAYS * 86_400_000;
    for (const [index, item] of data.waivers.entries()) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`Invalid config: waivers[${index}] must be an object`);
      for (const key of Object.keys(item)) if (!WAIVER_KEYS.has(key)) throw new Error(`Invalid config: waivers[${index}] unknown key ${key}`);
      if (typeof item.rule !== 'string' || !RULE_ID.test(item.rule)) throw new Error(`Invalid config: waivers[${index}].rule must be a rule id such as SKIPPED_TEST`);
      const known = ruleCatalog().get(item.rule);
      if (!known) throw new Error(`Invalid config: waivers[${index}].rule ${item.rule} is not a known rule id. Run explain to list rules`);
      if (!known.waive) throw new Error(`Invalid config: waivers[${index}].rule ${item.rule} cannot be waived. Fix the cause`);
      const waiverPath = safeGlob(item.path, `waivers[${index}].path`);
      if (typeof item.reason !== 'string' || item.reason.trim().length < 10 || item.reason.length > 500 || /[\0\r\n]/.test(item.reason)) throw new Error(`Invalid config: waivers[${index}].reason must be one line of 10 to 500 characters`);
      if (typeof item.owner !== 'string' || !item.owner.trim() || item.owner.length > 100 || /[\0\r\n]/.test(item.owner)) throw new Error(`Invalid config: waivers[${index}].owner must be one line of at most 100 characters`);
      if (item.ticket !== undefined && (typeof item.ticket !== 'string' || item.ticket.trim().length < 3 || item.ticket.length > 200 || /[\0\r\n]/.test(item.ticket))) throw new Error(`Invalid config: waivers[${index}].ticket must be one line of 3 to 200 characters`);
      const expiresAt = parseDay(item.expires, `waivers[${index}].expires`);
      if (expiresAt > horizon) throw new Error(`Invalid config: waivers[${index}].expires is more than ${MAX_WAIVER_DAYS} days away. Renew a waiver instead of writing a permanent one`);
      const row = { rule: item.rule, path: waiverPath, reason: item.reason.trim(), owner: item.owner.trim(), expires: item.expires };
      if (typeof item.ticket === 'string') row.ticket = item.ticket.trim();
      waivers.push(row);
    }
  }
  return { schemaVersion: '1.0.0', preset, policy, paths, waivers, baseline, hygiene: data.hygiene === true || (data.hygiene === undefined && policy.blockOnHygiene === true), historyKeep: data.historyKeep || 50 };
}

/** Looks for a config file at the project root. Returns null when none exists. Symlinks are refused. */
export function discoverConfig(root, now = new Date()) {
  for (const rel of CONFIG_FILES) {
    const file = path.join(root, ...rel.split('/'));
    let text;
    try { text = readRegular(file, MAX_CONFIG_BYTES, `${rel} must be a regular file (not a symlink)`, `${rel} is too large`).toString('utf8'); }
    catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') continue; throw e; }
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error(`Invalid config: ${rel} is not valid JSON: ${e.message}`); }
    return { file: rel, ...validateConfig(data, now) };
  }
  return null;
}

/** Proposes a config from what the folder contains. It never writes. The caller decides. */
export function proposeConfig(root) {
  const has = (rel) => { try { return fs.statSync(path.join(root, rel)).isFile(); } catch { return false; } };
  const proposal = { schemaVersion: '1.0.0', preset: has('LICENSE') && has('.github/workflows/ci.yml') ? 'oss-maintainer' : 'balanced', hygiene: has('package.json') };
  return proposal;
}

function isoDay(now) { return now.toISOString().slice(0, 10); }

/**
 * Applies waivers, path overrides and the baseline to a scan report.
 * Waived and baselined findings move to report.waived and report.baselined. They are never deleted.
 * An expired waiver does not apply. It adds a WAIVER_EXPIRED finding so the owner sees it.
 */
export function applyConfig(report, config, root, now = new Date()) {
  const today = isoDay(now);
  const summary = { file: config.file, preset: config.preset, waived: 0, baselined: 0, expired: 0, unused: [] };
  const matchers = config.waivers.map((waiver) => ({ waiver, re: globToRegExp(waiver.path), used: false, expired: waiver.expires < today }));
  for (const rule of config.paths) {
    const re = globToRegExp(rule.path);
    for (const item of report.findings) {
      if (!re.test(item.evidence.path || '')) continue;
      if (rule.blockOnSkippedTests === true && item.ruleId === 'SKIPPED_TEST' && item.severity !== 'high') { item.severity = 'high'; item.note = `Raised by config path ${rule.path}.`; }
      if (rule.blockOnFocusedTests === false && item.ruleId === 'FOCUSED_TEST' && item.severity === 'high') { item.severity = 'medium'; item.note = `Lowered by config path ${rule.path}.`; }
    }
  }
  const kept = [];
  report.waived = [];
  for (const item of report.findings) {
    const hit = matchers.find((m) => !m.expired && m.waiver.rule === item.ruleId && m.re.test(item.evidence.path || ''));
    if (hit) {
      hit.used = true;
      report.waived.push({ id: item.id, ruleId: item.ruleId, severity: item.severity, path: item.evidence.path, line: item.evidence.line || null, owner: hit.waiver.owner, reason: hit.waiver.reason, expires: hit.waiver.expires });
      summary.waived += 1;
    } else kept.push(item);
  }
  report.findings = kept;
  for (const m of matchers) {
    if (m.expired) {
      summary.expired += 1;
      report.findings.push(makeFinding('WAIVER_EXPIRED', 'medium', 'high', 'Waiver has expired', `A waiver for ${m.waiver.rule} on ${m.waiver.path} expired on ${m.waiver.expires}. It no longer applies. Owner: ${m.waiver.owner}.`, { path: summary.file, line: null }, 'Fix the finding and remove the waiver, or renew it with a new date and a reason.'));
    } else if (!m.used) summary.unused.push({ rule: m.waiver.rule, path: m.waiver.path });
  }
  report.baselined = [];
  if (config.baseline) {
    const known = readBaseline(path.join(root, ...config.baseline.split('/')));
    const ids = new Set(known.findings.map((item) => item.id));
    const fresh = [];
    for (const item of report.findings) {
      if (ids.has(item.id) && item.ruleId !== 'WAIVER_EXPIRED') {
        report.baselined.push({ id: item.id, ruleId: item.ruleId, severity: item.severity, path: item.evidence.path, line: item.evidence.line || null });
        summary.baselined += 1;
      } else fresh.push(item);
    }
    report.findings = fresh;
    summary.baselineReason = known.reason;
  }
  report.config = summary;
  return report;
}

export function readBaseline(file) {
  const text = readRegular(file, 2_000_000, 'baseline must be a regular file (not a symlink)', 'baseline is too large').toString('utf8');
  let doc;
  try { doc = JSON.parse(text); } catch (e) { throw new Error(`Invalid config: baseline is not valid JSON: ${e.message}`); }
  if (!doc || doc.schemaVersion !== '1.0.0' || doc.kind !== 'finding-baseline' || !Array.isArray(doc.findings) || doc.findings.length > MAX_BASELINE) {
    throw new Error('Invalid config: baseline must be a finding-baseline document, schemaVersion 1.0.0, with at most 5000 findings');
  }
  for (const item of doc.findings) if (!item || typeof item.id !== 'string' || !/^PS-[A-Z0-9_]+-[0-9a-f]{12}$/.test(item.id)) throw new Error('Invalid config: baseline finding ids must look like PS-RULE-0123456789ab');
  return { reason: typeof doc.reason === 'string' ? doc.reason.slice(0, 300) : '', findings: doc.findings };
}

/** Builds a baseline from the current findings. A reason is required so the file says why it exists. */
export function createBaseline(report, reason, now = new Date()) {
  if (typeof reason !== 'string' || reason.trim().length < 10 || reason.length > 300 || /[\0\r\n]/.test(reason)) throw new Error('--reason must be one line of 10 to 300 characters');
  const findings = report.findings.slice(0, MAX_BASELINE).map((item) => ({ id: item.id, ruleId: item.ruleId, path: item.evidence.path, line: item.evidence.line || null }));
  return { schemaVersion: '1.0.0', kind: 'finding-baseline', createdAt: now.toISOString(), reason: reason.trim(), truncated: report.findings.length > MAX_BASELINE, findings };
}
