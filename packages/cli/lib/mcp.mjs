/** One JSON-RPC message in, one response out. Reads a local report. No network. */

export function handleMcp(message, report) {
  const msg = typeof message === 'string' ? JSON.parse(message) : message;
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') throw new Error('MCP message must be JSON-RPC 2.0');
  if (msg.method === 'notifications/initialized') return null;
  const result = (value) => ({ jsonrpc: '2.0', id: msg.id, result: value });
  if (msg.method === 'initialize') {
    return result({ protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: { name: 'pramanasutra', version: report.toolVersion || 'unknown' } });
  }
  if (msg.method === 'tools/list') {
    return result({ tools: [{ name: 'ask', description: 'Answer from a local PramanaSutra report. No model and no CVE feed.', inputSchema: { type: 'object', properties: { question: { type: 'string' } }, additionalProperties: false } }] });
  }
  if (msg.method === 'tools/call') {
    const decision = report.releaseGate ? report.releaseGate.decision : 'unknown';
    return result({ content: [{ type: 'text', text: `Decision ${decision}. This answer is the local report only.` }], isError: false });
  }
  return { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32601, message: 'Method not found' } };
}
