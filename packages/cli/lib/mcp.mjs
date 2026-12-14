/** One JSON-RPC message in, one response out. Reads a local report. No network. */

export function handleMcp(message, report) {
  const msg = typeof message === 'string' ? JSON.parse(message) : message;
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') throw new Error('MCP message must be JSON-RPC 2.0');
  if (msg.method === 'notifications/initialized') return null;
  const result = (value) => ({ jsonrpc: '2.0', id: msg.id, result: value });
  if (msg.method === 'initialize') {
    return result({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'pramanasutra', version: report.toolVersion || 'unknown' } });
  }
  const TOOLS = ['ask', 'gate_status', 'explain_finding', 'lookup_package', 'lookup_cve', 'eol', 'stack_risk', 'what_changed', 'suggest_tests', 'evidence_state'];
  if (msg.method === 'tools/list') {
    return result({ tools: TOOLS.map((name) => ({ name, description: 'Answer from a local PramanaSutra report. No model and no CVE feed.', inputSchema: { type: 'object', properties: { question: { type: 'string' }, id: { type: 'string' } }, additionalProperties: false } })) });
  }
  if (msg.method === 'tools/call') {
    const name = (msg.params && msg.params.name) || 'ask';
    if (!TOOLS.includes(name)) return { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32601, message: 'Method not found' } };
    const decision = report.releaseGate ? report.releaseGate.decision : 'unknown';
    const bundleDate = report.intel && report.intel.generatedAt ? report.intel.generatedAt : 'no bundle date';
    const args = msg.params && msg.params.arguments && typeof msg.params.arguments === 'object' ? msg.params.arguments : {};
    const id = typeof args.id === 'string' ? args.id.slice(0, 40) : '';
    const present = id && JSON.stringify(report).includes(id);
    const lookup = name === 'lookup_cve' || name === 'lookup_package' ? (present ? ' Id is present in the local report.' : ' Not in this local report. That is not the same as no known issue.') : '';
    const text = `Decision ${decision}. Source: local report. Bundle date: ${bundleDate}. This answer is the local report only.${lookup}`;
    return result({ content: [{ type: 'text', text }], isError: false });
  }
  return { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32601, message: 'Method not found' } };
}
