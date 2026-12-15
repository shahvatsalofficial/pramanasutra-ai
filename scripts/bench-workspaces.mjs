// SPDX-License-Identifier: Apache-2.0
// Copyright (c) Vatsal Shah
//
// Times one scan plus the per-package gate on a SYNTHETIC monorepo. The tree is generated, not a real project.
// Usage: node scripts/bench-workspaces.mjs [files] [packages]
// The scanner stops at 50000 files, so a larger request is clamped and the output says so.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { scanProject } from '../packages/cli/lib/scanner.mjs';
import { DEFAULT_POLICY } from '../packages/cli/lib/policy.mjs';
import { gateWorkspaces } from '../packages/cli/lib/workspaces.mjs';

const CAP = 50000;
const requested = Math.min(Math.max(Number.parseInt(process.argv[2] || '50000', 10) || 50000, 100), 200000);
const packages = Math.min(Math.max(Number.parseInt(process.argv[3] || '50', 10) || 50, 1), 500);
const files = Math.min(requested, CAP - 100);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pramanasutra-bench-'));
try {
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'bench', version: '1.0.0', workspaces: ['packages/*'] }));
  const perPackage = Math.floor(files / packages);
  for (let p = 0; p < packages; p++) {
    const dir = path.join(root, 'packages', `p${p}`);
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'tests'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: `@bench/p${p}` }));
    for (let i = 0; i < perPackage; i++) {
      const test = i % 10 === 0;
      fs.writeFileSync(path.join(dir, test ? 'tests' : 'src', test ? `f${i}.test.js` : `f${i}.js`), test ? 'test("x", () => { run(); });\n' : `export const v${i} = ${i};\n`);
    }
  }
  const t0 = performance.now();
  const report = scanProject(root, { policy: DEFAULT_POLICY });
  const t1 = performance.now();
  const doc = gateWorkspaces(root, report, null, DEFAULT_POLICY, {});
  const t2 = performance.now();
  console.log(JSON.stringify({
    synthetic: true,
    requestedFiles: requested,
    filesScanned: report.inventory.fileCount,
    clampedToScannerCap: requested > CAP || report.inventory.fileCount >= CAP,
    packages: doc.packages.length,
    scanMs: Math.round(t1 - t0),
    perPackageGateMs: Math.round(t2 - t1),
    node: process.version,
    platform: `${process.platform} ${os.arch()}`,
    note: 'Generated tree on one machine. It is not a real repository and not a promise for yours.'
  }, null, 2));
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
