import { createHash, createPrivateKey, createPublicKey, sign as cryptoSign, verify as cryptoVerify } from 'node:crypto';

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

const PAYLOAD_TYPE = 'application/vnd.in-toto+json';
const STATEMENT_TYPE = 'https://in-toto.io/Statement/v1';
const PREDICATE_TYPE = 'https://pramanasutra.dev/evidence/v1';
const ENVELOPE_FIELDS = new Set(['payloadType', 'payload', 'signatures']);

function pae(payloadType, body) {
  return Buffer.concat([Buffer.from(`DSSEv1 ${Buffer.byteLength(payloadType)} ${payloadType} ${body.length} `), body]);
}

function keyId(publicKey) {
  return createHash('sha256').update(publicKey.export({ type: 'spki', format: 'der' })).digest('hex');
}

/**
 * Signs the evidence digest with a key you supply (Ed25519). The result is an in-toto Statement in a DSSE envelope.
 * It is not Sigstore keyless signing. Nothing here proves who holds the key. The verifier decides which public key to trust.
 */
export function signEvidence(bytes, privateKeyPem, name = 'evidence.json') {
  const privateKey = createPrivateKey(privateKeyPem);
  if (privateKey.asymmetricKeyType !== 'ed25519') throw new Error('Signing key must be an Ed25519 private key.');
  const body = Buffer.isBuffer(bytes) ? bytes : Buffer.from(String(bytes));
  const statement = {
    _type: STATEMENT_TYPE,
    subject: [{ name, digest: { sha256: createHash('sha256').update(body).digest('hex') } }],
    predicateType: PREDICATE_TYPE,
    predicate: { note: 'Signed with a locally supplied Ed25519 key. Not Sigstore keyless.' }
  };
  const payload = Buffer.from(JSON.stringify(statement));
  const sig = cryptoSign(null, pae(PAYLOAD_TYPE, payload), privateKey);
  return {
    payloadType: PAYLOAD_TYPE,
    payload: payload.toString('base64'),
    signatures: [{ keyid: keyId(createPublicKey(privateKey)), sig: sig.toString('base64') }]
  };
}

export function verifySignedEvidence(bytes, envelope, publicKeyPem) {
  if (!publicKeyPem) throw new Error('A signed attestation needs --pubkey <public key PEM>. The tool does not decide whom to trust.');
  for (const key of Object.keys(envelope)) {
    if (!ENVELOPE_FIELDS.has(key)) throw new Error(`Unknown attestation field: ${key}`);
  }
  if (envelope.payloadType !== PAYLOAD_TYPE || typeof envelope.payload !== 'string' || !Array.isArray(envelope.signatures) || envelope.signatures.length < 1 || envelope.signatures.length > 8) {
    throw new Error('Signed attestation must be a DSSE envelope with an in-toto payload and 1 to 8 signatures.');
  }
  const publicKey = createPublicKey(publicKeyPem);
  if (publicKey.asymmetricKeyType !== 'ed25519') throw new Error('Public key must be an Ed25519 key.');
  const payload = Buffer.from(envelope.payload, 'base64');
  const wanted = keyId(publicKey);
  const good = envelope.signatures.some((item) => item && item.keyid === wanted && typeof item.sig === 'string'
    && cryptoVerify(null, pae(envelope.payloadType, payload), publicKey, Buffer.from(item.sig, 'base64')));
  if (!good) throw new Error('No signature matches the supplied public key. The evidence or the attestation was changed, or the key is wrong.');
  let statement;
  try { statement = JSON.parse(payload.toString('utf8')); } catch { throw new Error('Attestation payload is not JSON.'); }
  if (!statement || statement._type !== STATEMENT_TYPE || statement.predicateType !== PREDICATE_TYPE || !Array.isArray(statement.subject) || statement.subject.length !== 1) {
    throw new Error('Attestation payload is not a PramanaSutra evidence statement.');
  }
  const digest = statement.subject[0] && statement.subject[0].digest && statement.subject[0].digest.sha256;
  const actual = createHash('sha256').update(Buffer.isBuffer(bytes) ? bytes : Buffer.from(String(bytes))).digest('hex');
  if (digest !== actual) throw new Error('Evidence bytes do not match the signed digest.');
  return { ok: true, type: 'dsse-ed25519', algorithm: 'sha256', hash: actual, keyid: wanted, signed: true };
}

export function verifyAttestation(bytes, attestation, publicKeyPem = null) {
  if (!attestation || typeof attestation !== 'object' || Array.isArray(attestation)) {
    throw new Error('Attestation must be a JSON object. Sigstore is not bundled and no network call is made.');
  }
  if (attestation.payloadType !== undefined) return verifySignedEvidence(bytes, attestation, publicKeyPem);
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
