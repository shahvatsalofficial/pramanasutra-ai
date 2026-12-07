import { createHash } from 'node:crypto';

const HASHES = new Set(['sha256', 'sha384', 'sha512']);
const ATTESTATION_FIELDS = new Set(['type', 'algorithm', 'hash', 'note']);

/** Local hash binding. This is not Sigstore, not in-toto, and not a signature. */
export function attestBytes(bytes, algorithm = 'sha256') {
  if (!HASHES.has(algorithm)) throw new Error('Hash algorithm must be sha256, sha384, or sha512.');
  const body = Buffer.isBuffer(bytes) ? bytes : Buffer.from(String(bytes));
  return {
    type: algorithm === 'sha256' ? 'local-sha256' : 'local-hash',
    algorithm,
    hash: createHash(algorithm).update(body).digest('hex'),
    note: 'Local hash of the evidence bytes. Not Sigstore. Not a signature. Anyone who can edit both files can forge it.'
  };
}

export function verifyAttestation(bytes, attestation) {
  if (!attestation || typeof attestation !== 'object' || Array.isArray(attestation)) {
    throw new Error('Attestation must be a JSON object. Sigstore is not bundled and no network call is made.');
  }
  for (const key of Object.keys(attestation)) {
    if (!ATTESTATION_FIELDS.has(key)) throw new Error(`Unknown attestation field: ${key}`);
  }
  const algorithm = attestation.algorithm || (attestation.type === 'local-sha256' ? 'sha256' : '');
  const knownType = attestation.type === 'local-sha256' || attestation.type === 'local-hash';
  if (!knownType || !HASHES.has(algorithm) || (attestation.type === 'local-sha256' && algorithm !== 'sha256')) {
    throw new Error('Only a local sha256, sha384, or sha512 attestation can be checked offline. Sigstore is not bundled and no network call is made.');
  }
  if (typeof attestation.hash !== 'string' || !/^[0-9a-f]+$/i.test(attestation.hash)) {
    throw new Error('Attestation hash must be hexadecimal.');
  }
  const actual = attestBytes(bytes, algorithm);
  if (actual.hash !== attestation.hash.toLowerCase()) throw new Error('Evidence bytes do not match the attestation hash.');
  return { ok: true, type: actual.type, algorithm, hash: actual.hash };
}
