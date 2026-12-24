/** Pure rules of the connector's OAuth (lib/server/oauth.ts), covered by check:mcp. */

export const READ = "coverage:read";
export const WRITE = "coverage:write";
export const SCOPES = [READ, WRITE];

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];

/** Redirect URIs an app may register: https anywhere, or http on the user's own computer (Claude Code's callback). */
export function okRedirect(u: string) {
  try {
    const x = new URL(u);
    if (x.hash || x.username || x.password) return false;
    return x.protocol === "https:" || (x.protocol === "http:" && LOOPBACK.includes(x.hostname));
  } catch {
    return false;
  }
}

/** Exact match, except that an app on the user's own computer may listen on any port (RFC 8252 §7.3). */
export function matchRedirect(registered: string[], asked: string) {
  if (registered.includes(asked)) return true;
  if (!okRedirect(asked)) return false;
  const a = new URL(asked);
  if (a.protocol !== "http:") return false;
  return registered.some((r) => {
    if (!okRedirect(r)) return false;
    const x = new URL(r);
    return x.protocol === "http:" && x.hostname === a.hostname && x.pathname === a.pathname && x.search === a.search;
  });
}

/** `resource` (RFC 8707): missing, or this MCP endpoint (a trailing slash or the bare site is the same server). */
export function sameResource(asked: string | undefined, mcp: string) {
  if (!asked) return true;
  const norm = (u: string) => {
    try {
      const x = new URL(u);
      return `${x.origin}${x.pathname.replace(/\/+$/, "")}`;
    } catch {
      return u;
    }
  };
  return norm(asked) === norm(mcp) || norm(asked) === new URL(mcp).origin;
}

/** What the user allowed: reading always; changes only if the app asked for them (or named no scope) and the user left them on. */
export function grantedScopes(asked: string | undefined, canWrite: boolean) {
  const list = (asked ?? "").split(/\s+/).filter(Boolean);
  const wantsWrite = !list.some((s) => SCOPES.includes(s)) || list.includes(WRITE);
  return canWrite && wantsWrite ? `${READ} ${WRITE}` : READ;
}
/** "coverage" = connections from before the two scopes: both. */
export const mayWrite = (scope: string) => scope.split(" ").some((s) => s === WRITE || s === "coverage");
