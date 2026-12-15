/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Release hygiene checks. Opt-in (release-check --hygiene or config "hygiene": true).
 * Every check reads local files only. Severity is medium (a warning) unless the policy
 * sets blockOnHygiene, which raises each hygiene finding to high.
 */

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { readRegular } from './evidence.mjs';
import { makeFinding } from './finding.mjs';

const MAX_TEXT = 1_000_000;
const LOCKFILES = ['package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'bun.lockb'];
const SERVICE_DEPS = ['express', 'fastify', 'koa', '@hapi/hapi', '@nestjs/core', 'next', 'hono'];
const SPDX_TEXT = {
  'Apache-2.0': /Apache License[\s\S]{0,40}Version 2\.0/i,
  MIT: /\bMIT License\b|Permission is hereby granted, free of charge/i,
  ISC: /\bISC License\b|Permission to use, copy, modify, and\/or distribute/i,
  'BSD-3-Clause': /Redistribution and use in source and binary forms[\s\S]{0,900}Neither the name/i,
  'BSD-2-Clause': /Redistribution and use in source and binary forms/i,
  'GPL-3.0-only': /GNU GENERAL PUBLIC LICENSE[\s\S]{0,40}Version 3/i,
  'MPL-2.0': /Mozilla Public License[\s\S]{0,40}2\.0/i
};
const FLAG_USE = /\b(?:featureFlags?\.|isFeatureEnabled\(|flagEnabled\(|ld(?:Client)?\.variation\(|process\.env\.FEATURE_[A-Z0-9_]+|getBooleanValue\()/;
const REMOVAL_TODO = /(?:TODO|FIXME)[^\n]{0,80}(?:remove|cleanup|clean up|retire|sunset)|remove[- ]by\b|sunset:/i;
const SOURCE = /\.(?:[cm]?[jt]sx?|py|go|rb|java|kt|cs|php)$/i;
const MIGRATION_DIR = /(?:^|\/)(?:migrations?|db\/migrate|alembic\/versions|prisma\/migrations)\//i;

function readText(root, rel, max = MAX_TEXT) {
  try { return readRegular(path.join(root, ...rel.split('/')), max, `${rel} must be a regular file`, `${rel} is too large`).toString('utf8'); }
  catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR' || e.code === 'TOO_BIG') return null; throw e; }
}
function readJson(root, rel) {
  const text = readText(root, rel, 5_000_000);
  if (text === null) return null;
  try { return JSON.parse(text); } catch { return null; }
}

/** Newest version heading in a keep-a-changelog style file: "## 1.2.3", "## [1.2.3]", "## v1.2.3 - date". */
export function topChangelogVersion(text) {
  const match = /^##\s+\[?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]?/m.exec(text);
  return match ? match[1] : null;
}

/** True when the newest changelog section has a Breaking heading and the version is not X.0.0. */
export function breakingWithoutMajor(text, version) {
  if (topChangelogVersion(text) !== version) return false;
  const parts = version.split('.');
  if (parts.length >= 3 && parts[1] === '0' && parts[2].replace(/-.*/, '') === '0') return false;
  const start = text.search(/^##\s+\[?v?\d+\.\d+\.\d+/m);
  if (start < 0) return false;
  const rest = text.slice(start);
  const next = rest.slice(1).search(/\n##\s+/);
  const section = next < 0 ? rest : rest.slice(0, next + 1);
  return /^#{1,3}\s+breaking\b/im.test(section);
}

/**
 * Runs the hygiene checks. `entries` is the scanned file list (relative, forward slashes).
 * `env` is injectable for tests. Returns findings only. It never writes.
 */
export function hygieneChecks(root, entries, { policy = {}, env = process.env } = {}) {
  const severity = policy.blockOnHygiene ? 'high' : 'medium';
  const out = [];
  const add = (ruleId, title, description, where, recommendation) => out.push(makeFinding(ruleId, severity, 'medium', title, description, { path: where, line: null }, recommendation));
  const set = new Set(entries);
  const pkg = set.has('package.json') ? readJson(root, 'package.json') : null;
  const version = pkg && typeof pkg.version === 'string' ? pkg.version : null;

  if (version) {
    const changelog = set.has('CHANGELOG.md') ? readText(root, 'CHANGELOG.md') : null;
    if (changelog === null) add('HYG_VERSION_CHANGELOG', 'No CHANGELOG.md for a versioned package', `package.json is version ${version} and there is no CHANGELOG.md at the root.`, 'CHANGELOG.md', 'Add a CHANGELOG.md with a heading for this version.');
    else if (topChangelogVersion(changelog) !== version) add('HYG_VERSION_CHANGELOG', 'Newest CHANGELOG heading is not the package version', `package.json is ${version}. The newest CHANGELOG heading is ${topChangelogVersion(changelog) || 'missing'}.`, 'CHANGELOG.md', 'Add the heading for this version above older ones, or fix package.json.');
    if (env.GITHUB_REF_TYPE === 'tag' && typeof env.GITHUB_REF_NAME === 'string' && env.GITHUB_REF_NAME !== `v${version}` && env.GITHUB_REF_NAME !== version) {
      add('HYG_TAG_MISMATCH', 'Release tag does not match the package version', `This run is on tag ${env.GITHUB_REF_NAME.slice(0, 80)} and package.json is ${version}.`, 'package.json', 'Tag the commit with v<version>, or bump package.json first.');
    }
    const nodeRange = pkg.engines && typeof pkg.engines.node === 'string' ? pkg.engines.node.trim() : '';
    if (!nodeRange || nodeRange === '*' || /^(?:latest|current)$/i.test(nodeRange)) add('HYG_ENGINES_UNPINNED', 'Node engines range is missing or unpinned', 'package.json has no engines.node range, or the range is * . A release then has no recorded runtime.', 'package.json', 'Set engines.node to a range such as >=20.');
    if (changelog && breakingWithoutMajor(changelog, version)) add('HYG_BREAKING_WITHOUT_MAJOR', 'Breaking changelog section without a major version', `The newest CHANGELOG section has a Breaking heading and package.json is ${version}, which is not X.0.0.`, 'CHANGELOG.md', 'Bump the major version, or move the note out of a Breaking heading.');
    const readme = set.has('README.md') ? readText(root, 'README.md') : null;
    if (readme && typeof pkg.name === 'string') {
      const re = new RegExp(`${pkg.name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}@(\\d+\\.\\d+\\.\\d+)\\b`, 'g');
      const stale = [...readme.matchAll(re)].map((m) => m[1]).filter((v) => v !== version);
      if (stale.length) add('HYG_README_VERSION', 'README pins an install version that is not this version', `README names ${pkg.name}@${stale[0]} and package.json is ${version}.`, 'README.md', 'Update the install line, or drop the pin.');
    }
  }

  if (pkg) {
    const declared = Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}), ...(pkg.optionalDependencies || {}) }).sort();
    const lock = LOCKFILES.find((name) => set.has(name));
    if (declared.length && !lock) add('HYG_NO_LOCKFILE', 'Dependencies declared and no lockfile committed', `package.json declares ${declared.length} dependencies and no lockfile is present.`, 'package.json', 'Commit the lockfile your package manager writes.');
    if (declared.length && (lock === 'package-lock.json' || lock === 'npm-shrinkwrap.json')) {
      const doc = readJson(root, lock);
      const rootEntry = doc && doc.packages && doc.packages[''];
      if (rootEntry) {
        const locked = Object.keys({ ...(rootEntry.dependencies || {}), ...(rootEntry.devDependencies || {}), ...(rootEntry.optionalDependencies || {}) }).sort();
        if (JSON.stringify(locked) !== JSON.stringify(declared)) add('HYG_LOCK_STALE', 'Lockfile does not match package.json', `package.json lists ${declared.length} dependency names and ${lock} lists ${locked.length}. The name lists differ.`, lock, 'Run your package manager install and commit the lockfile.');
      }
    }
    if (typeof pkg.license === 'string' && SPDX_TEXT[pkg.license]) {
      const licenseFile = entries.find((name) => /^(?:LICENSE|LICENSE\.md|LICENSE\.txt|COPYING)$/i.test(name));
      const text = licenseFile ? readText(root, licenseFile, 200_000) : null;
      if (text && !SPDX_TEXT[pkg.license].test(text)) add('HYG_LICENSE_MISMATCH', 'LICENSE text does not look like the declared license', `package.json says ${pkg.license}. The ${licenseFile} text does not contain that license's usual wording. This is a text check, not legal advice.`, licenseFile, 'Make package.json and the license file agree.');
    }
  }

  if (pkg || set.has('Dockerfile')) {
    const hasPlan = entries.some((name) => /(?:^|\/)rollback[^/]*\.md$/i.test(name) || /(?:^|\/)docs\/(?:runbook|runbooks|operations)[^/]*\.md$/i.test(name));
    let inReadme = false;
    if (!hasPlan && set.has('README.md')) inReadme = /^#{1,4}\s+.*\brollback\b/im.test(readText(root, 'README.md') || '');
    if (!hasPlan && !inReadme) add('HYG_NO_ROLLBACK', 'No rollback plan found', 'No ROLLBACK*.md, runbook file, or README heading with the word rollback was found.', '.', 'Add a short ROLLBACK.md that says how to undo this release.');
    const hasRunbook = entries.some((name) => /(?:^|\/)runbooks?[^/]*\.md$/i.test(name));
    let runbookHeading = false;
    if (!hasRunbook && set.has('README.md')) runbookHeading = /^#{1,4}\s+.*\brunbooks?\b/im.test(readText(root, 'README.md') || '');
    if (!hasRunbook && !runbookHeading) add('HYG_NO_RUNBOOK', 'No runbook found', 'No RUNBOOK.md and no README heading with the word runbook was found.', '.', 'Add a short RUNBOOK.md with the command a person runs when the release is bad.');
  }

  const deps = pkg ? Object.keys({ ...(pkg.dependencies || {}) }) : [];
  const looksLikeService = entries.some((name) => /(?:^|\/)Dockerfile$/.test(name) && /^\s*EXPOSE\s+\d+/m.test(readText(root, name, 100_000) || '')) || deps.some((name) => SERVICE_DEPS.includes(name));
  if (looksLikeService) {
    const found = entries.some((name) => {
      if (!SOURCE.test(name) && !/\.ya?ml$/i.test(name) && !/(?:^|\/)Dockerfile$/.test(name)) return false;
      const text = readText(root, name, 400_000);
      return text !== null && /(?:["'`/]\/?(?:healthz?|readyz?|livez|ready|health)["'`/ ]|HEALTHCHECK\b|livenessProbe|readinessProbe)/.test(text);
    });
    if (!found) add('HYG_NO_HEALTH', 'Service has no health endpoint or probe', 'The project looks like a service (EXPOSE or a web framework dependency) and no /health, /healthz, /ready, HEALTHCHECK or probe was found.', '.', 'Add a health endpoint or a container HEALTHCHECK.');
  }

  const flagFiles = [];
  for (const name of entries) {
    if (!SOURCE.test(name) || /(?:^|\/)(?:tests?|__tests__|specs?)\//i.test(name) || /\.(?:test|spec)\./.test(name)) continue;
    const text = readText(root, name, 400_000);
    if (text !== null && FLAG_USE.test(text) && !REMOVAL_TODO.test(text)) flagFiles.push(name);
    if (flagFiles.length >= 20) break;
  }
  for (const name of flagFiles) add('HYG_FLAG_NO_REMOVAL', 'Feature flag in use with no removal note', 'The file reads a feature flag and carries no "TODO remove" or "remove-by" note, so the flag can outlive its rollout.', name, 'Add a dated removal note next to the flag, or delete the flag.');

  for (const name of entries) {
    if (!MIGRATION_DIR.test(name)) continue;
    const text = readText(root, name, 400_000);
    if (text === null) continue;
    const base = name.replace(/\.[^.]+$/, '');
    let missing = false;
    if (/\.sql$/i.test(name)) {
      if (/\.down\.sql$/i.test(name) || /(?:^|\/)U\d/.test(name)) continue;
      const pair = [`${base}.down.sql`, `${base.replace(/\.up$/i, '')}.down.sql`];
      missing = !/^\s*--\s*(?:\+migrate\s+Down|down)\b/im.test(text) && !pair.some((candidate) => set.has(candidate));
    } else if (/\.(?:[cm]?[jt]s)$/i.test(name)) missing = /\bup\s*[:=(]|exports\.up\b|async\s+up\s*\(/.test(text) && !/\bdown\s*[:=(]|exports\.down\b|async\s+down\s*\(/.test(text);
    else if (/\.py$/i.test(name)) missing = /def\s+upgrade\s*\(/.test(text) && !/def\s+downgrade\s*\(/.test(text);
    if (missing) add('HYG_MIGRATION_NO_DOWN', 'Migration has no down step', 'A migration file defines an up step and no matching down step, so the change cannot be rolled back by the tool that wrote it.', name, 'Add the down step, or record in the file why the migration cannot be reversed.');
  }
  return out;
}

const TYPE_ORDER = ['feat', 'fix', 'perf', 'refactor', 'docs', 'test', 'build', 'ci', 'chore'];
const TYPE_TITLE = { feat: 'Added', fix: 'Fixed', perf: 'Changed', refactor: 'Changed', docs: 'Changed', test: 'Changed', build: 'Changed', ci: 'Changed', chore: 'Changed' };

/** Groups one-line commit subjects (Conventional Commits) under the headings this repo's CHANGELOG uses. */
export function draftNotes(subjects, { version, date }) {
  const groups = new Map();
  const other = [];
  for (const raw of subjects) {
    const line = String(raw).replace(/[\r\n\0]/g, ' ').trim().slice(0, 200);
    if (!line) continue;
    const m = /^(\w+)(?:\(([^)]{1,40})\))?(!)?:\s+(.{1,160})$/.exec(line);
    if (m && TYPE_ORDER.includes(m[1].toLowerCase())) {
      const title = TYPE_TITLE[m[1].toLowerCase()];
      if (!groups.has(title)) groups.set(title, []);
      groups.get(title).push(`${m[3] ? '**Breaking:** ' : ''}${m[2] ? `${m[2]}: ` : ''}${m[4]}`);
    } else other.push(line);
  }
  const lines = [`## ${version} - ${date}`, ''];
  for (const [title, items] of groups) lines.push(`### ${title}`, '', ...items.map((item) => `- ${item}`), '');
  if (other.length) lines.push('### Other', '', ...other.map((item) => `- ${item}`), '');
  lines.push('_Draft from commit subjects. Edit before you publish. Nothing was published or committed by this command._', '');
  return lines.join('\n');
}

/** Reads commit subjects since the newest tag with read-only git. Returns null when git is not usable. */
export function commitSubjects(root, since = null) {
  const git = (args) => spawnSync('git', ['-C', root, ...args], { encoding: 'utf8' });
  let ref = since;
  if (!ref) {
    const described = git(['describe', '--tags', '--abbrev=0']);
    ref = described.status === 0 ? described.stdout.trim() : null;
  }
  if (ref && !/^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/.test(ref)) throw new Error('--since must be a tag or git ref such as v1.2.3');
  const log = git(['log', '--no-merges', '--format=%s', ...(ref ? [`${ref}..HEAD`] : ['-n', '100'])]);
  if (log.status !== 0) return null;
  return { since: ref, subjects: log.stdout.split(/\r?\n/).filter(Boolean).slice(0, 300) };
}
