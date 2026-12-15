/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Shared finding constructor. The id is a short hash of rule, path, line and title.
 */

import { createHash } from 'node:crypto';

export function makeFinding(ruleId, severity, confidence, title, description, evidence, recommendation) {
  const hash = createHash('sha256').update(`${ruleId}|${evidence.path || ''}|${evidence.line || 0}|${title}`).digest('hex').slice(0, 12);
  return { id: `PS-${ruleId}-${hash}`, ruleId, severity, confidence, title, description, evidence, recommendation, status: 'observed' };
}
