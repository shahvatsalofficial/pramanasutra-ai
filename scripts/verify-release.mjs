// Verify an npm tarball against the committed ed25519 signature.
// The public key in this repository is the trust root. Do not trust a key shipped inside the tarball.
import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const publicKeyPath = path.join(root, 'packaging', 'keys', 'release-ed25519.pub.pem');

export function signRelease(privateKeyPem, bytes) {
  return sign(null, bytes, createPrivateKey(privateKeyPem)).toString('base64');
}

export function verifyRelease(publicKeyPem, bytes, signatureB64) {
  const ok = verify(null, bytes, createPublicKey(publicKeyPem), Buffer.from(signatureB64, 'base64'));
  if (!ok) throw new Error('Release signature does not match this file.');
  return true;
}

export function verifyPacked(tarballPath, publicKeyPem = readFileSync(publicKeyPath, 'utf8')) {
  const base = path.basename(tarballPath);
  const match = base.match(/^pramanasutra-(.+)\.tgz$/);
  if (!match) throw new Error('Expected a file named pramanasutra-<version>.tgz');
  const metaPath = path.join(root, 'packaging', 'signatures', `pramanasutra-${match[1]}.json`);
  const meta = JSON.parse(readFileSync(metaPath, 'utf8'));
  if (meta.package !== 'pramanasutra' || meta.version !== match[1] || meta.algorithm !== 'ed25519') {
    throw new Error('Signature record does not match this tarball name.');
  }
  if (meta.artifact !== base || typeof meta.signature !== 'string' || !meta.signature) {
    throw new Error('Signature record is incomplete.');
  }
  const bytes = readFileSync(tarballPath);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (meta.sha256 !== sha256) throw new Error('Tarball sha256 does not match the signature record.');
  verifyRelease(publicKeyPem, bytes, meta.signature);
  return meta;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const file = process.argv[2];
  if (!file) {
    console.error('Usage: node scripts/verify-release.mjs pramanasutra-<version>.tgz');
    process.exitCode = 1;
  } else {
    const meta = verifyPacked(file);
    console.log(`Verified ${meta.artifact} with the ed25519 key in packaging/keys/release-ed25519.pub.pem`);
  }
}
