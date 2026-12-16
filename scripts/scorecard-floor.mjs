// SPDX-License-Identifier: Apache-2.0
// Copyright (c) Vatsal Shah
// CI guard. An equal score passes. A lower score fails. A higher score passes.
// This script does not demand a raise on every commit.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BADGE_RANK = { in_progress: 0, passing: 1, silver: 2, gold: 3 };

export function scoreAllows(measured, floor) {
  return typeof measured === 'number' && Number.isFinite(measured)
    && typeof floor === 'number' && Number.isFinite(floor)
    && measured + 1e-9 >= floor;
}

export function badgeAllows(level, floorLevel) {
  return (BADGE_RANK[level] ?? -1) >= (BADGE_RANK[floorLevel] ?? 99);
}

function arg(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? null : process.argv[index + 1];
}

async function main() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const floorPath = arg('--floor') || path.join(root, 'documents', 'pramanasutra', 'proof', 'scorecard-floor.json');
  const floor = JSON.parse(fs.readFileSync(floorPath, 'utf8'));
  const results = arg('--results');
  if (results) {
    const measured = JSON.parse(fs.readFileSync(results, 'utf8')).score;
    if (!scoreAllows(measured, floor.score)) {
      console.error(`Scorecard ${measured} is below the recorded floor ${floor.score}`);
      process.exit(1);
    }
    console.log(`Scorecard ${measured} is at or above ${floor.score}`);
  }
  const badgeUrl = arg('--badge-url');
  if (badgeUrl) {
    const response = await fetch(badgeUrl);
    if (!response.ok) {
      console.error(`OpenSSF badge request failed: ${response.status}`);
      process.exit(1);
    }
    const badge = await response.json();
    if (!badgeAllows(badge.badge_level, floor.badgeLevel) || !scoreAllows(badge.badge_percentage_0, floor.badgePercentage)) {
      console.error(`OpenSSF badge ${badge.badge_level} ${badge.badge_percentage_0} is below ${floor.badgeLevel} ${floor.badgePercentage}`);
      process.exit(1);
    }
    console.log(`OpenSSF badge ${badge.badge_level} ${badge.badge_percentage_0} is at or above ${floor.badgeLevel} ${floor.badgePercentage}`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
