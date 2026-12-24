/**
 * The connector's OAuth and MCP answers can be read by a browser-based MCP client (the MCP Inspector, some apps). They
 * carry no cookies: everything there works with a token the caller already holds.
 */
export const OAUTH_CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Expose-Headers": "WWW-Authenticate",
};
export const preflight = () => new Response(null, { status: 204, headers: { ...OAUTH_CORS, "Access-Control-Max-Age": "86400" } });
