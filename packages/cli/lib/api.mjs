/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Programmatic entry point (`import ... from 'pramanasutra'`). Everything here is offline.
 * Names listed here follow semver: removing or renaming one is a major release.
 */

export { scanProject, evaluateGate, rankFlakyTests, computeChangeImpact } from './scanner.mjs';
export { loadPolicy, policyFromObject, DEFAULT_POLICY } from './policy.mjs';
export { loadEvidence, validateEvidence } from './evidence.mjs';
export { discoverConfig, validateConfig, applyConfig, PRESETS } from './config.mjs';
export { markdown, html, sarif } from './report.mjs';
export { junit, codeQuality, annotations, stepSummary, sonar, commentBody } from './formats.mjs';
export { passport, verifyPassport, diffPassports } from './passport.mjs';
export { attestBytes, signEvidence, verifyAttestation } from './attest.mjs';
export { ingestText } from './ingest.mjs';
export { computeDiffCoverage, coverageDiffReport, parseCoverageHits, parseUnifiedDiffLines, parseChangedLinesJson } from './coverage-diff.mjs';
export { auditProtection, parseProtectionPolicy, policyFromRuleset } from './protect.mjs';
export { explain, classifyError } from './catalog.mjs';
export { detectWorkspaces, gateWorkspaces } from './workspaces.mjs';
export { recordRun, listRuns, compareRuns } from './history.mjs';
export const API_VERSION = 1;
