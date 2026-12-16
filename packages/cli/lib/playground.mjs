// SPDX-License-Identifier: Apache-2.0
// Copyright (c) Vatsal Shah
// Browser playground subset. Not the full scanner. Tested against evaluateGate for the three outcomes.

export function playgroundDecision({ blocking = 0, evidence = 'missing' } = {}) {
  const count = Number(blocking) || 0;
  if (count > 0) return { decision: 'NO_GO', exitCode: 2, reason: 'A blocking finding is present.' };
  if (evidence === 'failing') return { decision: 'NO_GO', exitCode: 2, reason: 'Supplied evidence shows a failure.' };
  if (evidence !== 'passing') return { decision: 'REVIEW_REQUIRED', exitCode: 3, reason: 'Evidence is missing or not passing.' };
  return { decision: 'READY_FOR_HUMAN_APPROVAL', exitCode: 0, reason: 'Checks passed. A person still decides.' };
}
