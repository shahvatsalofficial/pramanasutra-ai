/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Offline flake ranking from local .pramanasutra/history JSON files.
 * No analytics service is contacted.
 */

import fs from 'node:fs';
import path from 'node:path';
import { readRegular } from './evidence.mjs';

function readJsonLimited(root, rel) {
  try {
    return JSON.parse(readRegular(path.join(root, ...rel.split('/')), 100_000, 'not a regular file', 'too large').toString('utf8'));
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null;
    throw e;
  }
}

function variance(values) {
  if (values.length < 2) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
}

/** Collect pass/fail and optional durationMs samples per test name from history files. */
export function collectHistoryStats(root) {
  const historyDir = path.join(root, '.pramanasutra', 'history');
  let names = [];
  try {
    names = fs.readdirSync(historyDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /^[A-Za-z0-9._-]{1,64}\.json$/.test(entry.name))
      .map((entry) => entry.name)
      .sort()
      .slice(0, 20);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const stats = new Map();
  for (const name of names) {
    const data = readJsonLimited(root, `.pramanasutra/history/${name}`);
    const tests = data && Array.isArray(data.tests) ? data.tests.slice(0, 500) : [];
    for (const item of tests) {
      if (!item || typeof item.name !== 'string' || item.name.length < 1 || item.name.length > 200) continue;
      if (item.status !== 'pass' && item.status !== 'fail') continue;
      const row = stats.get(item.name) || { name: item.name, pass: 0, fail: 0, durations: [] };
      if (item.status === 'pass') row.pass += 1;
      else row.fail += 1;
      if (typeof item.durationMs === 'number' && Number.isFinite(item.durationMs) && item.durationMs >= 0 && item.durationMs <= 3_600_000) {
        row.durations.push(item.durationMs);
      }
      stats.set(item.name, row);
    }
  }
  return stats;
}

/** Flake score in [0,1]: fail rate plus a capped duration-variance term. */
export function flakeScore(row) {
  const total = row.pass + row.fail;
  if (total < 1) return 0;
  const failRate = row.fail / total;
  const durVar = variance(row.durations);
  const durationTerm = Math.min(0.25, durVar / 1_000_000);
  return Math.min(1, Number((failRate + durationTerm).toFixed(4)));
}

/** Rank flaky tests (both pass and fail observed). Highest score first. */
export function rankFlakyTests(root) {
  const stats = collectHistoryStats(root);
  const ranked = [];
  for (const row of stats.values()) {
    if (!(row.pass > 0 && row.fail > 0)) continue;
    ranked.push({
      name: row.name,
      score: flakeScore(row),
      pass: row.pass,
      fail: row.fail,
      durationVariance: Number(variance(row.durations).toFixed(2))
    });
  }
  ranked.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return ranked.slice(0, 100);
}
