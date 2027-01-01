import { NextResponse, type NextRequest } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

/**
 * Abuse protection for the API (the app has no public forms; its API routes are what a bot could hammer): per-IP rate
 * limits in Upstash Redis. QStash's signed job calls, Twilio's signed webhook and Google's OAuth callback are exempt (shared IPs / one-shot).
 * Without Redis configured (local dev) everything passes.
 */

const url = process.env.KV_REST_API_URL;
const token = process.env.KV_REST_API_TOKEN;
const redis = url && token ? new Redis({ url, token }) : null;
// Fixed windows: one Redis call per request. The ephemeral cache answers repeat offenders without Redis at all.
const cache = new Map();
const general = redis && new Ratelimit({ redis, limiter: Ratelimit.fixedWindow(120, "1 m"), prefix: "rl:api", ephemeralCache: cache });
// Creating a server account / starting Google sign-in / the reviewers' test login: rare for real users.
const signup = redis && new Ratelimit({ redis, limiter: Ratelimit.fixedWindow(10, "1 h"), prefix: "rl:signup", ephemeralCache: cache });
// Sends a message to an arbitrary channel (ntfy / SMS / WhatsApp): keep it from being an open relay.
const notify = redis && new Ratelimit({ redis, limiter: Ratelimit.fixedWindow(30, "10 m"), prefix: "rl:notify", ephemeralCache: cache });
// The phone capture page / share sheet (info sessions): a handful of photos per event.
const capture = redis && new Ratelimit({ redis, limiter: Ratelimit.fixedWindow(60, "10 m"), prefix: "rl:capture", ephemeralCache: cache });

// Twilio's webhook is signature-checked and retried from shared Twilio IPs.
const EXEMPT = ["/api/server/run-send", "/api/server/tick", "/api/server/google/callback", "/api/server/twilio/inbound", "/api/server/twilio/voice", "/api/server/run-reply", "/api/server/run-digest", "/api/gmail/push"];
const isCapture = (path: string) => path.startsWith("/api/server/capture") || path.startsWith("/api/capture-share");

/**
 * Account sync gets its own limit without Redis (owner, 2026-11-23: one tab pulled every ~2.5 s for an hour): at most
 * 30 sync calls a minute per IP, counted in memory on each server instance (Fluid compute reuses instances, so it
 * catches a runaway tab; the browser backs off on a 429 and retries 15 s → 15 min).
 */
const syncHits = new Map<string, { n: number; start: number }>();
function syncLimited(ip: string) {
  const now = Date.now();
  const h = syncHits.get(ip);
  if (!h || now - h.start > 60_000) {
    if (syncHits.size > 5000) syncHits.clear();
    syncHits.set(ip, { n: 1, start: now });
    return false;
  }
  return ++h.n > 30;
}

/**
 * The phone app's web preview (Expo on another local port) calls the API cross-origin. Native apps send no Origin and
 * need none of this. Only localhost origins, only the routes the app uses; its session rides in a header, never a cookie.
 */
const APP_PATHS = ["/api/sync/pull", "/api/sync/push", "/api/auth/me", "/api/auth/dev", "/api/auth/signout", "/api/auth/delete", "/api/auth/mobile/", "/api/mobile/"];
const appPreview = (req: NextRequest) => {
  const o = req.headers.get("origin") ?? "";
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o) && APP_PATHS.some((p) => req.nextUrl.pathname.startsWith(p)) ? o : null;
};
const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": origin,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, x-coverage-session",
  Vary: "Origin",
});

export async function proxy(req: NextRequest) {
  const preview = appPreview(req);
  if (preview && req.method === "OPTIONS") return new NextResponse(null, { status: 204, headers: corsHeaders(preview) });
  const res = await guard(req);
  if (preview) for (const [k, v] of Object.entries(corsHeaders(preview))) res.headers.set(k, v);
  return res;
}

async function guard(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (path.startsWith("/api/sync/")) {
    const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
    if (syncLimited(ip)) return NextResponse.json({ error: "Syncing too often. Coverage will try again shortly." }, { status: 429, headers: { "Retry-After": "60" } });
  }
  // Account sync and the session check run every couple of minutes per open tab and require a signed-in session
  // already, so they skip the per-IP limiter (it cost 1-2 Redis commands per call; owner hit the Upstash limit).
  if (!general || EXEMPT.includes(path) || path.startsWith("/api/sync/") || path.startsWith("/api/o/") || path === "/api/auth/me") return NextResponse.next();
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
  const limiter = path === "/api/server/google/start" || (path === "/api/auth/review" && req.method === "POST") ? signup! : path === "/api/notify" ? notify! : isCapture(path) ? capture! : general;
  try {
    const r = await limiter.limit(ip);
    if (!r.success) {
      const retry = Math.max(1, Math.ceil((r.reset - Date.now()) / 1000));
      return NextResponse.json(
        { error: `Too many requests. Try again in ${retry < 90 ? `${retry} seconds` : `${Math.ceil(retry / 60)} minutes`}.` },
        { status: 429, headers: { "Retry-After": String(retry), "X-RateLimit-Limit": String(r.limit), "X-RateLimit-Remaining": "0" } },
      );
    }
  } catch {
    // Redis down: fail open rather than take the app down with it.
  }
  return NextResponse.next();
}

export const config = { matcher: "/api/:path*" };
