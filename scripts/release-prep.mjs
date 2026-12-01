// Prepares a release the same way for every tool: version bump, regenerated files, tests.
// Usage: npm run release:prep -- X.Y.Z
// It never commits, pushes, tags or publishes.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const fail = (msg) => { console.error(`release-prep: ${msg}`); process.exit(1); };

const next = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(next ?? '')) fail('give a version, for example: npm run release:prep -- 0.4.0');
const current = JSON.parse(read('package.json')).version;
const newer = next.localeCompare(current, undefined, { numeric: true }) > 0;
if (!newer && next !== current) fail(`${next} is older than the current ${current}`);
// Plain string match: no regular expression is built from the argument.
const heading = `## ${next} - `;
if (!read('CHANGELOG.md').split('\n').some((l) => l.startsWith(heading) && /^\d{4}-\d{2}-\d{2}\s*$/.test(l.slice(heading.length)))) {
  fail(`write the "## ${next} - YYYY-MM-DD" entry in CHANGELOG.md first`);
}

if (newer) {
  const docs = readdirSync(path.join(root, 'documents', 'pramanasutra')).filter((f) => /^\d\d-.*\.md$/.test(f)).map((f) => `documents/pramanasutra/${f}`);
  // shortcut: replaces every mention of the current version in these files; read the diff for historic mentions.
  for (const f of ['package.json', 'CITATION.cff', 'README.md', 'llms.txt', 'tests/cli.test.mjs', ...docs]) {
    let text = read(f).replaceAll(current, next);
    if (f === 'CITATION.cff') text = text.replace(/^date-released: .*$/m, `date-released: ${new Date().toISOString().slice(0, 10)}`);
    writeFileSync(path.join(root, f), text);
  }
}

for (const args of [['scripts/make-diagrams.mjs'], ['scripts/generate-proof.mjs'], ['scripts/build-docs.mjs'], ['--test', 'tests/cli.test.mjs']]) {
  if (spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' }).status !== 0) fail(`failed: node ${args.join(' ')}`);
}
console.log(`\n${next} is prepared. Now: read git diff and documents/pramanasutra/audit/report.md, then follow "Releasing this project" in documents/pramanasutra/12-ci-and-release.md.`);
