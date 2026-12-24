import { getSends, putSend, type Account } from "@/lib/server/accounts";
import { callerFromBearer, challenge, type Caller } from "@/lib/server/oauth";
import { trackStates } from "@/lib/server/gmailTrack";
import { pushDocs, readDocs } from "@/lib/server/userData";
import { createInvite } from "@/lib/server/invite";
import { readScheduled } from "@/lib/server/scheduled";
import { OAUTH_CORS, preflight } from "@/lib/server/cors";
import { isReviewUser } from "@/lib/server/review";
import { bookFrom, callTool, listTools, wantedDoc, type Book, type Live, type ToolContext } from "@/lib/connector";
import { inGmail } from "@/lib/handoff";
import { gmailDraftUrl } from "@/lib/gmailLinks";
import { SITE } from "@/lib/site";
import type { Docs } from "@/lib/syncDocs";

export const maxDuration = 60;

/**
 * The Coverage connector for ChatGPT, Claude and other AI apps (owner, 2026-10-22; reworked 2026-12-24): a remote MCP
 * server (Streamable HTTP, JSON answers, stateless). The tools are in lib/connector.ts and work on the user's synced
 * account data; this file is the protocol, who's calling, and the few things that need Google. Auth: lib/server/oauth.ts.
 */

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCTIONS =
  "Coverage is the user's recruiting tracker: the people they network with at banks and other firms, their to-dos, and their internship applications. " +
  "Look people up with search_people before changing anything about them, and use the ids it returns. Dates are in the user's time zone. " +
  "Coverage never sends an email from here; send_calendar_invite is the only tool that reaches someone else.";

type Json = Record<string, unknown>;
type Rpc = { id?: string | number | null; method?: string; params?: Json };
type RpcError = { code: number; message: string };

function contextFor(caller: Caller): ToolContext {
  const { uid, account: a } = caller;
  const sample = isReviewUser(uid);
  let book: Promise<Book> | undefined;
  let live: Promise<Live> | undefined;
  const need = (): Account => {
    if (!a) throw new Error("Google isn't connected to Coverage yet. Connect it in Coverage → Settings → Account.");
    return a;
  };
  const load = () =>
    (book ??= readDocs(uid, wantedDoc).then((raw) => bookFrom(Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, JSON.parse(v)])) as Docs)));
  const ctx: ToolContext = {
    now: Date.now(),
    tz: a?.tz || "America/Los_Angeles",
    scope: caller.scope,
    book: load,
    live: () =>
      (live ??= a
        ? trackStates(a.id).then((s) => Object.fromEntries(Object.entries(s).map(([id, x]) => [id, { lastEmailedAt: x.result.lastEmailedAt, lastHeardAt: x.result.lastHeardAt, repliedAt: x.result.repliedAt }])))
        : Promise.resolve({})),
    write: async (docs) => {
      await pushDocs(uid, Object.fromEntries(Object.entries(docs).map(([k, v]) => [k, JSON.stringify(v)])), []);
      book = undefined;
    },
    account: { gmail: a?.google?.email ?? null, replyTracking: !!a?.google?.read, calendar: !!a?.google?.calendar },
    google: {
      invite: async (e) => {
        // The app reviewers' sample account has no calendar: answer as usual, with nothing created or emailed.
        if (sample) return { link: undefined };
        return { link: (await createInvite(need(), e)).htmlLink };
      },
      cancel: async (draftId) => {
        if (sample) return;
        const acct = need();
        const s = (await getSends(acct.id))[draftId];
        if (!s || s.status !== "queued") throw new Error("Nothing queued with that draftId (it may have gone out already).");
        // "failed" so the dashboard clears it on its next sync and doesn't queue it again (api/server/sync skips non-queued).
        await putSend(acct.id, { ...s, status: "failed", doneAt: new Date().toISOString(), error: "Cancelled from a connected AI app" });
      },
      handoff: async () => {
        const items = (a?.handoff ?? []).filter((i) => Date.parse(i.at) > Date.now()).sort((x, y) => x.at.localeCompare(y.at));
        const fmt = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: ctx.tz, ...o }).format(new Date(iso));
        return {
          count: items.length,
          timeZone: ctx.tz,
          items: items.map((i) => ({
            name: i.name,
            to: i.to,
            email: i.step === 0 ? "First email" : i.step === -1 ? "Check-in" : `Follow-up #${i.step}`,
            subject: i.subject || undefined,
            sendAt: fmt(i.at, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
            gmailDate: fmt(i.at, { month: "short", day: "numeric", year: "numeric" }),
            gmailTime: fmt(i.at, { hour: "numeric", minute: "2-digit" }),
            draftUrl: gmailDraftUrl(i.messageId),
          })),
        };
      },
      checkScheduled: async () => {
        const off = { checked: false, why: "Coverage can't read this Gmail account. Reconnect Google in Coverage → Settings → Account and allow reading." };
        if (!a) return off;
        const r = await readScheduled(a);
        if (!r.read) return off;
        const at = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: ctx.tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
        const items = (a.handoff ?? []).filter((i) => Date.parse(i.at) > Date.now());
        const found = items.filter((i) => inGmail({ email: i.to, aliases: [] }, i.at, r.items));
        return {
          checked: true,
          found: found.map((i) => ({ name: i.name, sendAt: at(i.at) })),
          missing: items.filter((i) => !found.includes(i)).map((i) => ({ name: i.name, sendAt: at(i.at), draftUrl: gmailDraftUrl(i.messageId) })),
        };
      },
    },
  };
  return ctx;
}

async function handle(caller: Caller, m: Rpc): Promise<Json> {
  const p = m.params ?? {};
  switch (m.method) {
    case "initialize": {
      const asked = String(p.protocolVersion ?? "");
      const base = new URL(SITE.url).origin;
      return {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "coverage", title: "Coverage", version: "1.0.0", websiteUrl: `${base}/connectors`, icons: [{ src: `${base}/icon-512.png`, mimeType: "image/png", sizes: ["512x512"] }] },
        instructions: INSTRUCTIONS,
      };
    }
    case "ping":
      return {};
    case "tools/list":
      return { tools: listTools(caller.scope) };
    case "tools/call": {
      const name = String(p.name ?? "");
      try {
        return await callTool(contextFor(caller), name, (p.arguments as Json) ?? {});
      } catch (e) {
        if ((e as RpcError).code) throw e;
        // Only messages written for the user go back; anything unexpected is logged by name, never with their data.
        const known = e instanceof Error && e.constructor !== TypeError && e.constructor !== SyntaxError && e.constructor !== RangeError;
        if (!known) console.error(`[mcp] ${name}: ${(e as Error)?.name ?? "error"}`);
        return { content: [{ type: "text", text: known ? (e as Error).message : "Coverage couldn't do that just now. Try again." }], isError: true };
      }
    }
    default:
      throw Object.assign(new Error(`Method not found: ${m.method}`), { code: -32601 });
  }
}

const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
const headers = { ...OAUTH_CORS, "Cache-Control": "no-store" };

export async function POST(req: Request) {
  const caller = await callerFromBearer(req).catch(() => undefined);
  // Storage down isn't "signed out": a 401 there would make the app throw its connection away.
  if (caller === undefined) return Response.json(rpcError(null, -32603, "Coverage is briefly unavailable. Try again."), { status: 503, headers: { ...headers, "Retry-After": "30" } });
  if (!caller) return Response.json(rpcError(null, -32001, "Sign in to Coverage first."), { status: 401, headers: { ...headers, "WWW-Authenticate": challenge(req, !!req.headers.get("authorization")) } });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(rpcError(null, -32700, "Parse error"), { status: 400, headers });
  }
  const list = (Array.isArray(body) ? body.slice(0, 20) : [body]) as Rpc[];
  const out = [];
  for (const m of list) {
    if (!m || typeof m !== "object" || typeof m.method !== "string") {
      out.push(rpcError(null, -32600, "Invalid request"));
      continue;
    }
    if (m.id === undefined) continue; // notifications
    try {
      out.push({ jsonrpc: "2.0", id: m.id, result: await handle(caller, m) });
    } catch (e) {
      const code = (e as RpcError).code;
      out.push(rpcError(m.id, typeof code === "number" ? code : -32603, typeof code === "number" ? (e as Error).message : "Internal error"));
    }
  }
  if (!out.length) return new Response(null, { status: 202, headers });
  return Response.json(Array.isArray(body) ? out : out[0], { headers });
}

/** Streamable HTTP without a server-to-client stream: 405 tells the app so (it carries on with POST). */
export function GET() {
  return new Response("This address is for AI apps (MCP over POST). To connect one: /connectors", { status: 405, headers: { ...OAUTH_CORS, Allow: "POST, OPTIONS" } });
}
export const OPTIONS = preflight;
