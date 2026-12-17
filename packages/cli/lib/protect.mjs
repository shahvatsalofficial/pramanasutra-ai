/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Branch-protection / required-checks audit from a local policy file.
 * Optional GitHub ruleset JSON can be supplied. No network call unless the caller fetches it.
 */

const MAX_CHECKS = 100;
const MAX_ACTORS = 50;

function oneLine(value, label, max = 200) {
  if (typeof value !== 'string' || value.length < 1 || value.length > max || /[\0\r\n]/.test(value)) {
    throw new Error(`${label} must be one line of 1 to ${max} characters`);
  }
  return value;
}

function asBool(value, label) {
  if (typeof value !== 'boolean') throw new Error(`${label} must be a boolean`);
  return value;
}

function asStringList(value, label, max) {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array`);
  if (value.length > max) throw new Error(`${label} must have at most ${max} entries`);
  return value.map((item, i) => oneLine(item, `${label}[${i}]`, 200));
}

/**
 * Validate and normalize a local branch-protection policy document.
 * Unknown keys fail closed.
 */
export function parseProtectionPolicy(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Protection policy must be a JSON object');
  const allowed = new Set([
    'schemaVersion', 'branch', 'requiredChecks', 'requireReviews', 'requiredReviewCount',
    'dismissStaleReviews', 'enforceAdmins', 'allowForcePush', 'allowDeletions', 'bypassActors', 'source'
  ]);
  for (const key of Object.keys(raw)) {
    if (!allowed.has(key)) throw new Error(`Protection policy has unknown key: ${key}`);
  }
  const schemaVersion = raw.schemaVersion === undefined ? '1.0.0' : oneLine(raw.schemaVersion, 'schemaVersion', 20);
  if (schemaVersion !== '1.0.0') throw new Error('Protection policy schemaVersion must be 1.0.0');
  const branch = raw.branch === undefined ? 'main' : oneLine(raw.branch, 'branch', 80);
  const requiredChecks = raw.requiredChecks === undefined ? [] : asStringList(raw.requiredChecks, 'requiredChecks', MAX_CHECKS);
  const requireReviews = raw.requireReviews === undefined ? true : asBool(raw.requireReviews, 'requireReviews');
  let requiredReviewCount = 1;
  if (raw.requiredReviewCount !== undefined) {
    if (!Number.isInteger(raw.requiredReviewCount) || raw.requiredReviewCount < 1 || raw.requiredReviewCount > 20) {
      throw new Error('requiredReviewCount must be an integer from 1 to 20');
    }
    requiredReviewCount = raw.requiredReviewCount;
  }
  const dismissStaleReviews = raw.dismissStaleReviews === undefined ? true : asBool(raw.dismissStaleReviews, 'dismissStaleReviews');
  const enforceAdmins = raw.enforceAdmins === undefined ? true : asBool(raw.enforceAdmins, 'enforceAdmins');
  const allowForcePush = raw.allowForcePush === undefined ? false : asBool(raw.allowForcePush, 'allowForcePush');
  const allowDeletions = raw.allowDeletions === undefined ? false : asBool(raw.allowDeletions, 'allowDeletions');
  const bypassActors = raw.bypassActors === undefined ? [] : asStringList(raw.bypassActors, 'bypassActors', MAX_ACTORS);
  const source = raw.source === undefined ? 'local-policy' : oneLine(raw.source, 'source', 80);
  return {
    schemaVersion,
    branch,
    requiredChecks,
    requireReviews,
    requiredReviewCount,
    dismissStaleReviews,
    enforceAdmins,
    allowForcePush,
    allowDeletions,
    bypassActors,
    source
  };
}

/**
 * Map a GitHub ruleset / branch-protection API-shaped object into the local policy.
 * Only fields that are present are copied. Missing fields keep safe defaults after parse.
 */
export function policyFromRuleset(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Ruleset document must be a JSON object');
  const out = { schemaVersion: '1.0.0', source: 'ruleset-file' };
  if (typeof raw.name === 'string') out.branch = raw.name;
  if (typeof raw.branch === 'string') out.branch = raw.branch;
  const contexts = raw.required_status_checks?.contexts
    || raw.required_status_checks?.checks?.map((c) => c.context).filter(Boolean)
    || raw.requiredChecks;
  if (Array.isArray(contexts)) out.requiredChecks = contexts.filter((c) => typeof c === 'string');
  if (typeof raw.required_pull_request_reviews === 'object' && raw.required_pull_request_reviews) {
    out.requireReviews = true;
    const count = raw.required_pull_request_reviews.required_approving_review_count;
    if (Number.isInteger(count)) out.requiredReviewCount = count;
    if (typeof raw.required_pull_request_reviews.dismiss_stale_reviews === 'boolean') {
      out.dismissStaleReviews = raw.required_pull_request_reviews.dismiss_stale_reviews;
    }
  }
  if (typeof raw.requireReviews === 'boolean') out.requireReviews = raw.requireReviews;
  if (typeof raw.enforce_admins === 'boolean') out.enforceAdmins = raw.enforce_admins;
  if (typeof raw.enforceAdmins === 'boolean') out.enforceAdmins = raw.enforceAdmins;
  if (typeof raw.allow_force_pushes === 'boolean') out.allowForcePush = raw.allow_force_pushes;
  if (typeof raw.allowForcePush === 'boolean') out.allowForcePush = raw.allowForcePush;
  if (typeof raw.allow_deletions === 'boolean') out.allowDeletions = raw.allow_deletions;
  if (typeof raw.allowDeletions === 'boolean') out.allowDeletions = raw.allowDeletions;
  const bypass = raw.bypass_actors || raw.bypassActors;
  if (Array.isArray(bypass)) {
    out.bypassActors = bypass.map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        if (typeof item.actor_id === 'number') return `actor:${item.actor_id}`;
        if (typeof item.app_id === 'number') return `app:${item.app_id}`;
      }
      return null;
    }).filter(Boolean);
  }
  return parseProtectionPolicy(out);
}

/**
 * Audit a protection policy. Fails ready when the gate is not enforced.
 */
export function auditProtection(policyInput) {
  const policy = parseProtectionPolicy(policyInput);
  const bypass = [];
  if (policy.allowForcePush) bypass.push('Force push is allowed on the protected branch.');
  if (policy.allowDeletions) bypass.push('Branch deletion is allowed.');
  if (!policy.enforceAdmins) bypass.push('Admins can bypass the required checks.');
  if (!policy.requireReviews) bypass.push('Pull-request reviews are not required.');
  if (policy.requireReviews && policy.requiredReviewCount < 1) bypass.push('Required review count is below 1.');
  if (!policy.dismissStaleReviews) bypass.push('Stale reviews are not dismissed when new commits land.');
  if (policy.requiredChecks.length < 1) bypass.push('No required status checks are listed.');
  if (policy.bypassActors.length > 0) {
    bypass.push(`Named bypass actors can skip the gate: ${policy.bypassActors.slice(0, 10).join(', ')}.`);
  }
  const enforced = bypass.length === 0;
  const decision = enforced ? 'READY_FOR_HUMAN_APPROVAL' : 'NO_GO';
  const summary = enforced
    ? `Branch ${policy.branch} lists ${policy.requiredChecks.length} required check(s) and no bypass path in this policy file.`
    : `Branch ${policy.branch} is not fully enforced. ${bypass.length} bypass path(s) found.`;
  return {
    decision,
    enforced,
    branch: policy.branch,
    requiredChecks: policy.requiredChecks,
    bypass,
    summary,
    source: policy.source,
    note: 'This audit reads a local policy or ruleset file. It does not call the GitHub API.'
  };
}
