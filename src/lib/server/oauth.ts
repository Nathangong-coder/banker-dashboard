import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { lookup } from "node:dns/promises";
import { HttpError, assertPublicHttps } from "./http";
import { appUrl, db, loadAccount, type Account } from "./accounts";
import { loadUser, type User } from "./users";
import { grantedScopes, matchRedirect, okRedirect, sameResource, SCOPES } from "../oauthRules";

/**
 * OAuth 2.1 for the ChatGPT / Claude connector (api/mcp; owner 2026-10-22, reworked 2026-12-24). Coverage is its own
 * authorization server. An app identifies itself by registering (RFC 7591) or with a Client ID Metadata Document (its
 * client_id is an https URL describing it); the signed-in user approves on /connect; the token endpoint swaps the code
 * (PKCE S256 only) for a 1-hour access token + a 90-day rotating refresh token, both tied to this MCP address
 * (RFC 8707). Only sha256 of codes and tokens is stored.
 *
 * Every approval is a connection (`oauthconn:<user id>` hash). A token works only while its connection is there, so
 * "Disconnect" (Settings → Account), signing up again or deleting the account cuts an app off at once.
 */

const CODE_TTL = 300;
const ACCESS_TTL = 3600;
const REFRESH_TTL = 90 * 86400;
/** A refresh token just used still works this long, so an app whose answer got lost isn't signed out. */
const REFRESH_GRACE = 60;
const CLIENT_TTL = 365 * 86400;
const CIMD_TTL = 3600;

export interface OAuthClient {
  client_id: string;
  client_name: string;
  redirect_uris: string[];
  created: string;
}
interface CodeGrant {
  uid: string;
  conn: string;
  clientId: string;
  redirectUri: string;
  challenge: string;
  scope: string;
  resource: string;
}
interface TokenGrant {
  uid: string;
  conn: string;
  clientId: string;
  scope: string;
  resource?: string;
}
export interface Connection {
  id: string;
  name: string;
  /** Where approvals go back to ("chatgpt.com"). */
  host: string;
  scope: string;
  at: string;
  usedAt?: string;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const rand = (n = 32) => randomBytes(n).toString("base64url");
const CLIENT = (id: string) => `oauthclient:${id.startsWith("https://") ? sha(id) : id}`;
const CODE = (c: string) => `oauthcode:${sha(c)}`;
const ACCESS = (t: string) => `oauthat:${sha(t)}`;
const REFRESH = (t: string) => `oauthrt:${sha(t)}`;
const CONNS = (uid: string) => `oauthconn:${uid}`;

export const issuer = (req: Request) => appUrl(req);
export const resourceUrl = (req: Request) => `${appUrl(req)}/api/mcp`;

export function authServerMetadata(req: Request) {
  const base = issuer(req);
  return {
    issuer: base,
    authorization_endpoint: `${base}/connect`,
    token_endpoint: `${base}/api/oauth/token`,
    registration_endpoint: `${base}/api/oauth/register`,
    revocation_endpoint: `${base}/api/oauth/revoke`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    scopes_supported: SCOPES,
    service_documentation: `${base}/connectors`,
    op_policy_uri: `${base}/privacy`,
    op_tos_uri: `${base}/terms`,
  };
}

export function resourceMetadata(req: Request) {
  const base = issuer(req);
  return {
    resource: resourceUrl(req),
    authorization_servers: [base],
    scopes_supported: SCOPES,
    bearer_methods_supported: ["header"],
    resource_name: "Coverage",
    resource_documentation: `${base}/connectors`,
    resource_policy_uri: `${base}/privacy`,
    resource_tos_uri: `${base}/terms`,
  };
}

/** The 401 an app reads to find out where to sign in. */
export function challenge(req: Request, hadToken: boolean) {
  const parts = [`resource_metadata="${appUrl(req)}/.well-known/oauth-protected-resource/api/mcp"`, `scope="${SCOPES.join(" ")}"`];
  if (hadToken) parts.unshift(`error="invalid_token"`, `error_description="The access token expired or was disconnected"`);
  return `Bearer ${parts.join(", ")}`;
}

/** RFC 6749 / 7591 errors, answered as 400 + {error}. */
export class OAuthError extends Error {
  constructor(
    public code: string,
    message = code,
  ) {
    super(message);
  }
}

export async function registerClient(body: { redirect_uris?: unknown; client_name?: unknown }) {
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.filter((u): u is string => typeof u === "string" && u.length <= 2000).slice(0, 10) : [];
  if (!uris.length || !uris.every(okRedirect)) throw new OAuthError("invalid_redirect_uri", "Redirect addresses must be https, or http on this computer.");
  const c: OAuthClient = {
    client_id: `cov_${rand(16)}`,
    client_name: typeof body.client_name === "string" && body.client_name.trim() ? body.client_name.trim().slice(0, 100) : "MCP client",
    redirect_uris: uris,
    created: new Date().toISOString(),
  };
  // A year from its last use (exchange() renews it), so an app in use never loses its registration.
  await db().set(CLIENT(c.client_id), c, { ex: CLIENT_TTL });
  return c;
}

const PRIVATE_IP = /^(0\.|10\.|127\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|::$|f[cd]|fe[89ab]|::ffff:)/i;

/** The client's own description at its client_id URL (public https only, no redirects, small, 5 seconds). */
async function fetchClientDocument(id: string): Promise<OAuthClient> {
  const u = assertPublicHttps(id, "The app's address");
  if (u.pathname === "/" || u.hash || u.username || u.password || u.port) throw new HttpError(400, "That app's id isn't a valid client document address.");
  const bad = (why: string) => new HttpError(400, `Couldn't check which app this is (${u.hostname}: ${why}).`);
  const ips = await lookup(u.hostname, { all: true }).catch(() => []);
  if (!ips.length || ips.some((x) => PRIVATE_IP.test(x.address))) throw bad("address not found");
  const res = await fetch(u, { headers: { Accept: "application/json" }, redirect: "error", signal: AbortSignal.timeout(5000), cache: "no-store" }).catch(() => {
    throw bad("no answer");
  });
  if (!res.ok) throw bad(`answered ${res.status}`);
  const text = await res.text();
  if (text.length > 20_000) throw bad("too big");
  let d: { client_id?: unknown; client_name?: unknown; redirect_uris?: unknown };
  try {
    d = JSON.parse(text);
  } catch {
    throw bad("not JSON");
  }
  const uris = Array.isArray(d.redirect_uris) ? d.redirect_uris.filter((x): x is string => typeof x === "string").slice(0, 20) : [];
  if (d.client_id !== id || !uris.length || !uris.every(okRedirect)) throw bad("the document doesn't match");
  return { client_id: id, client_name: typeof d.client_name === "string" ? d.client_name.slice(0, 100) : u.hostname, redirect_uris: uris, created: new Date().toISOString() };
}

export async function getClient(id: string): Promise<OAuthClient | null> {
  const saved = await db().get<OAuthClient>(CLIENT(id));
  if (saved || !id.startsWith("https://")) return saved ?? null;
  const c = await fetchClientDocument(id);
  await db().set(CLIENT(id), c, { ex: CIMD_TTL });
  return c;
}

export interface AuthRequest {
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  code_challenge_method?: string;
  response_type?: string;
  scope?: string;
  resource?: string;
}

/** Check an authorization request before showing the approval screen (and again when it's approved). */
export async function checkAuthRequest(req: Request, q: AuthRequest) {
  const c = await getClient(q.client_id);
  if (!c) throw new HttpError(400, "Coverage doesn't know this app anymore. Remove the Coverage connector in the app and add it again.");
  if (!matchRedirect(c.redirect_uris, q.redirect_uri)) throw new HttpError(400, "That app's return address doesn't match what it registered.");
  if ((q.response_type ?? "code") !== "code") throw new HttpError(400, "unsupported_response_type");
  if ((q.code_challenge_method ?? "S256") !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(q.code_challenge)) throw new HttpError(400, "PKCE (S256) is required.");
  if (!sameResource(q.resource, resourceUrl(req))) throw new HttpError(400, "This request is for a different server than Coverage.");
  return c;
}

/** The user said yes: remember the connection and make the one-time code. */
export async function approve(req: Request, user: User, c: OAuthClient, q: AuthRequest, canWrite: boolean) {
  const scope = grantedScopes(q.scope, canWrite);
  const conn: Connection = { id: rand(9), name: c.client_name, host: new URL(q.redirect_uri).hostname, scope, at: new Date().toISOString() };
  // One entry per app: approving it again replaces the old connection (and ends its tokens).
  const old = await listConnections(user.id);
  const same = old.filter((x) => x.name === conn.name && x.host === conn.host).map((x) => x.id);
  if (same.length) await db().hdel(CONNS(user.id), ...same);
  await db().hset(CONNS(user.id), { [conn.id]: conn });
  const code = rand();
  const g: CodeGrant = { uid: user.id, conn: conn.id, clientId: q.client_id, redirectUri: q.redirect_uri, challenge: q.code_challenge, scope, resource: resourceUrl(req) };
  await db().set(CODE(code), g, { ex: CODE_TTL });
  return code;
}

export async function listConnections(uid: string): Promise<Connection[]> {
  const all = (await db().hgetall<Record<string, Connection>>(CONNS(uid))) ?? {};
  return Object.values(all).sort((a, b) => b.at.localeCompare(a.at));
}
export async function disconnect(uid: string, id: string) {
  await db().hdel(CONNS(uid), id);
}
export const deleteConnections = (uid: string) => db().del(CONNS(uid));

async function issueTokens(g: TokenGrant) {
  const access = `cova_${rand()}`;
  const refresh = `covr_${rand()}`;
  await db().set(ACCESS(access), g, { ex: ACCESS_TTL });
  await db().set(REFRESH(refresh), g, { ex: REFRESH_TTL });
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL, refresh_token: refresh, scope: g.scope };
}

/** Its connection is still there (tokens from before 2026-12-24 name no user: the app connects again). */
const connected = async (g: { uid?: string; conn?: string }) => !!g.uid && !!g.conn && !!(await db().hget<Connection>(CONNS(g.uid), g.conn));

export async function exchange(req: Request, form: URLSearchParams) {
  const grant = form.get("grant_type");
  const clientId = form.get("client_id") ?? "";
  const wants = form.get("resource") ?? undefined;
  if (!sameResource(wants, resourceUrl(req))) throw new OAuthError("invalid_target", "This token would be for a different server.");
  if (grant === "authorization_code") {
    const g = await db().getdel<CodeGrant>(CODE(form.get("code") ?? ""));
    if (!g) throw new OAuthError("invalid_grant", "Code expired or already used.");
    if (g.clientId !== clientId || g.redirectUri !== (form.get("redirect_uri") ?? "")) throw new OAuthError("invalid_grant", "Client or redirect doesn't match.");
    if (createHash("sha256").update(form.get("code_verifier") ?? "").digest("base64url") !== g.challenge) throw new OAuthError("invalid_grant", "PKCE check failed.");
    if (!(await connected(g))) throw new OAuthError("invalid_grant", "Disconnected.");
    if (!clientId.startsWith("https://")) await db().expire(CLIENT(clientId), CLIENT_TTL);
    return issueTokens({ uid: g.uid, conn: g.conn, clientId, scope: g.scope, resource: g.resource });
  }
  if (grant === "refresh_token") {
    const rt = form.get("refresh_token") ?? "";
    const g = await db().get<TokenGrant & { used?: boolean }>(REFRESH(rt));
    if (!g || (clientId && g.clientId !== clientId)) throw new OAuthError("invalid_grant", "Refresh token expired or revoked.");
    if (!(await connected(g))) throw new OAuthError("invalid_grant", "Disconnected.");
    // Used once: it dies a minute from now (a second use inside that minute doesn't extend it).
    if (!g.used) await db().set(REFRESH(rt), { ...g, used: true }, { ex: REFRESH_GRACE });
    if (!g.clientId.startsWith("https://")) await db().expire(CLIENT(g.clientId), CLIENT_TTL);
    return issueTokens({ uid: g.uid, conn: g.conn, clientId: g.clientId, scope: g.scope, resource: g.resource });
  }
  throw new OAuthError("unsupported_grant_type");
}

export interface Caller {
  uid: string;
  user: User;
  /** The automatic-sending account (Google connection, scheduled sends), when there is one. */
  account: Account | null;
  scope: string;
}

/** Who a Bearer access token belongs to, or null. */
export async function callerFromBearer(req: Request): Promise<Caller | null> {
  const m = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(cova_[A-Za-z0-9_-]+)$/i);
  if (!m) return null;
  const g = await db().get<TokenGrant>(ACCESS(m[1]));
  if (!g?.uid || !g.conn || !sameResource(g.resource, resourceUrl(req))) return null;
  const [conn, user] = await Promise.all([db().hget<Connection>(CONNS(g.uid), g.conn), loadUser(g.uid)]);
  if (!conn || !user) return null;
  // "Last used" for Settings: at most one write a day.
  if (!conn.usedAt || Date.now() - Date.parse(conn.usedAt) > 86_400_000) await db().hset(CONNS(g.uid), { [conn.id]: { ...conn, usedAt: new Date().toISOString() } });
  return { uid: g.uid, user, account: user.accountId ? await loadAccount(user.accountId) : null, scope: g.scope };
}

/** RFC 7009. Revoking a refresh token ends the whole connection (that's what "disconnect" in the app sends). */
export async function revokeToken(token: string) {
  const g = await db().get<TokenGrant>(REFRESH(token));
  if (g?.uid && g.conn) await disconnect(g.uid, g.conn);
  await db().del(ACCESS(token), REFRESH(token));
}
