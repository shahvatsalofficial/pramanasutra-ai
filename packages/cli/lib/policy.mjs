import path from 'node:path';
import { readRegular } from './evidence.mjs';

export const DEFAULT_POLICY = Object.freeze({
  name: 'recommended', releaseRequiresExecutedEvidence: true, blockOnFocusedTests: true,
  blockOnSkippedTests: false, blockOnTestCountDrop: false, blockOnFlakyPass: false, blockOnHygiene: false,
  requireCi: true, requireLicense: true, requireTests: true
});
const BOOLEAN_KEYS = ['releaseRequiresExecutedEvidence', 'blockOnFocusedTests', 'blockOnSkippedTests', 'blockOnTestCountDrop', 'blockOnFlakyPass', 'blockOnHygiene', 'requireCi', 'requireLicense', 'requireTests'];
const PERCENT_KEYS = ['minCoverageLines', 'minCoverageBranches', 'minDiffCoverage', 'minMutationScore'];
// Keys that exist for documentation/forward-compat. Their value is only accepted if safe.
const FIXED_KEYS = { schemaVersion: '1.0.0', allowAutomatedDeployment: false, manualApprovalsRequired: true };
const MAX_POLICY_BYTES = 100_000;

function isPercent(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

/** Fail-closed policy loader: unknown keys, wrong types, symlinks and unsafe values are rejected. */
export function loadPolicy(file) {
  if (!file) return { ...DEFAULT_POLICY };
  const resolved = path.resolve(file);
  const text = readRegular(resolved, MAX_POLICY_BYTES, '--policy must be a regular file (not a symlink)', 'Policy file is too large').toString('utf8');
  let data;
  try { data = JSON.parse(text); } catch (e) { throw new Error(`Policy is not valid JSON: ${e.message}`); }
  return policyFromObject(data);
}

/** Validates a parsed policy object (fail closed) and returns it merged over the defaults. */
export function policyFromObject(data, base = DEFAULT_POLICY, label = 'policy') {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Policy must be a JSON object');
  const errors = [];
  const policy = { ...base };
  for (const [key, value] of Object.entries(data)) {
    if (key === 'name') { if (typeof value === 'string' && value.length <= 80) policy.name = value; else errors.push('name must be a string up to 80 chars'); }
    else if (BOOLEAN_KEYS.includes(key)) { if (typeof value === 'boolean') policy[key] = value; else errors.push(`${key} must be a boolean`); }
    else if (PERCENT_KEYS.includes(key)) {
      if (isPercent(value)) policy[key] = value;
      else errors.push(`${key} must be a number from 0 to 100`);
    }
    else if (key === 'maxSkipAgeDays') {
      if (Number.isInteger(value) && value > 0) policy.maxSkipAgeDays = value;
      else errors.push('maxSkipAgeDays must be a positive integer');
    }
    else if (key === 'intelMaxAgeDays') {
      if (Number.isInteger(value) && value >= 1 && value <= 3650) policy.intelMaxAgeDays = value;
      else errors.push('intelMaxAgeDays must be an integer from 1 to 3650');
    }
    else if (key === 'minSections') {
      if (!value || typeof value !== 'object' || Array.isArray(value)) errors.push('minSections must be an object of string to number');
      else {
        const minSections = {};
        for (const [section, minimum] of Object.entries(value)) {
          if (typeof section !== 'string' || !section.trim() || section.length > 200 || section.includes('\0')) {
            errors.push('minSections keys must be text up to 200 characters');
            continue;
          }
          if (typeof minimum !== 'number' || !Number.isFinite(minimum)) {
            errors.push(`minSections.${section} must be a finite number`);
            continue;
          }
          minSections[section] = minimum;
        }
        policy.minSections = minSections;
      }
    }
    else if (key in FIXED_KEYS) { if (value !== FIXED_KEYS[key]) errors.push(`${key} must be ${JSON.stringify(FIXED_KEYS[key])} (cannot be weakened)`); }
    else errors.push(`unknown key: ${key}`);
  }
  if (errors.length) throw new Error(`Invalid ${label}: ${errors.join('; ')}`);
  return policy;
}
