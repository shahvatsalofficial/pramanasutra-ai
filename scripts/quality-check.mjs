// Repository rules a test run does not cover. Exit 1 on any breach. Usage: npm run quality
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 32e6 }).split('\0').filter((f) => f && existsSync(path.join(root, f)));
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const problems = [];

const pkg = JSON.parse(read('package.json'));
for (const key of ['dependencies', 'optionalDependencies', 'peerDependencies', 'devDependencies']) {
  if (Object.keys(pkg[key] ?? {}).length) problems.push(`package.json: ${key} must stay empty`);
}
if (!read('documents/pramanasutra/00-start-here.md').includes(`Version ${pkg.version}`)) problems.push('00-start-here.md version does not match package.json');
if (read('ROADMAP.md').includes('v0.1 starter')) problems.push('ROADMAP.md still says v0.1 starter');
for (const f of files) {
  if (/^packages\/(?!cli\/)[^/]+\/README\.md$/.test(f) && !/planned/i.test(read(f))) problems.push(`${f}: placeholder package must say it is planned`);
}

for (const f of files) {
  if (/\.(mjs|js|css|md|yml|json|svg)$/.test(f) && !f.startsWith('fixtures/') && /[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(read(f))) {
    problems.push(`${f}: contains a control character (a lost "\\b" in a regex looks like this)`);
  }
  if (/^(packages\/cli|tests)\/.*\.mjs$/.test(f)) {
    const source = read(f);
    const banned = [
      ['use LF line endings', '\r'],
      ['use import, not require()', 'req' + 'uire('],
      ['use export, not module.exports', 'module' + '.exports'],
      ['use let or const, not var', 'var '],
      ['use Buffer.from, not new Buffer()', 'new ' + 'Buffer('],
      ['do not use deprecated url.parse()', 'url' + '.parse('],
      ['do not use deprecated fs.exists()', 'fs' + '.exists('],
      ['do not use process.binding()', 'process' + '.binding('],
      ['do not use deprecated SlowBuffer', 'Slow' + 'Buffer'],
      ['do not use deprecated punycode', 'puny' + 'code']
    ];
    for (const [why, needle] of banned) if (source.includes(needle)) problems.push(`${f}: ${why}`);
  }
  if (/^(packages|scripts|tests)\/.*\.mjs$/.test(f)) {
    try { execFileSync(process.execPath, ['--check', f], { cwd: root, stdio: 'pipe' }); } catch { problems.push(`${f}: syntax error`); }
  }
  if (/^\.github\/(workflows\/.*\.yml|actions\/.*\/action\.yml)$/.test(f)) {
    for (const [, ref] of read(f).matchAll(/^\s*(?:- )?uses:\s*([^\s#]+)/gm)) {
      if (!ref.startsWith('./') && !ref.startsWith('$/') && !/@[0-9a-f]{40}$/.test(ref)) problems.push(`${f}: pin ${ref} to a commit SHA`);
    }
  }
  if (/^docs\/[^/]+\.html$/.test(f)) {
    for (const [, url] of read(f).matchAll(/(?:href|src)="([^"]+)"/g)) {
      if (/^(https?:|mailto:|data:|#)/.test(url)) continue;
      const target = url.split('#')[0];
      if (target && !existsSync(path.join(root, 'docs', target))) problems.push(`${f}: broken link ${url}`);
    }
  }
}

if (problems.length) { console.error(problems.join('\n')); process.exitCode = 1; } else console.log(`quality: ${files.length} files checked, no problems`);
