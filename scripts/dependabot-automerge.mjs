/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Merges a Dependabot pull request only when it stays inside .github,
 * does not bump a major version, keeps every codeql-action pin on one
 * commit, and every check on the pull request has passed.
 */

import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const CODEQL_PIN = /github\/codeql-action\/[A-Za-z0-9_-]+@([0-9a-f]{40})/g;
const VERSION_COMMENT = /#\s*v?(\d+)\.(\d+)\.(\d+)\b/;

export function filesAreWorkflowOnly(names) {
  if (!Array.isArray(names) || names.length === 0) return false;
  return names.every((name) => {
    if (typeof name !== 'string' || name.length === 0 || name.length > 240) return false;
    if (name.includes('..') || name.includes('\\') || name.startsWith('/')) return false;
    return name === '.github/dependabot.yml'
      || name.startsWith('.github/workflows/')
      || name.startsWith('.github/actions/');
  });
}

export function codeqlPinsAligned(workflowTexts) {
  const pins = new Set();
  for (const text of workflowTexts) {
    if (typeof text !== 'string') return false;
    for (const match of text.matchAll(CODEQL_PIN)) pins.add(match[1]);
  }
  return pins.size <= 1;
}

export function versionBumpIsSafe(diffText) {
  if (typeof diffText !== 'string' || diffText.length === 0 || diffText.length > 200_000) {
    return { ok: false, reason: 'diff missing or too large' };
  }
  const removed = [];
  const added = [];
  for (const line of diffText.split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    const match = line.match(VERSION_COMMENT);
    if (!match) continue;
    const major = Number(match[1]);
    if (line.startsWith('-')) removed.push(major);
    else if (line.startsWith('+')) added.push(major);
  }
  if (removed.length === 0 || added.length === 0) {
    return { ok: false, reason: 'no version comments to compare' };
  }
  const seen = new Set(removed);
  if (added.some((major) => !seen.has(major))) {
    return { ok: false, reason: 'major version changed' };
  }
  return { ok: true, reason: 'patch or minor' };
}

export function checksAreGreen(checks) {
  if (!Array.isArray(checks) || checks.length === 0) return false;
  return checks.every((check) => check && (check.bucket === 'pass' || check.state === 'SUCCESS' || check.state === 'NEUTRAL' || check.state === 'SKIPPED'));
}

function gh(args) {
  const result = spawnSync('gh', args, { encoding: 'utf8', env: process.env });
  return {
    status: result.status ?? 1,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
  };
}

function readJson(args) {
  const result = gh(args);
  if (result.status !== 0) {
    throw new Error(result.stderr.trim() || `gh ${args.join(' ')} failed`);
  }
  return JSON.parse(result.stdout);
}

async function workflowTextsAt(repo, sha) {
  const listing = readJson(['api', `repos/${repo}/contents/.github/workflows?ref=${sha}`]);
  if (!Array.isArray(listing)) throw new Error('workflow listing was not an array');
  const texts = [];
  for (const entry of listing) {
    if (!entry || entry.type !== 'file' || typeof entry.name !== 'string' || !entry.name.endsWith('.yml')) continue;
    const file = readJson(['api', `repos/${repo}/contents/.github/workflows/${entry.name}?ref=${sha}`]);
    if (typeof file.content !== 'string') throw new Error(`missing content for ${entry.name}`);
    texts.push(Buffer.from(file.content, 'base64').toString('utf8'));
  }
  return texts;
}

export async function considerPullRequest(repo, pull) {
  const number = pull.number;
  const author = pull.user && pull.user.login;
  if (author !== 'dependabot[bot]') return { number, merge: false, reason: 'not dependabot' };

  const files = readJson(['api', `repos/${repo}/pulls/${number}/files`, '--paginate']);
  const names = files.map((file) => file.filename);
  if (!filesAreWorkflowOnly(names)) return { number, merge: false, reason: 'touches files outside .github workflows' };

  const diff = gh(['pr', 'diff', String(number), '--repo', repo]);
  if (diff.status !== 0) return { number, merge: false, reason: 'could not read diff' };
  const version = versionBumpIsSafe(diff.stdout);
  if (!version.ok) return { number, merge: false, reason: version.reason };

  const head = pull.head && pull.head.sha;
  if (typeof head !== 'string' || !/^[0-9a-f]{40}$/.test(head)) {
    return { number, merge: false, reason: 'missing head sha' };
  }
  const texts = await workflowTextsAt(repo, head);
  if (!codeqlPinsAligned(texts)) {
    return { number, merge: false, reason: 'codeql-action pins are not the same commit' };
  }

  const checks = gh(['pr', 'checks', String(number), '--repo', repo, '--json', 'name,state,bucket']);
  if (checks.status !== 0) return { number, merge: false, reason: 'checks are not green' };
  let parsed;
  try {
    parsed = JSON.parse(checks.stdout);
  } catch {
    return { number, merge: false, reason: 'checks json unreadable' };
  }
  if (!checksAreGreen(parsed)) return { number, merge: false, reason: 'checks are not green' };

  const merged = gh(['pr', 'merge', String(number), '--repo', repo, '--merge', '--delete-branch']);
  if (merged.status !== 0) {
    return { number, merge: false, reason: merged.stderr.trim() || 'merge rejected' };
  }
  return { number, merge: true, reason: 'merged' };
}

async function main() {
  const repo = process.env.GITHUB_REPOSITORY || '';
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    console.error('GITHUB_REPOSITORY must be owner/name');
    process.exit(1);
  }
  if (!process.env.GH_TOKEN && !process.env.GITHUB_TOKEN) {
    console.error('GH_TOKEN is required');
    process.exit(1);
  }
  if (!process.env.GH_TOKEN) process.env.GH_TOKEN = process.env.GITHUB_TOKEN;

  const pulls = readJson(['api', `repos/${repo}/pulls?state=open&per_page=50`]);
  if (!Array.isArray(pulls)) {
    console.error('pull request list was not an array');
    process.exit(1);
  }
  let failed = false;
  for (const pull of pulls) {
    try {
      const result = await considerPullRequest(repo, pull);
      console.log(`#${result.number}: ${result.merge ? 'merged' : 'left open'} (${result.reason})`);
    } catch (error) {
      failed = true;
      console.error(`#${pull.number}: ${error instanceof Error ? error.message : 'error'}`);
    }
  }
  process.exit(failed ? 1 : 0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
