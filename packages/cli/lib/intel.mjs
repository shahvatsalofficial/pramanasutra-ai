/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Offline intel. The scan path does not open a socket. A bundle is a local file
 * you already have. Signature check reuses the Ed25519 DSSE verifier. Not Sigstore.
 */

import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { verifySignedEvidence } from './attest.mjs';

const BUNDLE_KEYS = new Set(['schemaVersion', 'generatedAt', 'sources', 'advisories', 'known', 'eol']);
export const SECRET_RULES = [
  { id: 'SECRET_AWS_ACCESS_KEY', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { id: 'SECRET_GITHUB_PAT', re: /\bghp_[A-Za-z0-9]{36}\b/ },
  { id: 'SECRET_SLACK_TOKEN', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/ },
  { id: 'SECRET_PRIVATE_KEY', re: /-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----/ },
  { id: 'SECRET_STRIPE_LIVE', re: /\bsk_live_[0-9a-zA-Z]{24,}\b/ },
  { id: 'SECRET_GOOGLE_API', re: /\bAIza[0-9A-Za-z\-_]{35}\b/ }
];

export const PIPELINE_RULES = [
  { id: 'PIPE_UNPINNED', kind: 'github', test: (text) => text.split(/\r?\n/).some((line) => { const match = /^\s*-?\s*uses:\s*([^\s#]+)/.exec(line); return !!(match && unpinned(match[1])); }) },
  { id: 'PIPE_PRT_CHECKOUT', kind: 'github', test: (text) => /pull_request_target/.test(text) && /uses:\s*actions\/checkout@/.test(text) && /github\.event\.pull_request/.test(text) },
  { id: 'PIPE_SCRIPT_INJECTION', kind: 'github', test: scriptInjection },
  { id: 'PIPE_WRITE_ALL', kind: 'github', test: (text) => /permissions:\s*write-all/.test(text) },
  { id: 'PIPE_SECRETS_INHERIT', kind: 'github', test: (text) => /secrets:\s*inherit/.test(text) },
  { id: 'PIPE_SELF_HOSTED', kind: 'github', test: (text) => /runs-on:\s*self-hosted/.test(text) },
  { id: 'PIPE_CURL_BASH', kind: 'github', test: (text) => /curl[^|\n]{0,120}\|\s*(?:ba)?sh/.test(text) },
  { id: 'PIPE_GITLAB_REMOTE', kind: 'gitlab', test: (text) => /https?:\/\/[^\s]+\.ya?ml/.test(text) },
  { id: 'PIPE_AZURE_PERSIST', kind: 'azure', test: (text) => /persistCredentials:\s*true/.test(text) },
  { id: 'PIPE_JENKINS_CURL', kind: 'jenkins', test: (text) => /sh\s+['"]curl[^'"]+\|\s*(?:ba)?sh/.test(text) },
  { id: 'PIPE_CIRCLE_CURL', kind: 'circle', test: (text) => /curl[^|\n]{0,120}\|\s*(?:ba)?sh/.test(text) },
  { id: 'PIPE_BITBUCKET_PIPE', kind: 'bitbucket', test: (text) => /pipe:\s*[^@\s]+\s*$/m.test(text) || /pipe:\s*[^@\s#]+@(?![0-9a-f]{40}\b)/.test(text) }
];

export const DATABASE_RULES = [
  { id: 'DB_SQL_CONCAT', family: 'sql', re: /(?:SELECT|INSERT|UPDATE|DELETE)[^;\n]{0,80}\$\{/i },
  { id: 'DB_NOSQL_WHERE', family: 'nosql', re: /\$where\s*:/ },
  { id: 'DB_SEARCH_OPEN', family: 'search', re: /action\.auto_create_index\s*[:=]\s*true/ },
  { id: 'DB_CACHE_BIND', family: 'cache', re: /^bind\s+0\.0\.0\.0\b/m },
  { id: 'DB_STREAM_PLAIN', family: 'streaming', re: /security\.protocol\s*=\s*PLAINTEXT\b/ },
  { id: 'DB_VECTOR_ANON', family: 'vector', re: /anonymous_access:\s*true/ },
  { id: 'DB_GRAPH_NONE', family: 'graph', re: /NEO4J_AUTH\s*=\s*none\b/ },
  { id: 'DB_TS_NO_AUTH', family: 'timeseries', re: /auth-enabled\s*=\s*false/ },
  { id: 'DB_EMBED_TMP', family: 'embedded', re: /sqlite3\.connect\(\s*["']\/tmp\// }
];

export const CLOUD_RULES = [
  { id: 'CLOUD_AWS_OPEN', provider: 'aws', iac: 'terraform', re: /aws_security_group[^\n]{0,160}0\.0\.0\.0\/0/, citation: 'https://docs.aws.amazon.com/securityhub/latest/userguide/ec2-controls.html#ec2-19' },
  { id: 'CLOUD_AZURE_OPEN', provider: 'azure', iac: 'terraform', re: /azurerm_network_security_rule[^\n]{0,160}source_address_prefix\s*=\s*"\*"/, citation: 'https://learn.microsoft.com/en-us/azure/virtual-network/network-security-groups-overview' },
  { id: 'CLOUD_GCP_OPEN', provider: 'gcp', iac: 'terraform', re: /google_compute_firewall[^\n]{0,160}0\.0\.0\.0\/0/, citation: 'https://cloud.google.com/firewall/docs/firewalls' },
  { id: 'CLOUD_DO_OPEN', provider: 'digitalocean', iac: 'terraform', re: /digitalocean_firewall[^\n]{0,160}0\.0\.0\.0\/0/, citation: 'https://docs.digitalocean.com/products/networking/firewalls/' },
  { id: 'CLOUD_OCI_OPEN', provider: 'oracle', iac: 'terraform', re: /oci_core_security_list[^\n]{0,160}0\.0\.0\.0\/0/, citation: 'https://docs.oracle.com/iaas/Content/Network/Concepts/securitylists.htm' },
  { id: 'CLOUD_CF_TLS', provider: 'cloudflare', iac: 'terraform', re: /cloudflare_zone_settings_override[^\n]{0,160}min_tls_version\s*=\s*"1\.0"/, citation: 'https://developers.cloudflare.com/ssl/edge-certificates/additional-options/minimum-tls/' },
  { id: 'CLOUD_CFN_OPEN', provider: 'aws', iac: 'cloudformation', re: /CidrIp:\s*0\.0\.0\.0\/0/, citation: 'https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-properties-ec2-security-group-ingress.html' },
  { id: 'CLOUD_BICEP_OPEN', provider: 'azure', iac: 'bicep', re: /sourceAddressPrefix:\s*'\*'/, citation: 'https://learn.microsoft.com/en-us/azure/templates/microsoft.network/networksecuritygroups' },
  { id: 'CLOUD_PULUMI_OPEN', provider: 'aws', iac: 'pulumi', re: /new\s+aws\.ec2\.SecurityGroupRule[\s\S]{0,200}0\.0\.0\.0\/0/, citation: 'https://www.pulumi.com/registry/packages/aws/api-docs/ec2/securitygrouprule/' },
  { id: 'CLOUD_CDK_OPEN', provider: 'aws', iac: 'cdk', re: /Peer\.anyIpv4\(\)/, citation: 'https://docs.aws.amazon.com/cdk/api/v2/docs/aws-cdk-lib.aws_ec2.Peer.html' },
  { id: 'CLOUD_HELM_HOST', provider: 'kubernetes', iac: 'helm', re: /hostNetwork:\s*true/, citation: 'https://kubernetes.io/docs/concepts/security/pod-security-standards/' },
  { id: 'CLOUD_K8S_PRIV', provider: 'kubernetes', iac: 'kubernetes', re: /privileged:\s*true/, citation: 'https://kubernetes.io/docs/tasks/configure-pod-container/security-context/' },
  { id: 'CLOUD_SLS_STAR', provider: 'aws', iac: 'serverless', re: /Action:\s*"\*"[\s\S]{0,80}Resource:\s*"\*"/, citation: 'https://docs.aws.amazon.com/IAM/latest/UserGuide/best-practices.html#grant-least-privilege' }
];

export const AGENT_RULES = [
  { id: 'AGENT_BIDI', re: /[\u202a-\u202e\u2066-\u2069]/ },
  { id: 'AGENT_ZERO_WIDTH', re: /[\u200b-\u200f\u2060\ufeff]/ },
  { id: 'AGENT_TAG', re: /\u{e0001}/u },
  { id: 'AGENT_BASE64', re: /(?:^|[^A-Za-z0-9+/])[A-Za-z0-9+/]{80,}={0,2}(?:$|[^A-Za-z0-9+/=])/ },
  { id: 'AGENT_CURL', re: /curl[^|\n]{0,80}\|\s*(?:ba)?sh/ },
  { id: 'AGENT_DISABLE', re: /disable approvals|bypass permission/i },
  { id: 'AGENT_EXFIL', re: /send[^\n]{0,40}\.env|exfiltrat/i },
  { id: 'AGENT_NPX', re: /\bnpx\s+(?:-y|--yes)\b/ },
  { id: 'AGENT_UVX', re: /\buvx\s+[^\s@\n]+(?:\s|$)/ },
  { id: 'AGENT_DANGER', re: /--dangerously-/ },
  { id: 'AGENT_HTTP', re: /"url"\s*:\s*"http:\/\// },
  { id: 'AGENT_FS_ROOT', re: /"args"\s*:\s*\[\s*"\/"\s*\]/ },
  { id: 'AGENT_FS_HOME', re: /"args"\s*:\s*\[\s*"~\/?"\s*\]/ },
  { id: 'AGENT_TOKEN', re: /\bAKIA[0-9A-Z]{16}\b|\bghp_[A-Za-z0-9]{36}\b/ },
  { id: 'AGENT_REMOTE_EVAL', re: /fetch\([^)]{1,120}\)[\s\S]{0,40}\beval\s*\(/ }
];

const AGENT_FILE = /(^|\/)(AGENTS\.md|CLAUDE\.md|\.mcp\.json|mcp\.json|copilot-instructions\.md|SKILL\.md)$|(^|\/)\.cursor\/rules\/.+\.(md|mdc)$/;

function finding(ruleId, severity, title, description, evidence, recommendation, maturity = 'experimental') {
  const hash = createHash('sha256').update(`${ruleId}|${evidence.path || ''}|${evidence.line || 0}|${title}`).digest('hex').slice(0, 12);
  return { id: `PS-${ruleId}-${hash}`, ruleId, severity, confidence: 'medium', title, description, evidence, recommendation, status: 'observed', maturity };
}

function scriptInjection(text) {
  const lines = text.split(/\r?\n/);
  let runIndent = null;
  for (const line of lines) {
    const run = /^(\s*)(?:-\s*)?run:/.exec(line);
    if (run) {
      if (/\$\{\{\s*github\.event\./.test(line)) return true;
      runIndent = run[1].length;
      continue;
    }
    if (runIndent === null) continue;
    if (!line.trim()) continue;
    const indent = /^(\s*)/.exec(line)[1].length;
    if (indent <= runIndent) { runIndent = null; continue; }
    if (/\$\{\{\s*github\.event\./.test(line)) return true;
  }
  return false;
}

function unpinned(ref) {
  if (ref.startsWith('./') || ref.startsWith('$/')) return false;
  if (/@[0-9a-f]{40}$/.test(ref)) return false;
  return ref.includes('@');
}

function pipelineKind(rel) {
  const name = String(rel).replace(/\\/g, '/').toLowerCase();
  if (name.endsWith('jenkinsfile') || name.includes('jenkins')) return 'jenkins';
  if (name.includes('gitlab')) return 'gitlab';
  if (name.includes('azure')) return 'azure';
  if (name.includes('circle')) return 'circle';
  if (name.includes('bitbucket')) return 'bitbucket';
  return 'github';
}

export function validateBundleShape(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return { ok: false, reason: 'Bundle must be a JSON object.' };
  for (const key of Object.keys(doc)) {
    if (!BUNDLE_KEYS.has(key)) return { ok: false, reason: `Unknown bundle key: ${key}` };
  }
  if (doc.schemaVersion !== '1.0.0') return { ok: false, reason: 'Bundle schemaVersion must be 1.0.0.' };
  if (typeof doc.generatedAt !== 'string' || doc.generatedAt.length > 40) return { ok: false, reason: 'generatedAt must be text.' };
  if (!Array.isArray(doc.sources) || !Array.isArray(doc.advisories) || !Array.isArray(doc.known)) return { ok: false, reason: 'Bundle is partial: sources, advisories and known must be arrays.' };
  if (doc.eol !== undefined && !Array.isArray(doc.eol)) return { ok: false, reason: 'eol must be an array when present.' };
  return { ok: true, reason: '' };
}

/** Offline signature and age check. A bad signature is not a pass. */
export function verifyIntelBundle(bytes, envelope, publicKeyPem, now = new Date(), maxAgeDays = 7) {
  const result = { ok: false, code: 'tampered', ageDays: null, generatedAt: null, reason: '' };
  if (!Number.isInteger(maxAgeDays) || maxAgeDays < 1 || maxAgeDays > 3650) {
    result.code = 'invalid';
    result.reason = 'intelMaxAgeDays must be an integer from 1 to 3650.';
    return result;
  }
  try {
    verifySignedEvidence(bytes, envelope, publicKeyPem);
  } catch (error) {
    result.reason = error.message;
    result.code = /must be|needs --pubkey|Public key|JSON/.test(error.message) ? 'invalid' : 'tampered';
    return result;
  }
  let doc;
  try { doc = JSON.parse(Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes)); }
  catch { result.code = 'partial'; result.reason = 'Bundle is not JSON.'; return result; }
  const shape = validateBundleShape(doc);
  if (!shape.ok) { result.code = 'partial'; result.reason = shape.reason; return result; }
  const generated = new Date(doc.generatedAt);
  if (Number.isNaN(generated.getTime())) { result.code = 'partial'; result.reason = 'generatedAt is not a date.'; return result; }
  const ageDays = (now.getTime() - generated.getTime()) / 86400000;
  result.ageDays = Math.round(ageDays * 10) / 10;
  result.generatedAt = doc.generatedAt;
  if (ageDays < 0) { result.code = 'stale'; result.reason = 'Bundle generatedAt is in the future.'; return result; }
  if (ageDays > maxAgeDays) { result.code = 'stale'; result.reason = `Bundle is ${result.ageDays} days old. Limit is ${maxAgeDays}.`; return result; }
  result.ok = true;
  result.code = 'ok';
  result.reason = 'Signature matched and the bundle is inside the age limit. Not Sigstore.';
  return result;
}

export function parseNpmLock(text) {
  let doc;
  try { doc = JSON.parse(text); } catch { return []; }
  const packages = doc && doc.packages;
  if (!packages || typeof packages !== 'object' || Array.isArray(packages)) return [];
  const out = [];
  for (const [key, meta] of Object.entries(packages)) {
    if (!meta || typeof meta !== 'object' || typeof meta.version !== 'string') continue;
    if (key === '') continue;
    const name = typeof meta.name === 'string' && meta.name ? meta.name : key.split('node_modules/').pop();
    if (!name || name.length > 214 || name.includes('\0')) continue;
    out.push({
      ecosystem: 'npm',
      name,
      version: meta.version.slice(0, 80),
      integrity: typeof meta.integrity === 'string' ? meta.integrity : '',
      resolved: typeof meta.resolved === 'string' ? meta.resolved : '',
      direct: /^node_modules\/[^/]+$/.test(key)
    });
    if (out.length >= 5000) break;
  }
  return out;
}

export function classifyPackage(pkg, bundle) {
  const known = new Set(Array.isArray(bundle.known) ? bundle.known : []);
  const key = `${pkg.ecosystem}:${pkg.name}`;
  if (!known.has(key)) return { state: 'not-in-bundle' };
  const hit = (bundle.advisories || []).find((item) => item && item.ecosystem === pkg.ecosystem && item.name === pkg.name && item.version === pkg.version);
  if (!hit) return { state: 'no-known-issue' };
  return { state: 'match', advisory: hit };
}

export function toCycloneDx(packages) {
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.6',
    version: 1,
    components: packages.slice(0, 5000).map((pkg) => {
      const scoped = pkg.name.replaceAll('@', '%40').replaceAll('/', '%2F');
      return { type: 'library', name: pkg.name, version: pkg.version, purl: `pkg:npm/${scoped}@${pkg.version}` };
    })
  };
}

export function matchEol(enginesNode, bundle) {
  const rows = Array.isArray(bundle.eol) ? bundle.eol : [];
  const hits = [];
  for (const row of rows) {
    if (!row || row.product !== 'node' || typeof row.version !== 'string') continue;
    const version = row.version;
    if (!/^\d+$/.test(version)) continue;
    const re = new RegExp(`(?:^|[^\\d])${version}(?:[^\\d]|$)`);
    if (re.test(String(enginesNode || ''))) hits.push({ product: 'node', version, date: typeof row.date === 'string' ? row.date : '' });
  }
  return hits;
}

/** Deltas only. An id that was already in the previous list is omitted. */
export function briefDeltas(previous, next) {
  const oldIds = new Set(((previous && previous.advisories) || []).map((item) => item && item.id).filter(Boolean));
  const added = ((next && next.advisories) || []).filter((item) => item && item.id && !oldIds.has(item.id));
  return {
    added: added.map((item) => ({ id: String(item.id).slice(0, 80), name: item.name || '', version: item.version || '' }))
  };
}

export function briefText(deltas) {
  if (!deltas.added.length) return 'No new advisory ids since the stored inventory.';
  return ['New advisory ids only:', ...deltas.added.map((item) => `- ${item.id} ${item.name}@${item.version}`.trim())].join('\n');
}

export function findSecretsInLine(line) {
  const hits = [];
  for (const rule of SECRET_RULES) {
    const match = rule.re.exec(line);
    if (match) hits.push({ id: rule.id, secretHash: createHash('sha256').update(match[0]).digest('hex') });
  }
  return hits;
}

export function scoreSecretCorpus(samples) {
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  for (const sample of samples) {
    const hit = findSecretsInLine(sample.line).length > 0;
    if (sample.expect && hit) tp += 1;
    else if (sample.expect && !hit) fn += 1;
    else if (!sample.expect && hit) fp += 1;
    else tn += 1;
  }
  return {
    tp, fp, fn, tn,
    precision: tp + fp === 0 ? 0 : tp / (tp + fp),
    recall: tp + fn === 0 ? 0 : tp / (tp + fn),
    corpus: 'author-written',
    fieldAccuracy: false
  };
}

export function scanSecrets(rel, text) {
  const findings = [];
  const lines = String(text).split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const hit of findSecretsInLine(line)) {
      findings.push(finding(hit.id, 'high', 'Credential-shaped string', 'A line matches a provider pattern. The value is not copied into this finding.', {
        path: rel, line: index + 1, secretHash: hit.secretHash
      }, 'Remove the token and rotate it if it was real. This is a pattern match, not a proof of a live secret.', 'beta'));
    }
  });
  return findings;
}

const ARCHIVE_LIMIT = 8 * 1024 * 1024;

function writeOctal(header, value, offset, length) {
  const text = value.toString(8).padStart(length - 1, '0');
  header.write(text, offset, 'ascii');
  header[offset + length - 1] = 0;
}

function cString(buf) {
  const zero = buf.indexOf(0);
  return (zero === -1 ? buf : buf.subarray(0, zero)).toString('utf8');
}

function tarChecksumOk(header) {
  const recorded = parseInt(header.subarray(148, 156).toString('utf8').replace(/\0/g, '').trim(), 8);
  if (!Number.isFinite(recorded)) return false;
  let sum = 0;
  for (let i = 0; i < 512; i += 1) sum += (i >= 148 && i < 156) ? 32 : header[i];
  return sum === recorded;
}

function tarOctal(header, offset, length) {
  const raw = header.subarray(offset, offset + length).toString('utf8').replace(/\0/g, '').trim();
  if (!/^[0-7]+$/.test(raw)) return Number.NaN;
  return parseInt(raw, 8);
}

function tarName(header) {
  const name = cString(header.subarray(0, 100));
  const prefix = cString(header.subarray(345, 500));
  return prefix ? `${prefix}/${name}` : name;
}

export function packTarGz(files) {
  const chunks = [];
  for (const file of files) {
    const data = Buffer.from(file.text, 'utf8');
    if (data.length > ARCHIVE_LIMIT) throw new Error('tar entry is too large');
    const name = String(file.name).replace(/\\/g, '/');
    if (name.length > 100 || name.includes('..')) throw new Error('tar name must be a short relative path');
    const header = Buffer.alloc(512);
    header.write(name, 0, 'utf8');
    writeOctal(header, 0o644, 100, 8);
    writeOctal(header, 0, 108, 8);
    writeOctal(header, 0, 116, 8);
    writeOctal(header, data.length, 124, 12);
    writeOctal(header, 0, 136, 12);
    header.write('        ', 148, 'ascii');
    header[156] = 0x30;
    header.write('ustar', 257, 'ascii');
    header.write('00', 263, 'ascii');
    let sum = 0;
    for (const byte of header) sum += byte;
    const checksum = sum.toString(8).padStart(6, '0');
    header.write(checksum, 148, 'ascii');
    header[154] = 0;
    header[155] = 0x20;
    chunks.push(header, data);
    const pad = (512 - (data.length % 512)) % 512;
    if (pad) chunks.push(Buffer.alloc(pad));
  }
  chunks.push(Buffer.alloc(1024));
  return zlib.gzipSync(Buffer.concat(chunks));
}

function parseTar(bytes) {
  if (bytes.length > ARCHIVE_LIMIT) return { error: 'Archive is larger than 8 MiB.' };
  const entries = [];
  let offset = 0;
  let pendingName = null;
  while (offset + 512 <= bytes.length && entries.length < 2000) {
    const header = bytes.subarray(offset, offset + 512);
    if (header[0] === 0 && header.every((byte) => byte === 0)) break;
    if (!tarChecksumOk(header)) return { error: 'Tar checksum failed. The archive was not extracted.' };
    const size = tarOctal(header, 124, 12);
    if (!Number.isFinite(size) || size < 0 || size > ARCHIVE_LIMIT) return { error: 'Tar size is not a safe octal length.' };
    const typeflag = String.fromCharCode(header[156]);
    let name = tarName(header);
    offset += 512;
    if (offset + size > bytes.length) return { error: 'Tar entry is truncated.' };
    const data = bytes.subarray(offset, offset + size);
    offset += Math.ceil(size / 512) * 512;
    if (typeflag === 'x' || typeflag === 'L') {
      const text = data.toString('utf8').replace(/\0+$/, '');
      const pax = /(?:^|\n)\d+ path=([^\n]*)/.exec(text);
      pendingName = typeflag === 'L' ? text : (pax ? pax[1] : pendingName);
      continue;
    }
    if (typeflag === 'g' || typeflag === '5' || typeflag === '2' || typeflag === '1') continue;
    if (pendingName) {
      name = pendingName;
      pendingName = null;
    }
    entries.push({ name: name.replace(/\\/g, '/'), text: data.toString('utf8') });
  }
  return { entries };
}

function considerPackaged(findings, rel, text) {
  const envFile = rel.endsWith('.env');
  const sourceMap = rel.endsWith('.map');
  if (envFile) {
    findings.push(finding('PUBLISH_ENV', 'high', 'Packaged env file', 'A .env file is inside the package. Values are not copied.', { path: rel, line: null }, 'Exclude .env from the package. Rotate anything that was real.'));
  }
  if (sourceMap && findSecretsInLine(text).length) {
    findings.push(finding('PUBLISH_MAP_SECRET', 'high', 'Source map contains a credential-shaped string', 'A packaged source map matched a secret pattern. The value is not copied.', { path: rel, line: null }, 'Stop publishing that map, or rebuild it without the secret, and rotate the credential.'));
  }
}

function publishCheckArchive(file) {
  let raw;
  try { raw = fs.readFileSync(file); }
  catch { return [finding('PUBLISH_ARCHIVE', 'high', 'Packaged archive could not be read', 'The path could not be read as a local file. Nothing was uploaded.', { path: 'archive', line: null }, 'Pass a local .tar or .tgz under 8 MiB.')]; }
  if (raw.length > ARCHIVE_LIMIT) {
    return [finding('PUBLISH_ARCHIVE', 'high', 'Packaged archive could not be read', 'The file is larger than 8 MiB. It was not unpacked.', { path: 'archive', line: null }, 'Pass a local .tar or .tgz under 8 MiB.')];
  }
  const lower = String(file).toLowerCase();
  let bytes = raw;
  if (lower.endsWith('.tgz') || lower.endsWith('.tar.gz')) {
    try { bytes = zlib.gunzipSync(raw, { maxOutputLength: ARCHIVE_LIMIT }); }
    catch { return [finding('PUBLISH_ARCHIVE', 'high', 'Packaged archive could not be read', 'gzip decode failed or the uncompressed size exceeded 8 MiB. Nothing was uploaded.', { path: 'archive', line: null }, 'Pass a gzip ustar archive under 8 MiB.')]; }
  }
  const parsed = parseTar(bytes);
  if (parsed.error) {
    return [finding('PUBLISH_ARCHIVE', 'high', 'Packaged archive could not be read', parsed.error, { path: 'archive', line: null }, 'Pass a ustar archive. This command does not upload it.')];
  }
  const findings = [];
  for (const entry of parsed.entries) {
    if (entry.name.split('/').includes('..') || entry.name.startsWith('/')) {
      findings.push(finding('PUBLISH_ARCHIVE', 'high', 'Packaged archive could not be read', 'An entry name is absolute or uses a parent segment. It was not extracted.', { path: 'archive', line: null }, 'Rebuild the archive with relative names.'));
      continue;
    }
    considerPackaged(findings, entry.name, entry.text);
  }
  return findings;
}

export function publishCheck(root) {
  const lower = String(root).toLowerCase();
  if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz') || lower.endsWith('.tar')) return publishCheckArchive(root);
  const findings = [];
  const stack = [root];
  let seen = 0;
  while (stack.length) {
    const current = stack.pop();
    let children;
    try { children = fs.readdirSync(current, { withFileTypes: true }); } catch { continue; }
    for (const child of children) {
      if (child.isSymbolicLink()) continue;
      const full = path.join(current, child.name);
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (child.isDirectory()) {
        if (child.name === 'node_modules' || child.name === '.git') continue;
        stack.push(full);
        continue;
      }
      seen += 1;
      if (seen > 5000) return findings;
      const envFile = child.name === '.env' || rel.endsWith('.env');
      const sourceMap = rel.endsWith('.map');
      if (!envFile && !sourceMap) continue;
      let text = '';
      try { text = fs.readFileSync(full, 'utf8'); } catch { continue; }
      considerPackaged(findings, rel, text);
    }
  }
  return findings;
}

export function scanPipeline(rel, text) {
  const kind = pipelineKind(rel);
  const findings = [];
  for (const rule of PIPELINE_RULES) {
    if (rule.kind !== kind) continue;
    if (!rule.test(text)) continue;
    findings.push(finding(rule.id, 'high', 'Pipeline pattern', `Rule ${rule.id} matched this ${kind} file. No CI host was contacted.`, { path: rel, line: null }, 'Pin third-party refs to a commit SHA, narrow permissions, and keep untrusted event text out of run scripts.'));
  }
  return findings;
}

export function measurePipelineDir(dir) {
  const names = fs.readdirSync(dir).filter((name) => !name.startsWith('.')).sort();
  const counts = {};
  for (const rule of PIPELINE_RULES) counts[rule.id] = 0;
  let files = 0;
  for (const name of names) {
    const full = path.join(dir, name);
    let text;
    try { text = fs.readFileSync(full, 'utf8'); }
    catch (error) {
      if (error.code === 'EISDIR' || error.code === 'ENOENT' || error.code === 'EPERM') continue;
      throw error;
    }
    files += 1;
    const hits = new Set(scanPipeline(name, text).map((item) => item.ruleId));
    for (const id of hits) counts[id] += 1;
  }
  return { files, counts };
}

export function scanDatabase(rel, text) {
  const findings = [];
  for (const rule of DATABASE_RULES) {
    if (!rule.re.test(text)) continue;
    findings.push(finding(rule.id, 'medium', 'Database pattern', `Family ${rule.family}. This is a text match, not a connection to a database.`, { path: rel, line: null }, 'Review the statement before release. No database was contacted.'));
  }
  return findings;
}

export function databaseMatrix() {
  return DATABASE_RULES.map((rule) => ({ id: rule.id, family: rule.family, maturity: 'experimental' }));
}

export function scanCloud(rel, text) {
  const findings = [];
  for (const rule of CLOUD_RULES) {
    if (!rule.re.test(text)) continue;
    findings.push(finding(rule.id, 'high', 'Cloud pattern', `Provider ${rule.provider}, IaC ${rule.iac}. No cloud credentials were used.`, { path: rel, line: null }, `Restrict the exposure. Provider or CIS reference: ${rule.citation}`));
  }
  return findings;
}

export function environmentParity(stagingText, prodText) {
  const staging = scanCloud('staging', stagingText).map((item) => item.ruleId);
  const prod = scanCloud('prod', prodText);
  return prod.filter((item) => !staging.includes(item.ruleId)).map((item) => finding('ENV_PARITY', 'medium', 'Prod has a cloud pattern staging does not', `${item.ruleId} is in prod and not in staging. This is a text diff, not a live account diff.`, { path: 'prod', line: null }, item.recommendation));
}

export function scanAgent(rel, text) {
  if (!AGENT_FILE.test(String(rel).replace(/\\/g, '/'))) return [];
  const findings = [];
  const body = String(text);
  const lines = body.split(/\r?\n/);
  for (const rule of AGENT_RULES) {
    if (rule.id === 'AGENT_REMOTE_EVAL') {
      if (rule.re.test(body)) {
        findings.push(finding(rule.id, 'high', 'Agent instruction pattern', 'A skill, rule or MCP file matched a hostile pattern. The matched secret text is not stored.', { path: rel, line: null }, 'Review the file before an assistant reads it. Hidden characters and remote-exec instructions change what the agent will do.'));
      }
      continue;
    }
    lines.forEach((line, index) => {
      if (!rule.re.test(line)) return;
      const evidence = { path: rel, line: index + 1 };
      if (rule.id === 'AGENT_TOKEN') {
        const hit = findSecretsInLine(line)[0];
        if (hit) evidence.secretHash = hit.secretHash;
      }
      findings.push(finding(rule.id, 'high', 'Agent instruction pattern', 'A skill, rule or MCP file matched a hostile pattern. The matched secret text is not stored.', evidence, 'Review the file before an assistant reads it. Hidden characters and remote-exec instructions change what the agent will do.'));
    });
  }
  return findings;
}

export function scanAgentTree(root) {
  const findings = [];
  const stack = [root];
  while (stack.length) {
    const current = stack.pop();
    let children;
    try { children = fs.readdirSync(current, { withFileTypes: true }); } catch { continue; }
    for (const child of children) {
      if (child.isSymbolicLink()) continue;
      const full = path.join(current, child.name);
      if (child.isDirectory()) {
        if (child.name === 'node_modules' || child.name === '.git') continue;
        stack.push(full);
        continue;
      }
      const rel = path.relative(root, full).split(path.sep).join('/');
      if (!AGENT_FILE.test(rel)) continue;
      let text;
      try { text = fs.readFileSync(full, 'utf8'); } catch { continue; }
      findings.push(...scanAgent(rel, text));
    }
  }
  return findings;
}

export function dependencyFindings(packages, bundle) {
  const findings = [];
  const notes = [];
  for (const pkg of packages) {
    const classified = classifyPackage(pkg, bundle);
    notes.push({ name: pkg.name, version: pkg.version, state: classified.state, id: classified.advisory ? classified.advisory.id : null });
    if (!pkg.integrity) {
      findings.push(finding('INTEL_NO_INTEGRITY', 'medium', 'Lockfile entry has no integrity', `${pkg.name}@${pkg.version} has no integrity hash in the lockfile.`, { path: 'package-lock.json', line: null }, 'Regenerate the lockfile so every entry has an integrity hash.'));
    }
    if (pkg.resolved.startsWith('http://') || pkg.resolved.startsWith('git:') || pkg.resolved.startsWith('git+')) {
      findings.push(finding('INTEL_UNTRUSTED_RESOLVED', 'high', 'Lockfile resolution is not an https registry', `${pkg.name} resolves to a URL that is not https. The URL is not copied in full.`, { path: 'package-lock.json', line: null }, 'Use an https registry URL with an integrity hash.'));
    }
    if (classified.state !== 'match') continue;
    const advisory = classified.advisory;
    const kev = advisory.kev === true;
    const malicious = advisory.malicious === true;
    const high = kev || malicious || advisory.severity === 'high' || advisory.severity === 'critical';
    findings.push(finding(kev ? 'INTEL_KEV' : malicious ? 'INTEL_MALICIOUS' : 'INTEL_ADVISORY', high ? 'high' : 'medium', 'Bundle advisory matches an exact version', `${advisory.id || 'advisory'} matches ${pkg.name}@${pkg.version}. Fixed version recorded in the bundle: ${advisory.fixed || 'none listed'}. Exact version match only. Not an osv-scanner comparison.`, { path: 'package-lock.json', line: null }, 'Upgrade to the fixed version in the bundle, or record a waiver outside this tool. The bundle was not fetched by this command.'));
  }
  return { findings, notes };
}

/**
 * Opt-in gate helper. Missing, stale, tampered or partial bundles set review.
 * They do not count as "no known issue".
 */
export function assessIntel({ bundleBytes, envelope, publicKeyPem, now, maxAgeDays, packages, enginesNode }) {
  const summary = { review: false, reason: '', securityScan: 'pattern-only', generatedAt: null, packages: [] };
  if (!bundleBytes) {
    summary.review = true;
    summary.reason = 'Intel was requested and no bundle was supplied. Missing data is not a clean result.';
    return { findings: [finding('INTEL_BUNDLE_MISSING', 'medium', 'Intel bundle missing', summary.reason, { path: '.', line: null }, 'Pass a local signed bundle. This command does not download one.')], summary };
  }
  const checked = verifyIntelBundle(bundleBytes, envelope, publicKeyPem, now, maxAgeDays);
  summary.generatedAt = checked.generatedAt;
  if (!checked.ok) {
    summary.review = true;
    summary.reason = checked.reason;
    const rule = checked.code === 'stale' ? 'INTEL_BUNDLE_STALE' : checked.code === 'partial' ? 'INTEL_BUNDLE_PARTIAL' : 'INTEL_BUNDLE_TAMPERED';
    return { findings: [finding(rule, 'medium', 'Intel bundle is not usable', checked.reason, { path: 'intel-bundle', line: null }, 'Replace the bundle. A failed check is review, not a silent pass.')], summary };
  }
  const doc = JSON.parse(Buffer.isBuffer(bundleBytes) ? bundleBytes.toString('utf8') : String(bundleBytes));
  summary.securityScan = 'local-bundle';
  const deps = dependencyFindings(packages || [], doc);
  summary.packages = deps.notes;
  const findings = deps.findings;
  for (const row of matchEol(enginesNode, doc)) {
    findings.push(finding('INTEL_EOL', 'high', 'Bundle lists this runtime as end of life', `node ${row.version} is listed with date ${row.date || 'unspecified'}. The date is whatever the local bundle contains. endoflife.date was not contacted.`, { path: 'package.json', line: null }, 'Move off that runtime. Confirm the bundle date before treating the date as current.'));
  }
  return { findings, summary };
}

export function vexForWaiver(advisoryId, reason) {
  const id = String(advisoryId || '').slice(0, 80);
  const text = String(reason || '').replace(/[\0\r\n]/g, ' ').slice(0, 300);
  return {
    '@context': 'https://openvex.dev/ns/v0.2.0',
    '@id': `https://pramanasutra.dev/vex/${id || 'none'}`,
    author: 'local waiver',
    statements: [{ vulnerability: { name: id }, status: 'not_affected', justification: text || 'inline_mitigation_already_exists' }]
  };
}
