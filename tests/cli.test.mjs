import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { loadEvidence, classifyEvidence, validateEvidence } from '../packages/cli/lib/evidence.mjs';
import { ingestText } from '../packages/cli/lib/ingest.mjs';
import { loadPolicy } from '../packages/cli/lib/policy.mjs';
import { scanProject, evaluateGate } from '../packages/cli/lib/scanner.mjs';
import { DEFAULT_POLICY } from '../packages/cli/lib/policy.mjs';
import { playgroundDecision } from '../packages/cli/lib/playground.mjs';
import { scoreAllows, badgeAllows } from '../scripts/scorecard-floor.mjs';
import { escapeHtml, html, markdown, sarif } from '../packages/cli/lib/report.mjs';
import { text } from '../packages/cli/lib/i18n.mjs';
import { installSkills, listAgents } from '../packages/cli/lib/installer.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const cli=path.join(root,'packages','cli','bin','pramanasutra.mjs');
const temp=(callback)=>{const folder=fs.mkdtempSync(path.join(os.tmpdir(),'pramanasutra-test-'));try{return callback(folder)}finally{fs.rmSync(folder,{recursive:true,force:true})}};
const sandbox=fs.mkdtempSync(path.join(os.tmpdir(),'pramanasutra-cwd-'));
const run=(args,cwd=sandbox)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',cwd});
const put=(base,rel,content)=>{const dest=path.join(base,rel);fs.mkdirSync(path.dirname(dest),{recursive:true});fs.writeFileSync(dest,content);};

test('doctor succeeds without a provider key',()=>{
  const res=run(['doctor','--json']);assert.equal(res.status,0,res.stderr);
  const d=JSON.parse(res.stdout);assert.equal(d.aiInference,false);assert.equal(d.offline,true);
});
test('agents catalog includes Prime and 16 specialists',()=>{
  const skills=listAgents();assert.equal(skills.length,17);
  assert.ok(skills.includes('pramanasutra-prime'));
  for(const name of skills) {const content=fs.readFileSync(path.join(root,'.agents','skills',name,'SKILL.md'),'utf8');assert.match(content,new RegExp(`name: ${name}`));assert.match(content,/description:/);}
});
test('focused test is high-severity blocker with exact evidence',()=>temp(folder=>{
  put(folder,'tests/alpha.test.js','test.only("focused", () => {});\n');
  const report=scanProject(folder);assert.equal(report.findings[0].ruleId,'FOCUSED_TEST');assert.equal(report.findings[0].evidence.line,1);
  assert.equal(evaluateGate(report).decision,'NO_GO');
}));
test('skipped test is reported and not disguised as executed test',()=>temp(folder=>{
  put(folder,'tests/alpha.test.js','it.skip("pending", () => {});\n');
  const report=scanProject(folder);assert.ok(report.findings.some(x=>x.ruleId==='SKIPPED_TEST'));
  assert.equal(report.capabilities.testExecution,'not-run');
}));
test('no tests, CI or license produce transparent warnings',()=>temp(folder=>{
  put(folder,'package.json','{"name":"example"}');
  const report=scanProject(folder);const rules=report.findings.map(x=>x.ruleId);
  assert.ok(rules.includes('NO_TESTS') && rules.includes('NO_CI') && rules.includes('NO_LICENSE'));
  assert.equal(evaluateGate(report).decision,'REVIEW_REQUIRED');
}));
test('clean static project still requires review without test run',()=>temp(folder=>{
  put(folder,'tests/sum.test.js','test("sum", () => {});');
  put(folder,'.github/workflows/ci.yml','name: CI\n');
  put(folder,'LICENSE','example');
  const report=scanProject(folder);assert.deepEqual(report.findings.map((item)=>item.ruleId),['EMPTY_TEST_BODY']);assert.equal(evaluateGate(report).decision,'REVIEW_REQUIRED');
}));
test('report HTML escapes untrusted strings',()=>temp(folder=>{
  put(folder,'tests/sum.test.js','test.only("sum", () => {});');
  const report=scanProject(folder);report.findings[0].title='<script>alert("x")</script>';
  const content=html(report);assert.ok(content.includes('&lt;script&gt;'));assert.ok(!content.includes('<script>alert'));
  assert.equal(escapeHtml('a&<b>'), 'a&amp;&lt;b&gt;');
}));
test('scan command creates three reports without executing tests',()=>temp(folder=>{
  put(folder,'tests/sample.test.js','test.only("x", () => {});');
  const out=path.join(folder,'out');
  const res=run(['scan','--path',folder,'--out',out]);assert.equal(res.status,2,res.stderr);
  for(const ext of ['json','md','html'])assert.ok(fs.existsSync(path.join(out,`report.${ext}`)));
  assert.equal(JSON.parse(fs.readFileSync(path.join(out,'report.json'),'utf8')).capabilities.testExecution,'not-run');
}));
test('release-check exit code signals NO_GO',()=>temp(folder=>{
  put(folder,'tests/sample.test.js','test.only("x", () => {});');
  const res=run(['release-check','--path',folder]);assert.equal(res.status,2);
}));
test('release-check exit code signals REVIEW_REQUIRED',()=>temp(folder=>{
  put(folder,'tests/sample.test.js','test("x", () => {});');
  put(folder,'.github/workflows/ci.yml','name: CI');put(folder,'LICENSE','MIT');
  const res=run(['release-check','--path',folder]);assert.equal(res.status,3);
}));
test('installer copies canonical skills into Claude target and prevents overwrite',()=>temp(folder=>{
  const a=installSkills({ide:'claude',target:folder});assert.equal(a.count,17);
  assert.ok(fs.existsSync(path.join(folder,'.claude/skills/pramanasutra-prime/SKILL.md')));
  assert.throws(()=>installSkills({ide:'claude',target:folder}),/Skill already exists/);
}));
test('installer refuses a target file or missing directory',()=>temp(folder=>{
  const file=path.join(folder,'file.txt');fs.writeFileSync(file,'x');
  assert.throws(()=>installSkills({ide:'cursor',target:file}),/existing real directory/);
  assert.throws(()=>installSkills({ide:'cursor',target:path.join(folder,'missing')}),/existing real directory/);
}));
test('unknown options or missing values fail clearly',()=>{
  assert.equal(run(['scan','--path']).status,1);
  assert.equal(run(['scan','--unknown']).status,1);
});
test('nested symlink is skipped rather than followed',t=>temp(folder=>{
  const outside=fs.mkdtempSync(path.join(os.tmpdir(),'ps-outside-'));
  try {
    put(outside,'outside.test.js','test.only("danger",()=>{});');
    const link=path.join(folder,'outsidelink');
    try{fs.symlinkSync(outside,link,'dir');}
    catch {
      try{fs.symlinkSync(outside,link,'junction');}
      catch {t.skip('Symlink creation prohibited by OS permissions');return;}
    }
    const report=scanProject(folder);assert.equal(report.inventory.skippedSymlinks,1);
    assert.ok(!report.findings.some(x=>x.ruleId==='FOCUSED_TEST'));
  } finally {fs.rmSync(outside,{recursive:true,force:true});}
}));
test('heuristic avoids matches embedded in fixture strings',()=>temp(folder=>{
  put(folder,'tests/fixture.test.js',`const fixture = 'test.only("not a real focused declaration")';\ntest("real", () => {});\n`);
  const report=scanProject(folder);
  assert.equal(report.findings.some(x=>x.ruleId==='FOCUSED_TEST'),false);
}));

test('reports do not disclose absolute target paths by default',()=>temp(folder=>{
  put(folder,'tests/sample.test.js','test("safe", () => {});');
  const report=scanProject(folder);
  assert.equal(report.scannedPath,path.basename(folder));
  assert.notEqual(report.scannedPath,folder);
}));

const evidenceDoc=(over={})=>JSON.stringify({schemaVersion:'1.0.0',source:'ci-ingested',command:'npm test',executedAt:'2026-11-01T10:00:00Z',exitCode:0,passed:12,failed:0,...over});
const cleanProject=(folder)=>{put(folder,'tests/sum.test.js','test("sum", () => {});');put(folder,'.github/workflows/ci.yml','name: CI\n');put(folder,'LICENSE','MIT');};

test('passing CI evidence on clean project reaches READY_FOR_HUMAN_APPROVAL (exit 0)',()=>temp(folder=>{
  cleanProject(folder);put(folder,'ev.json',evidenceDoc());
  const res=run(['release-check','--path',folder,'--evidence',path.join(folder,'ev.json'),'--json']);
  assert.equal(res.status,0,res.stderr);
  const gate=JSON.parse(res.stdout).releaseGate;
  assert.equal(gate.decision,'READY_FOR_HUMAN_APPROVAL');assert.equal(gate.automatedDeploymentAuthorized,false);assert.equal(gate.requiresHumanApproval,true);
}));
test('failing evidence yields NO_GO',()=>temp(folder=>{
  cleanProject(folder);put(folder,'ev.json',evidenceDoc({failed:2,exitCode:1}));
  assert.equal(run(['release-check','--path',folder,'--evidence',path.join(folder,'ev.json')]).status,2);
}));
test('external-unverified evidence never reaches READY',()=>temp(folder=>{
  cleanProject(folder);put(folder,'ev.json',evidenceDoc({source:'external-unverified'}));
  assert.equal(run(['release-check','--path',folder,'--evidence',path.join(folder,'ev.json')]).status,3);
}));
test('zero-pass evidence is inconclusive, absent evidence is never READY',()=>temp(folder=>{
  cleanProject(folder);put(folder,'ev.json',evidenceDoc({passed:0}));
  assert.equal(run(['release-check','--path',folder,'--evidence',path.join(folder,'ev.json')]).status,3);
  assert.equal(run(['release-check','--path',folder]).status,3);
}));
test('verify rejects malformed evidence and accepts valid evidence',()=>temp(folder=>{
  put(folder,'bad.json','{"schemaVersion":"9"}');put(folder,'worse.json','not json');put(folder,'ok.json',evidenceDoc());
  assert.equal(run(['verify','--evidence',path.join(folder,'bad.json')]).status,1);
  assert.equal(run(['verify','--evidence',path.join(folder,'worse.json')]).status,1);
  assert.equal(run(['verify','--evidence',path.join(folder,'ok.json')]).status,0);
}));
test('version and --version print the package version',()=>{
  const version=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8')).version;
  assert.ok(run(['version']).stdout.includes(version));
  assert.equal(run(['--version']).status, 0);
  assert.equal(run(['--help']).status, 0);
});
test('--help and -h work after a subcommand, not only at the top level',()=>{
  for(const command of ['attest','verify','ingest','scan','release-check']) {
    for(const flag of ['--help','-h']) {
      const res=run([command,flag]);
      assert.equal(res.status,0,`${command} ${flag}: ${res.stderr}`);
      assert.match(res.stdout,/PramanaSutra AI v/);
      assert.doesNotMatch(res.stderr,/Use /);
    }
  }
});
test('release report quotes supplied evidence in Markdown and HTML',()=>temp(folder=>{
  cleanProject(folder);
  put(folder,'ev.json',evidenceDoc({command:'<script>alert(1)</script>',passed:12,failed:0}));
  const out=path.join(folder,'out');
  const res=run(['release-check','--path',folder,'--evidence',path.join(folder,'ev.json'),'--out',out]);
  assert.equal(res.status,0,res.stderr+res.stdout);
  for (const ext of ['md','html']) {
    const text=fs.readFileSync(path.join(out,`report.${ext}`),'utf8');
    assert.match(text,/ci-ingested/);
    assert.match(text,/READY_FOR_HUMAN_APPROVAL/);
    assert.match(text,/>12<|>12<|Passed \| 12|\| Passed \| 12 \|/);
    assert.ok(!text.includes('<script>alert(1)'));
    assert.match(text,/&lt;script&gt;/);
  }
}));
test('pytest.skip(), test.todo and binary tests are handled',()=>temp(folder=>{
  put(folder,'tests/test_b.py','def test_b():\n    pytest.skip("nope")\n');
  put(folder,'tests/c.test.js','test.todo("later");\n');
  put(folder,'tests/bin.test.js', Buffer.from([0x74,0x65,0x73,0x74,0x2e,0x6f,0x6e,0x6c,0x79,0x28,0x00]));
  const report=scanProject(folder);
  const skips=report.findings.filter(x=>x.ruleId==='SKIPPED_TEST');
  assert.equal(skips.length,2);
  assert.equal(report.findings.some(x=>x.ruleId==='FOCUSED_TEST'),false);
  assert.equal(report.inventory.binaryFiles,1);
  assert.equal(report.inventory.partial,true);
}));
test('pytest/JUnit/Go skip markers are reported',()=>temp(folder=>{
  put(folder,'tests/test_a.py','@pytest.mark.skip\ndef test_a(): pass\n');
  put(folder,'tests/b_test.go','func TestB(t *testing.T) {\n\tt.Skip("x")\n}\n');
  const lines=scanProject(folder).findings.filter(x=>x.ruleId==='SKIPPED_TEST').map(x=>x.evidence.path+':'+x.evidence.line);
  assert.deepEqual(lines.sort(),['tests/b_test.go:2','tests/test_a.py:1']);
}));
test('missing path and traversal-style output fail closed without stack trace',()=>{
  const res=run(['scan','--path','/definitely/not/here']);
  assert.equal(res.status,1);assert.ok(!/at .*\.mjs/.test(res.stderr));
});
test('HTML and Markdown reports escape malicious file names',()=>temp(folder=>{
  put(folder,'tests/a.test.js','test.only("x",()=>{});');
  const report=scanProject(folder);
  report.findings[0].evidence.path='<img src=x onerror=alert(1)>.test.js';
  report.findings[0].title='<script>alert(1)</script>';
  const page=html(report);
  const doc=markdown(report);
  assert.ok(!page.includes('<img src=x'));
  assert.ok(page.includes('&lt;img'));
  assert.ok(!doc.includes('<img src=x'));
  assert.ok(doc.includes('&lt;img'));
}));

test('scan writes md, html and json reports by default into ./pramanasutra-reports',()=>temp(folder=>{
  cleanProject(folder);const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'ps-cwd-'));
  try{
    const res=run(['scan','--path',folder],cwd);assert.equal(res.status,3,res.stderr);
    for(const f of ['report.md','report.html','report.json'])assert.ok(fs.existsSync(path.join(cwd,'pramanasutra-reports',f)),f);
    assert.ok(!fs.existsSync(path.join(folder,'pramanasutra-reports')),'must not write into scanned project');
    assert.match(fs.readFileSync(path.join(cwd,'pramanasutra-reports','report.md'),'utf8'),/Release decision/);
    assert.match(fs.readFileSync(path.join(cwd,'pramanasutra-reports','report.html'),'utf8'),/<!doctype html>/);
  }finally{fs.rmSync(cwd,{recursive:true,force:true});}
}));
test('--no-report writes nothing',()=>temp(folder=>{
  cleanProject(folder);const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'ps-cwd-'));
  try{assert.equal(run(['scan','--path',folder,'--no-report'],cwd).status,3);assert.ok(!fs.existsSync(path.join(cwd,'pramanasutra-reports')));}
  finally{fs.rmSync(cwd,{recursive:true,force:true});}
}));
test('attest --hash sha512 is accepted and sha1 is not',()=>temp(folder=>{
  put(folder,'ev.json','{"ok":true}');
  const good=run(['attest','--evidence',path.join(folder,'ev.json'),'--out',path.join(folder,'att.json'),'--hash','sha512']);
  assert.equal(good.status,0,good.stderr);
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder,'att.json'),'utf8')).algorithm,'sha512');
  const bad=run(['attest','--evidence',path.join(folder,'ev.json'),'--hash','sha1','--out',path.join(folder,'no.json')]);
  assert.equal(bad.status,1);
  assert.match(bad.stderr,/sha256, sha384, or sha512/);
  const elsewhere=run(['scan','--path',folder,'--hash','sha256','--no-report']);
  assert.equal(elsewhere.status,1);
  assert.match(elsewhere.stderr,/--hash applies to attest only/);
}));
test('attest --key signs, verify --pubkey checks, and tampering or a wrong key fails',()=>temp(folder=>{
  const pair=generateKeyPairSync('ed25519');
  const other=generateKeyPairSync('ed25519');
  const pem=(key,type)=>key.export({type,format:'pem'});
  const good=ingestText('TAP version 13\nok 1 a\nok 2 b');
  put(folder,'ev.json',JSON.stringify(good));
  put(folder,'priv.pem',pem(pair.privateKey,'pkcs8'));
  put(folder,'pub.pem',pem(pair.publicKey,'spki'));
  put(folder,'other.pem',pem(other.publicKey,'spki'));
  const ev=path.join(folder,'ev.json');const att=path.join(folder,'att.json');
  assert.equal(run(['attest','--evidence',ev,'--out',att,'--key',path.join(folder,'priv.pem')]).status,0);
  const envelope=JSON.parse(fs.readFileSync(att,'utf8'));
  assert.equal(envelope.payloadType,'application/vnd.in-toto+json');
  assert.equal(JSON.parse(Buffer.from(envelope.payload,'base64').toString()).subject[0].digest.sha256.length,64);
  assert.doesNotMatch(fs.readFileSync(att,'utf8'),/PRIVATE KEY/);
  const noKey=run(['verify','--evidence',ev,'--attestation',att]);
  assert.equal(noKey.status,1);assert.match(noKey.stderr,/--pubkey/);
  assert.equal(run(['verify','--evidence',ev,'--attestation',att,'--pubkey',path.join(folder,'pub.pem')]).status,0);
  const wrong=run(['verify','--evidence',ev,'--attestation',att,'--pubkey',path.join(folder,'other.pem')]);
  assert.equal(wrong.status,1);assert.match(wrong.stderr,/No signature matches/);
  put(folder,'ev2.json',JSON.stringify({...good,passed:good.passed+1}));
  const tampered=run(['verify','--evidence',path.join(folder,'ev2.json'),'--attestation',att,'--pubkey',path.join(folder,'pub.pem')]);
  assert.equal(tampered.status,1);assert.match(tampered.stderr,/do not match the signed digest/);
  assert.match(run(['scan','--path',folder,'--key','x','--no-report']).stderr,/--key applies to attest and passport only/);
  assert.match(run(['scan','--path',folder,'--pubkey','x','--no-report']).stderr,/--pubkey applies to verify, release-check, intel verify and passport verify only/);
}));
test('scan rejects --evidence/--policy; they are release-check only',()=>temp(folder=>{
  cleanProject(folder);assert.equal(run(['scan','--path',folder,'--policy','x.json','--no-report']).status,1);
}));
test('strict policy turns skipped tests into NO_GO; recommended does not',()=>temp(folder=>{
  cleanProject(folder);put(folder,'tests/b.test.js','it.skip("x",()=>{});');put(folder,'ev.json',evidenceDoc());
  const base=['release-check','--path',folder,'--evidence',path.join(folder,'ev.json'),'--no-report'];
  assert.equal(run(base).status,0);
  put(folder,'strict.json',JSON.stringify({name:'t',blockOnSkippedTests:true}));
  assert.equal(run([...base,'--policy',path.join(folder,'strict.json')]).status,2);
}));
test('policy is fail-closed: unknown keys and weakened safety flags are rejected',()=>temp(folder=>{
  cleanProject(folder);
  for(const [name,body] of [['a',{surprise:true}],['b',{allowAutomatedDeployment:true}],['c',{requireCi:'no'}]]){
    put(folder,name+'.json',JSON.stringify(body));
    assert.equal(run(['release-check','--path',folder,'--policy',path.join(folder,name+'.json'),'--no-report']).status,1,name);
  }
}));
test('bundled policies load',()=>{
  for(const f of ['recommended','strict'])assert.equal(run(['release-check','--path',path.join(root,'examples','sample-app'),'--policy',path.join(root,'policies',f+'.json'),'--no-report']).status,2);
});
test('Java/C#/Ruby naming conventions are detected, look-alikes are not',()=>temp(folder=>{
  put(folder,'src/UserServiceTest.java','class UserServiceTest {}');put(folder,'src/Submit.java','class Submit {}');put(folder,'spec/user_spec.rb','x');
  const r=scanProject(folder);assert.deepEqual(r.inventory.testFiles.sort(),['spec/user_spec.rb','src/UserServiceTest.java']);
}));
test('report markdown and html contain decision, evidence location and remediation',()=>temp(folder=>{
  put(folder,'tests/a.test.js','// c\ntest.only("x",()=>{});');
  const r=scanProject(folder);r.releaseGate=evaluateGate(r);
  const m=markdown(r),h=html(r);
  for(const out of [m,h]){assert.match(out,/NO_GO/);assert.match(out,/tests\/a\.test\.js:2/);assert.match(out,/Remove \.only/);}
}));

test('committed fixtures produce the expected rules and decisions',()=>{
  const expect={'clean-project':[[],'READY_FOR_HUMAN_APPROVAL'],'focused-test':[['EMPTY_TEST_BODY','EMPTY_TEST_BODY','FOCUSED_TEST'],'NO_GO'],'missing-ci':[['NO_CI'],'REVIEW_REQUIRED'],'missing-tests':[['NO_TESTS'],'REVIEW_REQUIRED'],'unsafe-names':[['EMPTY_TEST_BODY','FOCUSED_TEST'],'NO_GO'],'multi-language':[['NO_CI','NO_LICENSE','SKIPPED_TEST','SKIPPED_TEST','SKIPPED_TEST'],'REVIEW_REQUIRED']};
  for(const [name,[rules,decision]] of Object.entries(expect)){
    const dir=path.join(root,'fixtures',name);const r=scanProject(dir);
    const evFile=path.join(dir,'evidence.json');
    const gate=evaluateGate(r,fs.existsSync(evFile)?loadEvidence(evFile):null);
    const ids=r.findings.map(f=>f.ruleId).sort();
    if(name==='multi-language'){
      const aged=ids.filter((id)=>id==='SKIP_AGED');
      assert.deepEqual(ids.filter((id)=>id!=='SKIP_AGED'),rules,name);
      assert.ok(aged.length===0||aged.length===3,name);
    }else assert.deepEqual(ids,rules,name);
    assert.equal(gate.decision,decision,name);
  }
});
test('.pramanasutraignore excludes labeled fixtures and rejects traversal',()=>temp(folder=>{
  put(folder,'fixtures/bad.test.js','test.only("hidden",()=>{});\n');
  put(folder,'tests/ok.test.js','test("ok",()=>{});\n');
  put(folder,'.pramanasutraignore','# note\nfixtures/\n');
  const report=scanProject(folder);
  assert.equal(report.findings.some(x=>x.ruleId==='FOCUSED_TEST'),false);
  assert.ok(report.inventory.ignoredPaths>=1);
  assert.match(report.limitations.join('\n'),/pramanasutraignore/);
  put(folder,'.pramanasutraignore','../outside\n');
  assert.throws(()=>scanProject(folder),/Unsafe/);
}));
test('skills: unique names, frontmatter matches folder, non-empty workflow, no network or execution instructions',()=>{
  const names=new Set();
  for(const n of listAgents()){
    const c=fs.readFileSync(path.join(root,'.agents','skills',n,'SKILL.md'),'utf8');
    assert.ok(c.startsWith('---\n')||c.startsWith('---\r\n'),n);assert.ok(!names.has(n));names.add(n);
    assert.match(c,new RegExp(`^name: ${n}\\s*$`,'m'));assert.match(c,/## Safe workflow/);assert.match(c,/never (?:fabricate|claim|approve)|Never/i);
  }
  const workflows=listAgents().map(n=>fs.readFileSync(path.join(root,'.agents','skills',n,'SKILL.md'),'utf8').split('## Safe workflow')[1]);
  assert.equal(new Set(workflows).size,workflows.length);
});
test('CircleCI config is recognised as CI',()=>temp(folder=>{
  put(folder,'.circleci/config.yml','version: 2.1\n');
  put(folder,'LICENSE','MIT\n');
  put(folder,'tests/a.test.js','test("a", () => {});\n');
  const report=scanProject(folder);
  assert.ok(report.inventory.ciWorkflows.some(p=>p.endsWith('.circleci/config.yml')));
  assert.equal(report.findings.some(f=>f.ruleId==='NO_CI'),false);
}));
test('evidence binding is quoted for unbound and ci-environment files',()=>{
  const base={schemaVersion:'1.0.0',scannedPath:'demo',generatedAt:'2026-11-07T00:00:00.000Z',toolVersion:'0.3.7',inventory:{fileCount:1,testFiles:[],ciWorkflows:[],manifests:[],changedFiles:null,partial:false},findings:[],limitations:[],capabilities:{},releaseGate:{decision:'REVIEW_REQUIRED',policy:'recommended',evidenceState:'passing',reasons:['x']}};
  const unbound={...base,evidence:{source:'local-executed',command:'npm test',executedAt:'2026-11-07T00:00:00.000Z',exitCode:0,passed:1,failed:0,skipped:0,environment:null,commit:null,github:null}};
  const bound={...unbound,evidence:{...unbound.evidence,github:{repository:'o/r',sha:'abc',runId:'9',workflow:'CI'}}};
  assert.match(markdown(unbound),/Evidence binding: unbound/);
  assert.match(markdown(bound),/Evidence binding: ci-environment/);
  assert.match(html(bound),/ci-environment/);
});
test('SARIF 2.1.0 is written beside the other reports',()=>temp(folder=>{
  put(folder,'tests/a.test.js','test.only("x", () => {});\n');
  const out=path.join(folder,'out');
  const res=run(['scan','--path',folder,'--out',out]);
  assert.equal(res.status,2,res.stderr);
  const sarif=JSON.parse(fs.readFileSync(path.join(out,'report.sarif.json'),'utf8'));
  assert.equal(sarif.version,'2.1.0');
  assert.equal(sarif.runs[0].results[0].ruleId,'FOCUSED_TEST');
  assert.equal(sarif.runs[0].results[0].locations[0].physicalLocation.region.startLine,1);
}));
test('--changed without a git repository says diff was unavailable',()=>temp(folder=>{
  put(folder,'tests/a.test.js','test("a", () => {});\n');
  const out=path.join(folder,'out');
  const res=run(['scan','--path',folder,'--changed','--out',out]);
  assert.equal(res.status,3,res.stderr);
  assert.match(fs.readFileSync(path.join(out,'report.md'),'utf8'),/git diff was not available/);
}));
test('help says scan does not fail the build',()=>{
  const res=run(['help']);
  assert.equal(res.status,0);
  assert.match(res.stdout,/scan and release-check use the same exit codes/);
});

test('markdown escapes a backslash before a pipe so a table cell cannot be broken',()=>temp(folder=>{
  put(folder,'tests/a.test.js','test("x",()=>{});');
  const r=scanProject(folder);r.releaseGate=evaluateGate(r);r.releaseGate.reasons=['a\\|b'];
  assert.ok(markdown(r).includes('a\\\\\\|b'));
}));
test('a directory or an oversized file is refused as policy or evidence',()=>temp(folder=>{
  put(folder,'big.json',' '.repeat(100_001));
  for(const [flag,file,message] of [['--policy',folder,/regular file/],['--evidence',folder,/regular file/],['--policy',path.join(folder,'big.json'),/too large/]]){
    const res=run(['release-check','--path',folder,flag,file,'--no-report']);
    assert.equal(res.status,1);assert.match(res.stderr,message);
  }
}));
test('focused forms from Playwright, Jest and Vitest block the gate',()=>temp(folder=>{
  put(folder,'tests/a.test.js','test.describe.only("x", () => {});\nit.concurrent.only("y", () => {});\nit.only.each([1])("z", () => {});\n');
  const report=scanProject(folder);
  assert.equal(report.findings.filter(item=>item.ruleId==='FOCUSED_TEST').length,3);
  assert.equal(evaluateGate(report).decision,'NO_GO');
}));
test('skip forms from Playwright and Jest are visible',()=>temp(folder=>{
  put(folder,'tests/a.test.js','test.describe.skip("x", () => {});\nit.skip.each([1])("y", () => {});\n');
  const report=scanProject(folder);
  assert.equal(report.findings.filter(item=>item.ruleId==='SKIPPED_TEST').length,2);
}));
test('passed count below the test-file count cannot be READY',()=>temp(folder=>{
  cleanProject(folder);
  put(folder,'tests/b.test.js','test("b", () => {});\n');
  put(folder,'tests/c.test.js','test("c", () => {});\n');
  put(folder,'ev.json',evidenceDoc({passed:1}));
  assert.equal(run(['release-check','--path',folder,'--evidence',path.join(folder,'ev.json'),'--no-report']).status,3);
}));
test('an ignore rule that hides a test folder cannot be READY',()=>temp(folder=>{
  cleanProject(folder);
  put(folder,'tests/hidden.test.js','test.only("x", () => {});\n');
  put(folder,'.pramanasutraignore','tests/\n');
  const report=scanProject(folder);
  assert.ok(report.findings.some(item=>item.ruleId==='IGNORED_TESTS'));
  assert.equal(report.inventory.partial,true);
  assert.equal(evaluateGate(report,JSON.parse(evidenceDoc())).decision,'NO_GO');
}));
test('a glob ignore is applied',()=>temp(folder=>{
  cleanProject(folder);
  put(folder,'tests/keep.test.js','test("ok", () => {});\n');
  put(folder,'.pramanasutraignore','tests/*.test.js\n');
  const report=scanProject(folder);
  assert.equal(report.inventory.testFiles.length,0);
  assert.ok(report.findings.some(item=>item.ruleId==='IGNORED_TESTS'));
}));
test('a later negation restores one ignored test file',()=>temp(folder=>{
  cleanProject(folder);
  put(folder,'tests/hidden.test.js','test.only("x", () => {});\n');
  put(folder,'tests/keep.test.js','test("ok", () => {});\n');
  put(folder,'.pramanasutraignore','tests/\n!tests/keep.test.js\n');
  const report=scanProject(folder);
  assert.ok(report.inventory.testFiles.some(item=>item.endsWith('keep.test.js')));
  assert.equal(report.inventory.testFiles.some(item=>item.endsWith('hidden.test.js')),false);
  assert.ok(report.findings.some(item=>item.ruleId==='IGNORED_TESTS'));
  put(folder,'.pramanasutraignore','!../secret\n');
  assert.throws(()=>scanProject(folder),/Unsafe/);
}));
test('tests under src/reports are scanned',()=>temp(folder=>{
  put(folder,'src/reports/__tests__/a.test.js','test.only("x", () => {});\n');
  put(folder,'LICENSE','MIT\n');
  put(folder,'.github/workflows/ci.yml','name: CI\n');
  const report=scanProject(folder);
  assert.ok(report.findings.some(item=>item.ruleId==='FOCUSED_TEST'));
}));
test('future, stale and other-commit evidence cannot be READY',()=>temp(folder=>{
  cleanProject(folder);
  const future=evidenceDoc({executedAt:'2999-01-01T00:00:00.000Z'});
  const stale=evidenceDoc({executedAt:'2020-01-01T00:00:00.000Z'});
  put(folder,'ev.json',future);
  assert.equal(run(['release-check','--path',folder,'--evidence',path.join(folder,'ev.json'),'--no-report']).status,3);
  put(folder,'ev.json',stale);
  assert.equal(run(['release-check','--path',folder,'--evidence',path.join(folder,'ev.json'),'--no-report']).status,3);
  const other=classifyEvidence(JSON.parse(evidenceDoc({commit:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'})),{head:'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',now:Date.parse('2026-11-02T00:00:00.000Z'),testFiles:1});
  assert.equal(other.state,'inconclusive');
}));
test('feature files, a Makefile, and inline Rust tests are visible',()=>temp(folder=>{
  put(folder,'tests/login.feature','Feature: login\n');
  put(folder,'Makefile','all:\n');
  put(folder,'src/lib.rs','#[cfg(test)]\nmod tests {\n#[ignore]\nfn hidden() {}\n}\n');
  const report=scanProject(folder);
  assert.ok(report.inventory.testFiles.some(item=>item.endsWith('.feature')));
  assert.ok(report.inventory.manifests.some(item=>item.endsWith('Makefile')));
  assert.ok(report.findings.some(item=>item.ruleId==='SKIPPED_TEST' && item.evidence.path.endsWith('lib.rs')));
}));
test('--changed --base lists a file committed on this branch',()=>temp(folder=>{
  const git=(args)=>spawnSync('git',args,{cwd:folder,encoding:'utf8'});
  assert.equal(git(['init','-b','main']).status,0,git(['init','-b','main']).stderr);
  git(['config','user.email','test@example.com']);
  git(['config','user.name','test']);
  put(folder,'README.md','a\n');
  git(['add','README.md']);
  assert.equal(git(['commit','-m','base']).status,0);
  assert.equal(git(['checkout','-b','topic']).status,0);
  put(folder,'topic.txt','b\n');
  git(['add','topic.txt']);
  assert.equal(git(['commit','-m','topic']).status,0);
  const report=scanProject(folder,{changed:true,base:'main'});
  assert.ok(report.inventory.changedFiles.includes('topic.txt'));
  assert.match(report.limitations.join('\n'),/main\.\.\.HEAD/);
}));
test('C# skip, Rust ignore and RSpec focus are visible',()=>temp(folder=>{
  put(folder,'tests/ATests.cs','[Fact(Skip = "later")]\npublic void A() {}\n');
  put(folder,'tests/lib.rs','#[ignore]\nfn hidden() {}\n');
  put(folder,'spec/user_spec.rb','fit "only this" do\nend\n');
  const report=scanProject(folder);
  assert.ok(report.findings.some(item=>item.ruleId==='SKIPPED_TEST' && item.evidence.path.endsWith('.cs')));
  assert.ok(report.findings.some(item=>item.ruleId==='SKIPPED_TEST' && item.evidence.path.endsWith('.rs')));
  assert.ok(report.findings.some(item=>item.ruleId==='FOCUSED_TEST' && item.evidence.path.endsWith('.rb')));
}));
test('a backtick in a file name cannot break the Markdown code span',()=>temp(folder=>{
  put(folder,'tests/a].test.js','test("x", () => {});\n');
  const hostile='tests/a`](evil).test.js';
  put(folder,hostile,'test("x", () => {});\n');
  const report=scanProject(folder);
  report.releaseGate=evaluateGate(report);
  const md=markdown(report);
  assert.ok(md.includes('``tests/a`](evil).test.js``'));
}));
test('SARIF repo findings do not use uri dot and carry a fingerprint',()=>temp(folder=>{
  put(folder,'README.md','# x\n');
  const report=scanProject(folder);
  const body=sarif(report);
  const repo=body.runs[0].results.find(item=>item.ruleId==='NO_TESTS');
  assert.notEqual(repo.locations[0].physicalLocation.artifactLocation.uri,'.');
  assert.ok(repo.partialFingerprints.primaryLocationLineHash);
  const rule=body.runs[0].tool.driver.rules.find(item=>item.id==='NO_TESTS');
  assert.ok(rule.help && rule.help.text);
  assert.match(rule.helpUri,/07-rule-catalog\.html$/);
  assert.match(rule.defaultConfiguration.level,/^(error|warning|note)$/);
}));
test('--path= equals form and unknown command suggestion',()=>temp(folder=>{
  cleanProject(folder);
  const res=run(['scan',`--path=${folder}`,'--no-report']);
  assert.equal(res.status,3,res.stderr);
  const bad=run(['scna']);
  assert.equal(bad.status,1);
  assert.match(bad.stderr,/Did you mean "scan"/);
}));
test('--json without --out does not write a report folder',()=>temp(folder=>{
  cleanProject(folder);
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'pramanasutra-json-'));
  try {
    const res=spawnSync(process.execPath,[cli,'scan','--path',folder,'--json'],{encoding:'utf8',cwd});
    assert.equal(res.status,3,res.stderr);
    assert.equal(fs.existsSync(path.join(cwd,'pramanasutra-reports')),false);
    JSON.parse(res.stdout);
  } finally { fs.rmSync(cwd,{recursive:true,force:true}); }
}));
test('a locale catalog replaces report sentences', () => temp(folder => {
  put(folder, 'tests/a.test.js', 'test.only("x", () => {});\n');
  const report = scanProject(folder);
  report.releaseGate = evaluateGate(report);
  const file = path.join(root, 'packages', 'cli', 'locales', 'zz.json');
  fs.writeFileSync(file, JSON.stringify({ 'gate.NO_GO': 'DO_NOT_SHIP' }));
  try {
    report.locale = 'zz';
    assert.match(markdown(report), /DO_NOT_SHIP/);
    const page = html(report);
    assert.match(page, /lang="zz"/);
    assert.match(page, /DO_NOT_SHIP/);
    assert.match(page, /class="skip"/);
    assert.match(page, /<main id="content"/);
    assert.throws(() => text('not a lang'), /--lang/);
  } finally { fs.rmSync(file, { force: true }); }
}));
test('every docs page has a language, a skip link, a main landmark, and named images', () => {
  const docs = path.join(root, 'docs');
  const pages = fs.readdirSync(docs).filter((name) => name.endsWith('.html'));
  assert.ok(pages.length >= 17);
  for (const name of pages) {
    const page = fs.readFileSync(path.join(docs, name), 'utf8');
    assert.match(page, /<html lang="en"/, name);
    assert.match(page, /class="skip"/, name);
    assert.match(page, /<main id="content"/, name);
    for (const img of page.matchAll(/<img\b[^>]*>/g)) assert.match(img[0], /\balt=/, name);
    for (const button of page.matchAll(/<button\b[^>]*>[\s\S]*?<\/button>/g)) {
      const named = /aria-label="[^"]+"/.test(button[0]) || />[^<]*\S[^<]*<\/button>/.test(button[0]);
      assert.equal(named, true, name);
    }
  }
});

test('a constant assertion and a forced success are blocking; a real assertion is not', () => temp((folder) => {
  put(folder, 'tests/sum.test.js', 'test("sum", () => { expect(value).toBe(true); });\n');
  put(folder, '.github/workflows/ci.yml', 'name: CI\n');
  put(folder, 'LICENSE', 'example');
  const quiet = scanProject(folder);
  assert.equal(quiet.findings.some((item) => item.ruleId === 'WEAK_ASSERTION' || item.ruleId === 'HIDES_FAILURE'), false);
  put(folder, 'tests/weak.test.js', 'test("t", () => { expect(' + 'true).toBe(' + 'true); });\n');
  put(folder, 'scripts/hide.js', 'npm test ' + '||' + ' true\n');
  put(folder, '.github/workflows/ci.yml', 'name: CI\n' + 'continue-on-error:' + ' true\n');
  const report = scanProject(folder);
  assert.ok(report.findings.some((item) => item.ruleId === 'WEAK_ASSERTION'));
  assert.ok(report.findings.some((item) => item.ruleId === 'HIDES_FAILURE'));
  assert.equal(evaluateGate(report).decision, 'NO_GO');
}));

test('a passed-count drop warns by default and blocks when the policy says so', () => temp((folder) => {
  put(folder, 'tests/sum.test.js', 'test("sum", () => {});\n');
  put(folder, '.github/workflows/ci.yml', 'name: CI\n');
  put(folder, 'LICENSE', 'example');
  put(folder, '.pramanasutra/baseline.json', '{"passed":100}\n');
  const report = scanProject(folder);
  assert.equal(report.inventory.baselinePassed, 100);
  const evidence = JSON.parse(evidenceDoc());
  assert.equal(evaluateGate(report, evidence).decision, 'REVIEW_REQUIRED');
  assert.match(evaluateGate(report, evidence).reasons.join(' '), /baseline/);
  const strict = { name: 'strict', blockOnFocusedTests: true, blockOnSkippedTests: false, blockOnTestCountDrop: true };
  assert.equal(evaluateGate(report, evidence, strict).decision, 'NO_GO');
  put(folder, '.pramanasutra/baseline.json', '{"passed":"many"}\n');
  assert.throws(() => scanProject(folder), /baseline.json/);
}));

test('an expired quarantine is a finding and a future expiry is not', () => temp((folder) => {
  put(folder, 'tests/sum.test.js', 'test("sum", () => {});\n');
  put(folder, '.pramanasutra/quarantine.json', JSON.stringify({ tests: [{ id: 'login', expires: '2099-01-01T00:00:00.000Z' }] }));
  assert.equal(scanProject(folder).findings.some((item) => item.ruleId === 'QUARANTINE_EXPIRED'), false);
  put(folder, '.pramanasutra/quarantine.json', JSON.stringify({ tests: [{ id: 'login', expires: '2020-01-01T00:00:00.000Z' }] }));
  const report = scanProject(folder);
  assert.ok(report.findings.some((item) => item.ruleId === 'QUARANTINE_EXPIRED'));
  assert.equal(evaluateGate(report).decision, 'NO_GO');
}));

test('local history flags a test that both passed and failed', () => temp((folder) => {
  put(folder, 'tests/sum.test.js', 'test("sum", () => {});\n');
  for (let i = 1; i <= 4; i += 1) put(folder, `.pramanasutra/history/run-${i}.json`, JSON.stringify({ tests: [{ name: 'login', status: 'pass' }] }));
  assert.equal(scanProject(folder).findings.some((item) => item.ruleId === 'FLAKY_TEST'), false);
  put(folder, '.pramanasutra/history/run-5.json', JSON.stringify({ tests: [{ name: 'login', status: 'fail' }] }));
  assert.ok(scanProject(folder).findings.some((item) => item.ruleId === 'FLAKY_TEST'));
}));

test('a changed source file with no same-stem test is flagged', () => temp((folder) => {
  const git = (args) => {
    const res = spawnSync('git', ['-C', folder, ...args], { encoding: 'utf8' });
    assert.equal(res.status, 0, res.stderr);
  };
  git(['init', '-b', 'main']);
  git(['config', 'user.email', 'dev@example.com']);
  git(['config', 'user.name', 'dev']);
  put(folder, 'src/widget.js', 'export const n = 1;\n');
  put(folder, 'tests/sum.test.js', 'test("sum", () => {});\n');
  put(folder, '.github/workflows/ci.yml', 'name: CI\n');
  put(folder, 'LICENSE', 'example');
  git(['add', '.']);
  git(['commit', '-m', 'base']);
  put(folder, 'src/widget.js', 'export const n = 2;\n');
  const bare = scanProject(folder, { changed: true });
  assert.ok(bare.findings.some((item) => item.ruleId === 'CHANGED_WITHOUT_TEST'));
  put(folder, 'tests/widget.test.js', 'test("widget", () => {});\n');
  const covered = scanProject(folder, { changed: true });
  assert.equal(covered.findings.some((item) => item.ruleId === 'CHANGED_WITHOUT_TEST'), false);
}));

test('nunit, xunit, rspec, pit and cargo-mutants reports become evidence counts', () => {
  const nunit = ingestText('<test-run id="2" total="4" passed="2" failed="1" skipped="1"></test-run>');
  assert.deepEqual([nunit.passed, nunit.failed, nunit.skipped, nunit.command], [2, 1, 1, 'ingest nunit']);
  const xunit = ingestText('<assemblies><assembly name="a" total="3" passed="2" failed="1" skipped="0"/><assembly name="b" total="2" passed="2" failed="0" skipped="0"/></assemblies>');
  assert.deepEqual([xunit.passed, xunit.failed, xunit.command], [4, 1, 'ingest xunit']);
  const rspec = ingestText(JSON.stringify({ summary: { example_count: 5, failure_count: 1, pending_count: 1 } }));
  assert.deepEqual([rspec.passed, rspec.failed, rspec.skipped], [3, 1, 1]);
  const pit = ingestText("<mutations><mutation detected='true' status='KILLED'/><mutation detected='false' status='SURVIVED'/><mutation detected='false' status='NO_COVERAGE'/></mutations>");
  assert.deepEqual([pit.passed, pit.failed, pit.command], [1, 2, 'ingest pit']);
  assert.equal(pit.exitCode, 1);
  const cargo = ingestText(JSON.stringify({ outcomes: [{ summary: 'Success' }, { summary: 'CaughtMutant' }, { summary: 'MissedMutant' }, { summary: 'Unviable' }] }));
  assert.deepEqual([cargo.passed, cargo.failed, cargo.command], [1, 1, 'ingest cargo-mutants']);
  assert.throws(() => ingestText('<test-run total="9999999" passed="9999999"></test-run>'), /safe non-negative integer/);
});

test('go-mutesting, pa11y and dredd reports become evidence counts', () => {
  const mutesting = ingestText('The mutation score is 0.571429 (4 passed, 3 failed, 0 duplicated, 0 skipped, total is 7)');
  assert.deepEqual([mutesting.passed, mutesting.failed, mutesting.command], [4, 3, 'ingest go-mutesting']);
  assert.throws(() => ingestText('x', 'go-mutesting'), /no mutation score/);
  const issues = ingestText(JSON.stringify([{ code: 'WCAG2AA.X', type: 'error' }, { code: 'WCAG2AA.Y', type: 'warning' }]));
  assert.deepEqual([issues.passed, issues.failed, issues.command], [0, 1, 'ingest pa11y']);
  assert.equal(ingestText('[]', 'pa11y').failed, 0);
  assert.throws(() => ingestText('{}', 'pa11y'), /JSON array/);
  const dredd = ingestText(JSON.stringify({ stats: { tests: 5, failures: 1, errors: 1, passes: 2, skipped: 1 }, tests: [] }));
  assert.deepEqual([dredd.passed, dredd.failed, dredd.skipped, dredd.command], [2, 2, 1, 'ingest dredd']);
});

test('ingest survives seeded random and mutated input without crashing', () => {
  let seed = 20261210;
  const next = (limit) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % limit;
  };
  const samples = [
    '<testsuite tests="2" failures="1"><testcase name="a"/></testsuite>',
    '<test-run total="3" passed="2" failed="1" skipped="0"></test-run>',
    "<mutations><mutation status='KILLED'/></mutations>",
    '{"summary":{"example_count":3,"failure_count":1,"pending_count":0}}',
    '{"stats":{"expected":2,"unexpected":1,"skipped":0}}',
    '[{"code":"A","type":"error"}]',
    'TAP version 13\nok 1 a\nnot ok 2 b',
    'The mutation score is 0.5 (1 passed, 1 failed, 0 duplicated, 0 skipped, total is 2)'
  ];
  const junk = ['<', '>', '"', '{', '}', '[', ']', '9999999999', '-1', 'NaN', '\u0000', '&', 'null', ',', ':'];
  for (let round = 0; round < 3000; round += 1) {
    let text = samples[next(samples.length)];
    for (let edit = next(4); edit >= 0; edit -= 1) {
      const at = next(text.length + 1);
      const op = next(3);
      if (op === 0) text = text.slice(0, at) + junk[next(junk.length)] + text.slice(at);
      else if (op === 1) text = text.slice(0, at) + text.slice(at + 1 + next(5));
      else text = text.slice(0, at);
    }
    try {
      const evidence = ingestText(text);
      for (const key of ['passed', 'failed', 'skipped']) {
        assert.ok(Number.isInteger(evidence[key]) && evidence[key] >= 0, `${key} invalid for ${JSON.stringify(text)}`);
      }
    } catch (error) {
      assert.ok(error instanceof Error, 'ingest must throw an Error');
    }
  }
});

test('playwright, cypress and k6 reports become evidence counts', () => {
  const playwright = ingestText(JSON.stringify({ stats: { expected: 3, unexpected: 1, skipped: 0 } }));
  assert.equal(playwright.failed, 1);
  assert.equal(playwright.command, 'ingest playwright');
  const cypress = ingestText(JSON.stringify({ stats: { passes: 2, failures: 0, pending: 1 }, results: [] }));
  assert.equal(cypress.passed, 2);
  assert.equal(cypress.command, 'ingest cypress');
  const breached = ingestText(JSON.stringify({ metrics: { http_req_duration: { thresholds: { 'p(95)<500': false } } }, root_group: {} }));
  assert.equal(breached.failed, 1);
  assert.equal(breached.command, 'ingest k6');
  const quiet = ingestText(JSON.stringify({ metrics: { http_req_duration: { thresholds: { 'p(95)<500': true } } }, root_group: {} }));
  assert.equal(quiet.failed, 0);
});

test('evidence schema 1.0.0 and 1.1.0 are accepted; other versions fail closed', () => {
  const base = { source: 'ci-ingested', command: 'npm test', executedAt: '2026-11-01T10:00:00Z', exitCode: 0, passed: 2, failed: 0 };
  assert.equal(validateEvidence({ ...base, schemaVersion: '1.0.0' }).schemaVersion, '1.0.0');
  assert.equal(validateEvidence({ ...base, schemaVersion: '1.1.0' }).schemaVersion, '1.1.0');
  assert.throws(() => validateEvidence({ ...base, schemaVersion: '1.2.0' }), /schemaVersion/);
});

test('evidence 1.1 optional fields validate bounds and unknown keys fail closed', () => {
  const base = { schemaVersion: '1.1.0', source: 'local-executed', command: 'npm test', executedAt: '2026-11-01T10:00:00Z', exitCode: 0, passed: 2, failed: 0 };
  const ok = validateEvidence({
    ...base,
    coverage: { linesPct: 90, branchesPct: 80, functionsPct: 70, diffPct: 85, format: 'lcov' },
    tests: [{ name: 'a', status: 'pass', durationMs: 10, retries: 0 }],
    mutation: { killed: 8, survived: 2, score: 80, survivors: [{ file: 'a.js', line: 3, mutator: 'Boolean' }] },
    sections: { performance: 92, p95: 120 },
    openapi: { added: 1, removed: 0, changed: 2 }
  });
  assert.equal(ok.coverage.linesPct, 90);
  assert.equal(ok.mutation.score, 80);
  assert.equal(ok.openapi.changed, 2);
  assert.throws(() => validateEvidence({ ...base, coverage: { linesPct: 101 } }), /coverage.linesPct/);
  assert.throws(() => validateEvidence({ ...base, coverage: { surprise: 1 } }), /unknown key/);
  assert.throws(() => validateEvidence({ ...base, tests: [{ name: 'x', status: 'maybe' }] }), /status/);
  assert.throws(() => validateEvidence({ ...base, openapi: { added: -1 } }), /openapi.added/);
  assert.throws(() => validateEvidence({ ...base, sections: { a: 'nope' } }), /finite number/);
});

test('retry masking turns pass+retries into flaky; blockOnFlakyPass fails the gate', () => {
  const base = { schemaVersion: '1.1.0', source: 'ci-ingested', command: 'npm test', executedAt: '2026-11-01T10:00:00Z', exitCode: 0, passed: 2, failed: 0 };
  const masked = validateEvidence({ ...base, tests: [{ name: 'flaky-one', status: 'pass', retries: 2, durationMs: 5 }] });
  assert.equal(masked.tests[0].status, 'flaky');
  const open = classifyEvidence(masked, { now: Date.parse('2026-11-02T00:00:00.000Z'), testFiles: 1, blockOnFlakyPass: false });
  assert.equal(open.state, 'passing');
  const blocked = classifyEvidence(masked, { now: Date.parse('2026-11-02T00:00:00.000Z'), testFiles: 1, blockOnFlakyPass: true });
  assert.equal(blocked.state, 'failing');
  assert.match(blocked.reasons.join(' '), /flaky pass/);
});

test('duration median*10 outliers make evidence inconclusive', () => {
  const evidence = validateEvidence({
    schemaVersion: '1.1.0', source: 'ci-ingested', command: 'npm test', executedAt: '2026-11-01T10:00:00Z',
    exitCode: 0, passed: 3, failed: 0,
    tests: [
      { name: 'a', status: 'pass', durationMs: 10 },
      { name: 'b', status: 'pass', durationMs: 12 },
      { name: 'c', status: 'pass', durationMs: 200 }
    ]
  });
  const result = classifyEvidence(evidence, { now: Date.parse('2026-11-02T00:00:00.000Z'), testFiles: 1 });
  assert.equal(result.state, 'inconclusive');
  assert.match(result.reasons.join(' '), /durationMs/);
});

test('coverage and mutation policy thresholds fail when evidence is below the floor', () => {
  const evidence = validateEvidence({
    schemaVersion: '1.1.0', source: 'ci-ingested', command: 'npm test', executedAt: '2026-11-01T10:00:00Z',
    exitCode: 0, passed: 4, failed: 0,
    coverage: { linesPct: 70, branchesPct: 60, diffPct: 40 },
    mutation: { killed: 5, survived: 5, score: 50 },
    sections: { performance: 40 }
  });
  const now = Date.parse('2026-11-02T00:00:00.000Z');
  assert.equal(classifyEvidence(evidence, { now, testFiles: 1, minCoverageLines: 80 }).state, 'failing');
  assert.equal(classifyEvidence(evidence, { now, testFiles: 1, minCoverageBranches: 70 }).state, 'failing');
  assert.equal(classifyEvidence(evidence, { now, testFiles: 1, minDiffCoverage: 50 }).state, 'failing');
  assert.equal(classifyEvidence(evidence, { now, testFiles: 1, minMutationScore: 75 }).state, 'failing');
  assert.equal(classifyEvidence(evidence, { now, testFiles: 1, minSections: { performance: 90 } }).state, 'failing');
  assert.equal(classifyEvidence(evidence, { now, testFiles: 1, minCoverageLines: 60, minMutationScore: 40 }).state, 'passing');
});

test('policy loads optional numeric keys fail-closed and keeps FIXED_KEYS', () => temp((folder) => {
  put(folder, 'ok.json', JSON.stringify({
    name: 'gated',
    minCoverageLines: 80,
    minCoverageBranches: 70,
    minDiffCoverage: 60,
    minMutationScore: 75,
    maxSkipAgeDays: 14,
    blockOnFlakyPass: true,
    minSections: { performance: 90 }
  }));
  const policy = loadPolicy(path.join(folder, 'ok.json'));
  assert.equal(policy.minCoverageLines, 80);
  assert.equal(policy.maxSkipAgeDays, 14);
  assert.equal(policy.blockOnFlakyPass, true);
  assert.equal(policy.minSections.performance, 90);
  put(folder, 'bad-pct.json', JSON.stringify({ minCoverageLines: 120 }));
  assert.throws(() => loadPolicy(path.join(folder, 'bad-pct.json')), /0 to 100/);
  put(folder, 'bad-age.json', JSON.stringify({ maxSkipAgeDays: 0 }));
  assert.throws(() => loadPolicy(path.join(folder, 'bad-age.json')), /positive integer/);
  put(folder, 'weak.json', JSON.stringify({ allowAutomatedDeployment: true }));
  assert.throws(() => loadPolicy(path.join(folder, 'weak.json')), /cannot be weakened/);
  put(folder, 'manual.json', JSON.stringify({ manualApprovalsRequired: false }));
  assert.throws(() => loadPolicy(path.join(folder, 'manual.json')), /cannot be weakened/);
}));

test('release-check applies coverage thresholds from policy', () => temp((folder) => {
  cleanProject(folder);
  put(folder, 'ev.json', evidenceDoc({
    schemaVersion: '1.1.0',
    coverage: { linesPct: 50, branchesPct: 50, diffPct: 50 }
  }));
  put(folder, 'policy.json', JSON.stringify({ name: 'cov', minCoverageLines: 80 }));
  const res = run(['release-check', '--path', folder, '--evidence', path.join(folder, 'ev.json'), '--policy', path.join(folder, 'policy.json'), '--no-report']);
  assert.equal(res.status, 2, res.stderr + res.stdout);
}));

test('ingest emits schemaVersion 1.1.0 and carries mutation/sections when available', () => {
  const tap = ingestText('TAP version 13\nok 1 a\nok 2 b');
  assert.equal(tap.schemaVersion, '1.1.0');
  const light = ingestText(JSON.stringify({ categories: { performance: { score: 0.9 } } }));
  assert.equal(light.schemaVersion, '1.1.0');
  assert.equal(light.sections.performance, 90);
  assert.equal(light.sections.lighthouse, 90);
  const mut = ingestText(JSON.stringify({ mutants: [{ status: 'Killed' }, { status: 'Killed' }, { status: 'Survived' }] }));
  assert.equal(mut.mutation.killed, 2);
  assert.equal(mut.mutation.survived, 1);
  assert.equal(mut.mutation.score, 66.7);
  assert.equal(mut.mutation.survivors, undefined);
});

test('lcov, cobertura and jacoco reports become coverage counts', () => {
  const lcov = ingestText('SF:a.js\nDA:1,1\nLF:4\nLH:3\nBRF:2\nBRH:1\nend_of_record\n');
  assert.equal(lcov.command, 'ingest lcov');
  assert.deepEqual([lcov.passed, lcov.failed, lcov.coverage.linesPct, lcov.coverage.branchesPct], [3, 1, 75, 50]);
  const cobertura = ingestText('<coverage lines-covered="8" lines-valid="10" branches-covered="1" branches-valid="4"/>');
  assert.equal(cobertura.command, 'ingest cobertura');
  assert.deepEqual([cobertura.passed, cobertura.failed, cobertura.coverage.linesPct], [8, 2, 80]);
  assert.throws(() => ingestText('<!DOCTYPE coverage [<!ENTITY x "y">]><coverage lines-valid="1" lines-covered="1"/>'), /document type/);
  const jacoco = ingestText('<report><counter type="LINE" missed="1" covered="1"/><counter type="LINE" missed="2" covered="8"/><counter type="BRANCH" missed="1" covered="1"/></report>');
  assert.equal(jacoco.command, 'ingest jacoco');
  assert.deepEqual([jacoco.passed, jacoco.failed, jacoco.coverage.linesPct, jacoco.coverage.branchesPct], [8, 2, 80, 50]);
});

test('stryker survivor lines and openapi-diff', () => temp((folder) => {
  const mut = ingestText(JSON.stringify({ mutants: [{ status: 'Survived', fileName: 'src/a.js', location: { start: { line: 4 } }, mutatorName: 'BooleanLiteral' }, { status: 'Killed' }] }));
  assert.equal(mut.mutation.survivors[0].file, 'src/a.js');
  assert.equal(mut.mutation.survivors[0].line, 4);
  assert.equal(mut.mutation.score, 50);
  const baseDoc = { paths: { '/a': { get: { operationId: 'a' } }, '/b': { post: { operationId: 'b' } } } };
  const headDoc = { paths: { '/a': { get: { operationId: 'a2' } }, '/c': { get: { operationId: 'c' } } } };
  put(folder, 'base.json', JSON.stringify(baseDoc));
  put(folder, 'head.json', JSON.stringify(headDoc));
  const diff = run(['openapi-diff', '--from', path.join(folder, 'base.json'), '--to', path.join(folder, 'head.json'), '--json']);
  assert.equal(diff.status, 2, diff.stderr);
  const body = JSON.parse(diff.stdout);
  assert.equal(body.removed, 1);
  assert.equal(body.added, 1);
  assert.equal(body.changed, 1);
}));

test('maxSkipAgeDays marks aged skipped evidence inconclusive', () => {
  const evidence = validateEvidence({
    schemaVersion: '1.1.0', source: 'ci-ingested', command: 'npm test', executedAt: '2026-10-01T10:00:00Z',
    exitCode: 0, passed: 5, failed: 0, skipped: 1
  });
  const aged = classifyEvidence(evidence, { now: Date.parse('2026-11-01T10:00:00Z'), testFiles: 1, maxSkipAgeDays: 14 });
  assert.equal(aged.state, 'inconclusive');
  const fresh = classifyEvidence(evidence, { now: Date.parse('2026-10-05T10:00:00Z'), testFiles: 1, maxSkipAgeDays: 14 });
  assert.equal(fresh.state, 'passing');
});

test('sarif ingest counts error results and lighthouse keeps a score section', () => {
  const clean = ingestText(JSON.stringify({ version: '2.1.0', runs: [{ results: [{ level: 'warning' }, { level: 'note' }] }] }));
  assert.equal(clean.command, 'ingest sarif');
  assert.equal(clean.failed, 0);
  assert.equal(clean.sections.sarifWarnings, 1);
  assert.equal(clean.sections.sarifErrors, 0);
  const bad = ingestText(JSON.stringify({ $schema: 'https://json.schemastore.org/sarif-2.1.0.json', version: '2.1.0', runs: [{ results: [{ level: 'error' }] }] }));
  assert.equal(bad.failed, 1);
  assert.equal(bad.exitCode, 1);
  assert.throws(() => ingestText(JSON.stringify({ version: '2.1.0' }), 'sarif'), /runs array/);
});

test('node tap reporter counts through ingest', () => temp((folder) => {
  put(folder, 'sample.test.mjs', [
    'import test from "node:test";',
    'import assert from "node:assert/strict";',
    'test("passes", () => { assert.equal(1, 1); });',
    'test("held", { skip: true }, () => {});'
  ].join('\n'));
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('NODE_CHANNEL') || key.startsWith('NODE_TEST')) delete env[key];
  }
  const ran = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'sample.test.mjs'], { cwd: folder, encoding: 'utf8', env });
  assert.equal(ran.status, 0, ran.stderr);
  const evidence = ingestText(ran.stdout || '', 'tap');
  assert.equal(evidence.passed, 1, ran.stdout);
  assert.equal(evidence.failed, 0);
  assert.equal(evidence.skipped, 1);
  const gateSource = fs.readFileSync(path.join(root, 'scripts', 'ci-gate.mjs'), 'utf8');
  assert.equal(gateSource.includes('lastCount'), false);
  assert.equal(gateSource.includes('GITHUB_WORKFLOW'), true);
}));

test('consumer action pins setup-node and allowlists commands', () => {
  const source = fs.readFileSync(path.join(root, '.github', 'actions', 'pramanasutra', 'action.yml'), 'utf8');
  assert.match(source, /actions\/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7\.2\.0/);
  assert.equal(source.includes('npm install -g'), false);
  assert.match(source, /npm install --ignore-scripts/);
  assert.match(source, /run: \| # zizmor: ignore\[adhoc-packages\]/);
  assert.match(source, /doctor\|scan\|release-check\|ingest/);
  const example = fs.readFileSync(path.join(root, 'examples', 'workflows', 'pramanasutra.yml'), 'utf8');
  assert.match(example, /shahvatsalofficial\/pramanasutra-ai\/\.github\/actions\/pramanasutra@v0\.8\.10/);
  assert.match(example, /command: doctor/);
});

test('duration p95 is a section and a supplied p95 is kept', () => {
  const derived = validateEvidence({
    schemaVersion: '1.1.0', source: 'local-executed', command: 'npm test', executedAt: '2026-12-13T00:00:00Z',
    exitCode: 0, passed: 4, failed: 0,
    tests: [
      { name: 'a', status: 'pass', durationMs: 10 },
      { name: 'b', status: 'pass', durationMs: 20 },
      { name: 'c', status: 'pass', durationMs: 30 },
      { name: 'd', status: 'pass', durationMs: 100 }
    ]
  });
  assert.equal(derived.sections.p95, 100);
  const kept = validateEvidence({
    schemaVersion: '1.1.0', source: 'local-executed', command: 'npm test', executedAt: '2026-12-13T00:00:00Z',
    exitCode: 0, passed: 1, failed: 0,
    tests: [{ name: 'a', status: 'pass', durationMs: 10 }],
    sections: { p95: 4 }
  });
  assert.equal(kept.sections.p95, 4);
});

test('smell-rules fixture hits the remaining smell rule ids', () => {
  const report = scanProject(path.join(root, 'fixtures', 'smell-rules'));
  const ids = report.findings.map((item) => item.ruleId);
  for (const ruleId of ['EMPTY_TEST_BODY', 'SLEEP_WAIT', 'NETWORK_IN_UNIT', 'SWALLOW_CATCH', 'MOCK_UNDER_TEST', 'RETRY_UNTIL_GREEN']) {
    assert.equal(ids.includes(ruleId), true, ruleId);
  }
});

test('release-check policy maxSkipAgeDays reaches SKIP_AGED', () => temp((folder) => {
  put(folder, 'tests/old.test.js', 'test.skip("old", () => { expect(1).toBe(2); });\n');
  put(folder, '.github/workflows/ci.yml', 'name: CI\n');
  put(folder, 'LICENSE', 'MIT\n');
  const git = (args, env = {}) => spawnSync('git', args, { cwd: folder, encoding: 'utf8', env: { ...process.env, ...env } });
  assert.equal(git(['init']).status, 0);
  assert.equal(git(['add', '.']).status, 0);
  const commit = git(['-c', 'user.email=test@example.com', '-c', 'user.name=test', 'commit', '-m', 'old'], {
    GIT_AUTHOR_DATE: '2020-01-01T00:00:00Z',
    GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z'
  });
  assert.equal(commit.status, 0, commit.stderr);
  put(folder, 'tight.json', JSON.stringify({ name: 'tight', maxSkipAgeDays: 1 }));
  put(folder, 'wide.json', JSON.stringify({ name: 'wide', maxSkipAgeDays: 3650 }));
  const tight = run(['release-check', '--path', folder, '--policy', path.join(folder, 'tight.json'), '--json']);
  const wide = run(['release-check', '--path', folder, '--policy', path.join(folder, 'wide.json'), '--json']);
  assert.equal(tight.status === 0 || tight.stdout.includes('SKIP_AGED'), true, tight.stderr);
  assert.equal(JSON.parse(tight.stdout).findings.some((item) => item.ruleId === 'SKIP_AGED'), true, tight.stdout);
  assert.equal(JSON.parse(wide.stdout).findings.some((item) => item.ruleId === 'SKIP_AGED'), false, wide.stdout);
}));

test('scorecard floor rejects a drop and keeps the measured 6.7', () => {
  assert.equal(scoreAllows(6.7, 6.7), true);
  assert.equal(scoreAllows(6.8, 6.7), true);
  assert.equal(scoreAllows(6.6, 6.7), false);
  assert.equal(badgeAllows('passing', 'passing'), true);
  assert.equal(badgeAllows('silver', 'passing'), true);
  assert.equal(badgeAllows('in_progress', 'passing'), false);
  const floor = JSON.parse(fs.readFileSync(path.join(root, 'documents', 'pramanasutra', 'proof', 'scorecard-floor.json'), 'utf8'));
  assert.equal(floor.score, 6.7);
  assert.equal(floor.badgeLevel, 'passing');
  assert.equal(floor.badgePercentage, 100);
  const docker = fs.readFileSync(path.join(root, 'packaging', 'Dockerfile'), 'utf8');
  assert.match(docker, /node:24\.15\.0-bookworm-slim@sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d/);
});

test('README FAQ repeats faq.json word for word', () => {
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  const items = JSON.parse(fs.readFileSync(path.join(root, 'packages', 'cli', 'faq.json'), 'utf8'));
  for (const item of items) {
    assert.ok(!/[|\\]/.test(item.q + item.a), 'faq text must not contain a pipe or backslash: ' + item.q);
    assert.ok(readme.includes('| ' + item.q + ' | ' + item.a + ' |'), 'README lacks: ' + item.q);
  }
});

test('playground matches the three gate outcomes', () => {
  const inventory = { testFiles: ['a.test.js'], ciWorkflows: ['.github/workflows/ci.yml'], partial: false, head: 'abc' };
  const policy = { ...DEFAULT_POLICY, requireLicense: false };
  const clean = { findings: [], inventory };
  const now = Date.parse('2026-12-16T12:00:00Z');
  const evidence = { schemaVersion: '1.0.0', source: 'local-executed', command: 'npm test', executedAt: '2026-12-16T10:00:00Z', exitCode: 0, passed: 1, failed: 0 };
  const blocked = evaluateGate({ ...clean, findings: [{ severity: 'high', ruleId: 'X' }] }, null, policy, { now });
  assert.equal(blocked.decision, 'NO_GO');
  assert.equal(playgroundDecision({ blocking: 1, evidence: 'missing' }).decision, blocked.decision);
  const review = evaluateGate(clean, null, policy, { now });
  assert.equal(review.decision, 'REVIEW_REQUIRED', review.reasons.join(' | '));
  assert.equal(playgroundDecision({ blocking: 0, evidence: 'missing' }).decision, review.decision);
  const ready = evaluateGate(clean, evidence, policy, { now });
  assert.equal(ready.decision, 'READY_FOR_HUMAN_APPROVAL', ready.reasons.join(' | '));
  assert.equal(playgroundDecision({ blocking: 0, evidence: 'passing' }).decision, ready.decision);
  const failing = evaluateGate(clean, { ...evidence, failed: 1, exitCode: 1 }, policy, { now });
  assert.equal(failing.decision, 'NO_GO', failing.reasons.join(' | '));
  assert.equal(playgroundDecision({ blocking: 0, evidence: 'failing' }).decision, failing.decision);
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8').split(/\r?\n/);
  assert.ok(readme.length <= 160, String(readme.length));
  assert.ok(readme.some((line) => line.includes('Version 0.8.11')));
  const page = fs.readFileSync(path.join(root, 'docs', 'playground.html'), 'utf8');
  assert.match(page, /function playgroundDecision/);
  assert.equal(page.includes('<script src='), false);
});

test('faq stays short and anonymize hashes report paths', () => temp((folder) => {
  const faq = run(['faq']);
  assert.equal(faq.status, 0, faq.stderr);
  const plain = spawnSync(process.execPath, [cli, 'version'], { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(plain.stdout.includes('A person decides'), false);
  assert.match(faq.stdout, /Does it run my tests\?/);
  const items = JSON.parse(fs.readFileSync(path.join(root, 'packages', 'cli', 'faq.json'), 'utf8'));
  for (const item of items) {
    for (const sentence of item.a.split(/(?<=[.!?])\s+/)) {
      const words = sentence.trim().split(/\s+/).filter(Boolean);
      assert.ok(words.length <= 20, sentence);
    }
  }
  put(folder, 'tests/alpha.test.js', 'test.only("focused", () => {});\n');
  const res = run(['scan', '--path', folder, '--anonymize', '--json', '--no-report']);
  assert.equal(res.status, 2, res.stderr);
  const report = JSON.parse(res.stdout);
  assert.equal(report.anonymized, true);
  assert.match(report.findings[0].evidence.path, /^path:[0-9a-f]{12}$/);
  const page = html(report);
  assert.match(page, /default-src 'none'/);
  assert.equal(page.includes('<script'), false);
  assert.match(page, /data:image\/svg\+xml/);
  assert.match(page, /Findings by folder/);
}));

test('evidence schema file names the 1.1 contract', () => {
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'schemas', 'evidence-1.1.0.schema.json'), 'utf8'));
  assert.equal(schema.$id, 'https://pramanasutra.dev/schema/evidence-1.1.0.json');
  for (const key of ['schemaVersion', 'source', 'command', 'executedAt', 'exitCode', 'passed', 'failed']) {
    assert.equal(schema.required.includes(key), true, key);
  }
  assert.deepEqual(schema.properties.schemaVersion.enum, ['1.0.0', '1.1.0']);
});

