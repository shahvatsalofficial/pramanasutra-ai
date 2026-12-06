import { createHash } from 'node:crypto';

const MAP = [
  { ruleId: 'FOCUSED_TEST', ssdf: 'PW.8', note: 'A focused test can hide the rest of the suite. This is a mapping, not a control test.' },
  { ruleId: 'IGNORED_TESTS', ssdf: 'PW.8', note: 'Ignored test paths were not inspected.' },
  { ruleId: 'SKIPPED_TEST', ssdf: 'PW.7', note: 'A skip is visible. It is not proof the case was run.' },
  { ruleId: 'NO_TESTS', ssdf: 'PW.7', note: 'No test files were recognised.' },
  { ruleId: 'NO_CI', ssdf: 'PW.7', note: 'No recognised pipeline file was found.' },
  { ruleId: 'SECRET_PATTERN', ssdf: 'PW.8', note: 'A credential-shaped string was seen. Rotate it if it is real.' },
  { ruleId: 'UNPINNED_ACTION', ssdf: 'PO.3', note: 'A GitHub Action is not pinned to a commit.' },
  { ruleId: 'HIDDEN_UNICODE', ssdf: 'PW.8', note: 'A hidden direction or zero-width character was seen.' },
  { ruleId: 'NODE_EOL', ssdf: 'PO.3', note: 'The declared Node range includes a release that is end of life in this tool snapshot.' },
  { ruleId: 'PACKAGE_NO_TESTS', ssdf: 'PW.7', note: 'A workspace package has no detected tests.' }
];

export function controlMap(report) {
  const seen = new Set((report.findings || []).map((item) => item.ruleId));
  return {
    kind: 'control-map',
    notACertification: true,
    statement: 'Names of practices these rules relate to. Not a SOC 2, ISO 27001, NIST, SLSA or CRA audit.',
    mappings: MAP.map((item) => ({ ...item, observed: seen.has(item.ruleId) }))
  };
}

export function passport(report, evidence) {
  const body = JSON.stringify({ decision: report.releaseGate, findings: report.findings.map((item) => item.id), evidence: evidence || null });
  return {
    kind: 'release-passport',
    signed: false,
    statement: 'Unsigned local summary. Not a signature and not a deploy order.',
    toolVersion: report.toolVersion,
    generatedAt: report.generatedAt,
    decision: report.releaseGate ? report.releaseGate.decision : null,
    evidenceState: report.releaseGate ? report.releaseGate.evidenceState : null,
    findingIds: report.findings.map((item) => item.id),
    digest: createHash('sha256').update(body).digest('hex')
  };
}
