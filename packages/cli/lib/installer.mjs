import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(import.meta.url ? fileURLToPath(import.meta.url) : process.execPath),'../../../');
const SOURCE = path.join(REPO,'.agents','skills');
const ADAPTERS = { claude:'.claude/skills', cursor:'.cursor/skills', codex:'.agents/skills', gemini:'.gemini/skills', copilot:'.github/skills', generic:'.agents/skills' };
export const supportedIdes = Object.keys(ADAPTERS);
export function listAgents() {return fs.readdirSync(SOURCE,{withFileTypes:true}).filter(x=>x.isDirectory() && fs.existsSync(path.join(SOURCE,x.name,'SKILL.md'))).map(x=>x.name).sort();}
function productVersion() {
  try { return JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8')).version; }
  catch { return 'unknown'; }
}
function walkFiles(dir, out=[]) {
  for (const child of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, child.name);
    if (child.isSymbolicLink()) throw new Error(`Refusing symlink target path: ${full}`);
    if (child.isDirectory()) walkFiles(full, out);
    else if (child.isFile()) out.push(full);
  }
  return out;
}
function manifestPath(base) { return path.join(base, '.pramanasutra', 'installed.json'); }
function readNoFollow(full) {
  const flag = fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0);
  let fd;
  try { fd = fs.openSync(full, flag); }
  catch (error) {
    if (error.code === 'ENOENT') return null;
    if (error.code === 'ELOOP') throw new Error(`Refusing symlink target path: ${full}`);
    throw error;
  }
  try { return fs.readFileSync(fd); }
  finally { fs.closeSync(fd); }
}
export function installSkills({ide,target,force=false,dryRun=false}) {
  if (!ide || !target) throw new Error('init requires --ide and --target');
  if (ide!=='all' && !(ide in ADAPTERS)) throw new Error(`Unsupported IDE: ${ide}. Choices: ${Object.keys(ADAPTERS).join(', ')}, all`);
  const base=path.resolve(target);
  if (!fs.existsSync(base) || !fs.lstatSync(base).isDirectory() || fs.lstatSync(base).isSymbolicLink()) throw new Error('--target must be an existing real directory');
  const targets=[...new Set((ide==='all' ? Object.values(ADAPTERS):[ADAPTERS[ide]]))];
  const skills=listAgents();
  const actions=[];
  for(const adapter of targets) for(const skill of skills) {
    const dest=path.join(base,adapter,skill);
    const source=path.join(SOURCE,skill);
    // No symlink components in destination path: don't copy to surprising locations.
    let cursor=base;
    for(const segment of (adapter+'/'+skill).split('/')) {
      cursor=path.join(cursor,segment);
      if (fs.existsSync(cursor) && fs.lstatSync(cursor).isSymbolicLink()) throw new Error(`Refusing symlink target path: ${cursor}`);
    }
    if (fs.existsSync(dest) && !force && path.resolve(dest) !== path.resolve(source)) throw new Error(`Skill already exists: ${dest} (use --force only after review)`);
    actions.push({source,dest,existing:fs.existsSync(dest)});
  }
  if (dryRun) return {count:actions.length,targets,installed:actions.map((item)=>item.dest),dryRun:true};
  const installed=[];
  const files=[];
  for(const {source,dest,existing} of actions) {
    if (path.resolve(dest) === path.resolve(source)) {installed.push(dest);continue;}
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    if (existing && force) {
      const backup=path.join(base,'.pramanasutra','backup',String(Date.now()),path.relative(base,dest));
      fs.mkdirSync(path.dirname(backup),{recursive:true});
      fs.cpSync(dest,backup,{recursive:true});
    }
    if (existing) fs.rmSync(dest,{recursive:true,force:true});
    fs.cpSync(source,dest,{recursive:true});
    installed.push(dest);
    for (const file of walkFiles(dest)) {
      const rel=path.relative(base,file).split(path.sep).join('/');
      if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`Refusing manifest path: ${rel}`);
      files.push({path:rel,sha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex')});
    }
  }
  if (files.length) {
    const manifest=manifestPath(base);
    fs.mkdirSync(path.dirname(manifest),{recursive:true});
    fs.writeFileSync(manifest,JSON.stringify({version:productVersion(),files},null,2));
  }
  return {count:installed.length,targets,installed,manifest:files.length?manifestPath(base):null};
}
export function uninstallSkills({ide,target,force=false}) {
  if (!target) throw new Error('uninstall requires --target');
  const base=path.resolve(target);
  if (!fs.existsSync(base) || !fs.lstatSync(base).isDirectory() || fs.lstatSync(base).isSymbolicLink()) throw new Error('--target must be an existing real directory');
  const manifest=manifestPath(base);
  const manifestBytes=readNoFollow(manifest);
  if (!manifestBytes) throw new Error('No .pramanasutra/installed.json. Nothing to uninstall.');
  const doc=JSON.parse(manifestBytes.toString('utf8'));
  if (!doc || !Array.isArray(doc.files)) throw new Error('installed.json is not a file list.');
  const removed=[];
  for (const item of doc.files) {
    if (!item || typeof item.path!=='string' || item.path.includes('..') || item.path.startsWith('/') || item.path.includes('\\')) throw new Error('Unsafe installed.json path.');
    const full=path.resolve(base,item.path);
    if (full!==base && !full.startsWith(base+path.sep)) throw new Error('Unsafe installed.json path.');
    const body=readNoFollow(full);
    if (!body) continue;
    const current=createHash('sha256').update(body).digest('hex');
    if (current!==item.sha256 && !force) throw new Error(`Refusing to remove a modified file: ${item.path}`);
    fs.rmSync(full,{force:true});
    removed.push(item.path);
  }
  fs.rmSync(manifest,{force:true});
  return {removed:removed.length,ide:ide||null};
}
