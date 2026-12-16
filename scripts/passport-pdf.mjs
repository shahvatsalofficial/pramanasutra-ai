/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Prints one local HTML file to PDF with Edge or Chrome. The CLI does not do this.
 * Usage: node scripts/passport-pdf.mjs <file.html> <file.pdf>
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const html = path.resolve(process.argv[2] || '');
const pdf = path.resolve(process.argv[3] || '');
if (!html || !pdf || !fs.existsSync(html)) {
  console.error('Usage: node scripts/passport-pdf.mjs <file.html> <file.pdf>');
  process.exit(1);
}
const candidates = [
  path.join(process.env.PROGRAMFILES || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  path.join(process.env['PROGRAMFILES(X86)'] || '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
  '/usr/bin/google-chrome',
  '/usr/bin/chromium-browser',
  '/usr/bin/chromium'
];
const browser = candidates.find((file) => file && fs.existsSync(file));
if (!browser) {
  console.error('No Edge or Chrome binary found. No PDF written.');
  process.exit(1);
}
const url = `file:///${html.replace(/\\/g, '/')}`;
spawnSync(browser, ['--headless', '--disable-gpu', '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, url], { stdio: 'ignore', timeout: 20000 });
const started = Date.now();
while (!fs.existsSync(pdf) && Date.now() - started < 15000) await delay(200);
if (!fs.existsSync(pdf)) {
  console.error('Browser exited without a PDF.');
  process.exit(1);
}
const header = fs.readFileSync(pdf).subarray(0, 5).toString('utf8');
if (header !== '%PDF-') {
  console.error(`PDF header was ${JSON.stringify(header)}`);
  process.exit(1);
}
console.log(JSON.stringify({ pdf, bytes: fs.statSync(pdf).size, header, browser }));
