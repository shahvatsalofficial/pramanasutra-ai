/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Monorepo support. One scan of the whole tree, then a per-package gate over the
 * findings and test files that sit inside each package folder. Supplied evidence is
 * project-wide, so every package is judged against the same evidence file.
 */

import fs from 'node:fs';
import path from 'node:path';
import { readRegular } from './evidence.mjs';
import { globToRegExp } from './config.mjs';
import { evaluateGate } from './scanner.mjs';
import { discoverConfig } from './config.mjs';

const MAX_PACKAGES = 500;

function text(root, rel, max = 1_000_000) {
  try { return readRegular(path.join(root, ...rel.split('/')), max, `${rel} must be a regular file`, `${rel} is too large`).toString('utf8'); }
  catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR' || e.code === 'TOO_BIG') return null; throw e; }
}
function json(root, rel) { const t = text(root, rel); if (t === null) return null; try { return JSON.parse(t); } catch { return null; } }

function listDirs(root, rel) {
  try {
    return fs.readdirSync(path.join(root, ...rel.split('/').filter(Boolean)), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink() && !['node_modules', '.git'].includes(entry.name))
      .map((entry) => (rel ? `${rel}/${entry.name}` : entry.name)).sort();
  } catch { return []; }
}

/** Expands "packages/*", "apps/**" and plain folder names to real folders. A leading "!" excludes. */
export function expandPatterns(root, patterns) {
  const include = new Set();
  const exclude = [];
  for (const raw of patterns) {
    if (typeof raw !== 'string') continue;
    const pattern = raw.trim().replace(/^\.\//, '').replace(/\/$/, '');
    if (!pattern || pattern.includes('..') || pattern.startsWith('/') || /[\0\\]/.test(pattern)) continue;
    if (pattern.startsWith('!')) { exclude.push(globToRegExp(pattern.slice(1))); continue; }
    if (!/[*?]/.test(pattern)) { if (fs.existsSync(path.join(root, ...pattern.split('/')))) include.add(pattern); continue; }
    const re = globToRegExp(pattern);
    const depth = pattern.includes('**') ? 4 : pattern.split('/').length;
    let level = [''];
    for (let d = 0; d < depth; d++) {
      const next = [];
      for (const base of level) for (const dir of listDirs(root, base)) { next.push(dir); if (re.test(dir)) include.add(dir); }
      level = next;
    }
  }
  return [...include].filter((dir) => !exclude.some((re) => re.test(dir))).sort().slice(0, MAX_PACKAGES);
}

function yamlList(source, key) {
  const lines = source.split(/\r?\n/);
  const start = lines.findIndex((line) => new RegExp(`^${key}:\\s*$`).test(line));
  if (start < 0) return [];
  const items = [];
  for (const line of lines.slice(start + 1)) {
    const m = /^\s+-\s+['"]?([^'"#\s][^'"#]*?)['"]?\s*(?:#.*)?$/.exec(line);
    if (m) items.push(m[1]); else if (/^\S/.test(line)) break;
  }
  return items;
}

/** Finds the workspace tool and package folders. Returns { tool: null, packages: [] } for a single package. */
export function detectWorkspaces(root) {
  const pkg = json(root, 'package.json');
  let tool = null;
  let patterns = [];
  const pnpm = text(root, 'pnpm-workspace.yaml');
  const lerna = json(root, 'lerna.json');
  const goWork = text(root, 'go.work');
  const cargo = text(root, 'Cargo.toml');
  const pom = text(root, 'pom.xml');
  const gradle = text(root, 'settings.gradle') ?? text(root, 'settings.gradle.kts');
  if (pnpm !== null) { tool = 'pnpm'; patterns = yamlList(pnpm, 'packages'); }
  else if (pkg && pkg.workspaces) { tool = 'npm-workspaces'; patterns = Array.isArray(pkg.workspaces) ? pkg.workspaces : Array.isArray(pkg.workspaces.packages) ? pkg.workspaces.packages : []; }
  else if (lerna && Array.isArray(lerna.packages)) { tool = 'lerna'; patterns = lerna.packages; }
  else if (goWork !== null) {
    tool = 'go-work';
    const block = /use\s*\(([\s\S]*?)\)/.exec(goWork);
    patterns = (block ? block[1].split(/\r?\n/) : [...goWork.matchAll(/^use\s+(\S+)/gm)].map((m) => m[1])).map((l) => l.replace(/\/\/.*$/, '').trim()).filter(Boolean);
  } else if (cargo !== null && /^\[workspace\]/m.test(cargo)) {
    tool = 'cargo';
    const m = /members\s*=\s*\[([\s\S]*?)\]/.exec(cargo);
    patterns = m ? [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]) : [];
  } else if (pom !== null && /<modules>/.test(pom)) { tool = 'maven'; patterns = [...pom.matchAll(/<module>([^<]+)<\/module>/g)].map((m) => m[1].trim()); }
  else if (gradle !== null && /\binclude\b/.test(gradle)) {
    tool = 'gradle';
    patterns = [...gradle.matchAll(/include\s*\(?\s*((?:['"][^'"]+['"]\s*,?\s*)+)/g)].flatMap((m) => [...m[1].matchAll(/['"]:?([^'"]+)['"]/g)].map((x) => x[1].replace(/:/g, '/')));
  } else if (json(root, 'nx.json')) {
    tool = 'nx';
    patterns = ['apps/*', 'libs/*', 'packages/*'];
  } else if (json(root, 'turbo.json')) {
    tool = 'turbo';
    patterns = ['apps/*', 'packages/*'];
  } else if (text(root, 'MODULE.bazel') !== null || text(root, 'WORKSPACE') !== null || text(root, 'WORKSPACE.bazel') !== null) {
    tool = 'bazel';
    patterns = listDirs(root, '').filter((dir) => text(root, `${dir}/BUILD`) !== null || text(root, `${dir}/BUILD.bazel`) !== null);
  } else {
    let sln = null;
    try {
      const name = fs.readdirSync(root).find((entry) => entry.endsWith('.sln') && !entry.includes('..'));
      if (name) sln = text(root, name);
    } catch { sln = null; }
    if (sln) {
      tool = 'dotnet';
      patterns = [...sln.matchAll(/Project\([^)]*\)\s*=\s*"[^"]*"\s*,\s*"([^"]+)"/g)].map((m) => m[1].replace(/\\/g, '/').replace(/\/[^/]+$/, ''));
    }
  }
  const dirs = expandPatterns(root, patterns);
  const packages = dirs.map((dir) => {
    const manifest = json(root, `${dir}/package.json`);
    return { name: manifest && typeof manifest.name === 'string' ? manifest.name : path.posix.basename(dir), dir };
  });
  return { tool, packages };
}

/** CODEOWNERS: the last matching line wins. Returns owners for one path, or []. */
export function ownersFor(rules, rel) {
  let owners = [];
  for (const rule of rules) {
    const glob = rule.pattern.replace(/^\//, '').replace(/\/$/, '/**');
    const re = globToRegExp(rule.pattern.includes('/') || rule.pattern.startsWith('/') ? glob : `**/${glob}`);
    if (re.test(rel) || re.test(`${rel}/`)) owners = rule.owners;
  }
  return owners;
}
export function readCodeowners(root) {
  for (const rel of ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS']) {
    const body = text(root, rel, 200_000);
    if (body === null) continue;
    return body.split(/\r?\n/).map((line) => line.replace(/#.*$/, '').trim()).filter(Boolean).slice(0, 2000).map((line) => {
      const [pattern, ...owners] = line.split(/\s+/);
      return { pattern, owners: owners.slice(0, 10) };
    });
  }
  return [];
}

const ORDER = { NO_GO: 0, REVIEW_REQUIRED: 1, READY_FOR_HUMAN_APPROVAL: 2 };

/**
 * Gates every package. `report` is a full scan of `root` with no gate applied yet.
 * `changed` is the list of changed files from the same scan (null when not requested).
 */
export function gateWorkspaces(root, report, evidence, policy, { context = {}, changed = null, affectedOnly = false } = {}) {
  const found = detectWorkspaces(root);
  const rules = readCodeowners(root);
  const inside = (rel, dir) => rel === dir || rel.startsWith(`${dir}/`);
  let packages = found.packages;
  if (affectedOnly) {
    if (!Array.isArray(changed)) throw new Error('--affected needs --changed and a working git checkout');
    packages = packages.filter((p) => changed.some((rel) => inside(rel, p.dir)));
  }
  const rows = packages.map((p) => {
    const sub = {
      ...report,
      findings: report.findings.filter((f) => inside(f.evidence.path || '', p.dir)),
      inventory: { ...report.inventory, testFiles: report.inventory.testFiles.filter((rel) => inside(rel, p.dir)), changedFiles: null }
    };
    const nested = discoverConfig(path.join(root, p.dir));
    const packagePolicy = nested ? nested.policy : policy;
    const gate = evaluateGate(sub, evidence, packagePolicy, context);
    const owners = ownersFor(rules, p.dir);
    return { name: p.name, dir: p.dir, decision: gate.decision, findings: sub.findings.length, testFiles: sub.inventory.testFiles.length, owners, reasons: gate.reasons.slice(0, 5), policy: packagePolicy.name || null };
  });
  const rootFindings = report.findings.filter((f) => !found.packages.some((p) => inside(f.evidence.path || '', p.dir)));
  const worst = rows.reduce((acc, row) => (ORDER[row.decision] < ORDER[acc] ? row.decision : acc), 'READY_FOR_HUMAN_APPROVAL');
  const rootBlocking = rootFindings.filter((f) => ['critical', 'high'].includes(f.severity) && (f.ruleId !== 'FOCUSED_TEST' || policy.blockOnFocusedTests));
  const decision = rootBlocking.length ? 'NO_GO' : worst;
  return {
    schemaVersion: '1.0.0', kind: 'workspace-gate', tool: found.tool, decision, affectedOnly,
    note: 'Static per-package roll-up. Test evidence is project-wide, not per package. Dependents of a changed package are not computed.',
    packages: rows,
    root: { findings: rootFindings.length, blocking: rootBlocking.length }
  };
}

export function workspaceMarkdown(doc) {
  const lines = ['# Workspace gate', '', `Roll-up decision: **${doc.decision}**. Tool: ${doc.tool || 'none detected'}. ${doc.note}`, '', '| Package | Folder | Decision | Findings | Test files | Owners |', '|---|---|---|---|---|---|'];
  for (const row of doc.packages) lines.push(`| \`${row.name.replace(/[|`]/g, '')}\` | \`${row.dir.replace(/[|`]/g, '')}\` | ${row.decision} | ${row.findings} | ${row.testFiles} | ${row.owners.join(' ').replace(/[|`]/g, '') || '-'} |`);
  lines.push('', `Findings outside every package: ${doc.root.findings} (${doc.root.blocking} blocking).`, '');
  return lines.join('\n');
}
