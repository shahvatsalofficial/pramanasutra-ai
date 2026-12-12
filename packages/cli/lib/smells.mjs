/**
 * SPDX-License-Identifier: Apache-2.0
 * Copyright (c) Vatsal Shah
 *
 * Line-heuristic test smells. Not an AST. Patterns are deliberate and small.
 */

const EMPTY_BODY = /^\s*(?:await\s+)?(?:test|it)(?:\.[A-Za-z_$]+)*\s*\(.*\{\s*\}\s*\)\s*;?\s*$/;
const SLEEP_WAIT = /\b(?:setTimeout|setInterval|Atomics\.wait)\s*\(|\b(?:await\s+)?(?:sleep|delay|waitForTimeout)\s*\(/;
const NETWORK_CALL = /\b(?:fetch|axios|got|superagent|request)\s*\(|\b(?:http|https|net)\.(?:get|request|connect|fetch)\s*\(|\bXMLHttpRequest\b|\bnew\s+WebSocket\s*\(/;
const SWALLOW_CATCH = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/;
const RETRY_GREEN = /\b(?:retries|retryTimes|flakeAttempts|rerunFailures|maxRetries)\s*[:=]|\b--retries\b|\bretry\s*:\s*\{|\bretryFailed(?:Tests|Specs)?\b|\buntil[-_]?green\b/i;
const UNIT_TEST = /(?:^|\/)(?:tests?|__tests__|specs?)(?:\/|$)|(?:\.test\.|\.spec\.)/i;
const E2E_PATH = /(?:^|\/)(?:e2e|cypress|playwright)(?:\/|$)/i;
const CONFIG_OR_CI = /(?:^|\/)(?:package\.json|jest\.config\.[^/]+|vitest\.config\.[^/]+|playwright\.config\.[^/]+|cypress\.config\.[^/]+|\.github\/workflows\/[^/]+\.ya?ml|\.gitlab-ci\.yml|Jenkinsfile|azure-pipelines\.yml|bitbucket-pipelines\.yml|\.circleci\/config\.yml)$/i;
const JS_TEST = /\.(?:[cm]?[jt]sx?)$/i;

function stemOfTest(rel) {
  const base = rel.split('/').pop() || '';
  return base.replace(/\.(?:test|spec)\.[^.]+$/i, '').replace(/\.[^.]+$/, '');
}

function mockUnderTest(rel, line) {
  const stem = stemOfTest(rel);
  if (!stem || stem.length < 2) return false;
  const escaped = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const mockCall = new RegExp(`\\b(?:jest|vi|sinon)\\.mock\\s*\\(\\s*['"][^'"]*${escaped}[^'"]*['"]`);
  const mockRequire = new RegExp(`\\b(?:mock|mockRequire|proxyquire)\\s*\\(\\s*['"][^'"]*${escaped}[^'"]*['"]`);
  return mockCall.test(line) || mockRequire.test(line);
}

/**
 * Scan one source line in a test or config file and push smell findings.
 * @param {(ruleId:string,severity:string,confidence:string,title:string,description:string,evidence:object,recommendation:string)=>object} finding
 */
export function scanSmellLine(rel, line, lineNo, findings, finding) {
  if (CONFIG_OR_CI.test(rel) && RETRY_GREEN.test(line)) {
    findings.push(finding('RETRY_UNTIL_GREEN', 'high', 'medium', 'Retry-until-green configuration', 'A CI or test config retries failures or reruns until green. That can hide flakes.', { path: rel, line: lineNo }, 'Remove automatic retries for unit gates, or quarantine the flake with an expiry instead.'));
  }
  if (!JS_TEST.test(rel) || !UNIT_TEST.test(rel) || E2E_PATH.test(rel)) return;
  if (EMPTY_BODY.test(line)) {
    findings.push(finding('EMPTY_TEST_BODY', 'medium', 'medium', 'Empty test body', 'A test declaration has an empty body. Nothing is asserted.', { path: rel, line: lineNo }, 'Add an assertion that checks the behavior under test.'));
  }
  if (SLEEP_WAIT.test(line)) {
    findings.push(finding('SLEEP_WAIT', 'medium', 'medium', 'Sleep or timeout wait in a unit test', 'A fixed sleep or timeout wait makes a unit test timing-dependent.', { path: rel, line: lineNo }, 'Replace sleeps with deterministic waits or inject a clock.'));
  }
  if (NETWORK_CALL.test(line)) {
    findings.push(finding('NETWORK_IN_UNIT', 'medium', 'medium', 'Network call in a unit test', 'A unit test appears to call the network. That is slow and environment-dependent.', { path: rel, line: lineNo }, 'Mock the client, or move the case to an integration suite that is allowed to use the network.'));
  }
  if (SWALLOW_CATCH.test(line)) {
    findings.push(finding('SWALLOW_CATCH', 'medium', 'medium', 'Empty catch swallows errors', 'An empty catch block hides failures from the runner.', { path: rel, line: lineNo }, 'Let the error fail the test, or assert the expected error type.'));
  }
  if (mockUnderTest(rel, line)) {
    findings.push(finding('MOCK_UNDER_TEST', 'high', 'medium', 'Mock of the unit under test', 'The test file appears to mock a module named like the file under test.', { path: rel, line: lineNo }, 'Mock collaborators, not the unit the test is meant to prove.'));
  }
}
