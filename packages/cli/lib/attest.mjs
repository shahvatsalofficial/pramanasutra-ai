import { createHash } from 'node:crypto';

/** Local hash binding. This is not Sigstore, not in-toto, and not a signature. */
export function attestBytes(bytes) {
  const body = Buffer.isBuffer(bytes) ? bytes : Buffer.from(String(bytes));
  return {
    type: 'local-sha256',
    algorithm: 'sha256',
    hash: createHash('sha256').update(body).digest('hex'),
    note: 'Local hash of the evidence bytes. Not Sigstore. Not a signature. Anyone who can edit both files can forge it.'
  };
}

export function verifyAttestation(bytes, attestation) {
  if (!attestation || attestation.type !== 'local-sha256' || typeof attestation.hash !== 'string') {
    throw new Error('Only a local-sha256 attestation can be checked offline. Sigstore is not bundled and no network call is made.');
  }
  const actual = attestBytes(bytes);
  if (actual.hash !== attestation.hash) throw new Error('Evidence bytes do not match the attestation hash.');
  return { ok: true, type: 'local-sha256', hash: actual.hash };
}
