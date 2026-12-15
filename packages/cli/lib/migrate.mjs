/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Moves a stored document to the current schema version. Only moves that lose nothing are done.
 */

import { validateEvidence } from './evidence.mjs';

/** Returns { document, from, to, changed, note }. Throws when a safe move does not exist. */
export function migrateDocument(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error('Cannot migrate: the input must be a JSON object (schema)');
  if (doc.kind === 'release-passport') {
    if (doc.schemaVersion === '1.1.0') return { document: doc, from: '1.1.0', to: '1.1.0', changed: false, note: 'Passport is already schema 1.1.0.' };
    throw new Error('Cannot migrate a passport written before schema 1.1.0 (its digest covered different fields). Run passport again.');
  }
  if (doc.kind === 'run-history' || doc.kind === 'finding-baseline') {
    if (doc.schemaVersion === '1.0.0') return { document: doc, from: '1.0.0', to: '1.0.0', changed: false, note: `${doc.kind} is already schema 1.0.0.` };
    throw new Error(`Cannot migrate ${doc.kind}: unknown schemaVersion`);
  }
  if (typeof doc.command === 'string' && typeof doc.executedAt === 'string') {
    validateEvidence(doc);
    if (doc.schemaVersion === '1.1.0') return { document: doc, from: '1.1.0', to: '1.1.0', changed: false, note: 'Evidence is already schema 1.1.0.' };
    return { document: { ...doc, schemaVersion: '1.1.0' }, from: doc.schemaVersion, to: '1.1.0', changed: true, note: 'Evidence 1.0.0 is a subset of 1.1.0. Only schemaVersion changed.' };
  }
  if (doc.product === 'PramanaSutra AI' && doc.schemaVersion === '1.0.0') return { document: doc, from: '1.0.0', to: '1.0.0', changed: false, note: 'Report is already schema 1.0.0.' };
  throw new Error('Cannot migrate: this does not look like evidence, a report, a passport, a run-history file or a baseline (schema)');
}
