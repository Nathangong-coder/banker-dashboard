"use client";

import { useMemo, useState } from "react";
import { ShieldCheck } from "lucide-react";
import Link from "@/components/Link";
import { Button, Card, Input, toast } from "@/components/ui";
import { Tabs } from "@/components/crm";
import { ObjectHeader } from "@/components/crm";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/util";
import { adminCall, useAdminData, type AdminData, type UsageRow } from "@/components/adminData";

/**
 * Admin (owner, 2026-12-17): who signed up, the sign-up cap + waitlist, AI usage across every account, and a
 * message bar for everyone. Admins only (the server checks: lib/server/admin.ts#requireAdmin); the owner also gets
 * "Who's an admin" (/admin/people).
 */

const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "—");
const money = (n: number) => (n < 0.01 ? (n > 0 ? "<$0.01" : "$0") : `$${n.toFixed(2)}`);
const tokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n));

type Tab = "users" | "waitlist" | "ai" | "message";

export default function AdminPage() {
  const mode = useSession((s) => s.mode);
  const role = useSession((s) => s.user?.role ?? null);
  const { data, error, reload } = useAdminData();
  const [tab, setTab] = useState<Tab>("users");
  const waiting = useMemo(() => (data?.waitlist ?? []).filter((w) => !w.approvedAt), [data]);

  if (mode !== "account" || (!role && !data))
    return (
      <div className="mx-auto max-w-lg p-6">
        <Card className="p-5 text-[13px]">
          {mode === "loading" ? "Checking who you are…" : error ?? "This page is for Coverage admins. Sign in with an admin's Google account."}
        </Card>
      </div>
    );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 p-3">
      <ObjectHeader
        icon={<ShieldCheck className="size-4" />}
        eyebrow="Admin"
        title="Coverage admin"
        actions={
          data?.role === "owner" ? (
            <Link href="/admin/people" className="inline-flex h-8 items-center rounded border border-line-2 bg-panel px-3 text-[13px] font-medium text-brass-ink hover:bg-hover">
              Who&apos;s an admin
            </Link>
          ) : undefined
        }
      />
      {error && <Card className="p-3 text-[13px] text-red">{error}</Card>}
      {data && (
        <Card>
          <div className="kpi-strip border-b border-line">
            <Kpi label="Users" value={`${data.users.length} / ${data.cap}`} sub={data.users.length >= data.cap ? "full: new sign-ups wait" : `${data.cap - data.users.length} spots left`} />
            <Kpi label="Waitlist" value={String(waiting.length)} />
            <Kpi label="AI, last 30 days" value={money(data.ai.byModel.reduce((a, r) => a + r.cost, 0))} sub={`${tokens(data.ai.byModel.reduce((a, r) => a + r.tokens, 0))} tokens`} />
          </div>
          <Tabs<Tab>
            value={tab}
            onChange={setTab}
            className="px-2"
            tabs={[
              { id: "users", label: "Users", count: data.users.length },
              { id: "waitlist", label: "Waitlist", count: waiting.length },
              { id: "ai", label: "AI usage" },
              { id: "message", label: "Message to everyone" },
            ]}
          />
          {tab === "users" && <Users data={data} />}
          {tab === "waitlist" && <Waitlist data={data} reload={reload} />}
          {tab === "ai" && <Ai data={data} />}
          {tab === "message" && <Message data={data} reload={reload} />}
        </Card>
      )}
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0 flex-1 px-4 py-2">
      <div className="truncate text-[12px] text-muted">{label}</div>
      <div className="flex min-w-0 items-baseline gap-2">
        <span className="num text-[18px] leading-tight font-semibold whitespace-nowrap text-ink">{value}</span>
        {sub && <span className="min-w-0 truncate text-[12px] text-muted">{sub}</span>}
      </div>
    </div>
  );
}

const th = "px-3 py-2 text-left text-[12px] font-semibold text-muted";
const td = "px-3 py-2 align-top whitespace-nowrap";

function Users({ data }: { data: AdminData }) {
  const [q, setQ] = useState("");
  const rows = data.users.filter((u) => !q || `${u.email} ${u.name ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <span className="text-[12px] text-muted">Newest sign-in first. AI usage is what each account&apos;s own browser counted and synced.</span>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" aria-label="Search users" className="h-8 w-full sm:w-56" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-subtle">
            <tr>
              <th className={th}>Person</th>
              <th className={th}>Joined</th>
              <th className={th}>Last sign-in</th>
              <th className={cn(th, "text-right")}>AI calls</th>
              <th className={cn(th, "text-right")}>Tokens</th>
              <th className={cn(th, "text-right")}>Est. cost</th>
              <th className={th}>Google connected</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.email} className="border-t border-line hover:bg-subtle">
                <td className={td}>
                  <div className="font-semibold text-ink">{u.name ?? u.email}</div>
                  {u.name && <div className="text-[12px] text-muted">{u.email}</div>}
                </td>
                <td className={td}>{day(u.createdAt)}</td>
                <td className={td}>{day(u.lastSignInAt)}</td>
                <td className={cn(td, "num text-right")}>{u.ai.calls}</td>
                <td className={cn(td, "num text-right")}>{tokens(u.ai.tokens)}</td>
                <td className={cn(td, "num text-right")}>{money(u.ai.cost)}</td>
                <td className={td}>{u.sending ? "Yes" : "No"}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={7} className="px-3 py-6 text-center text-muted">
                  {q ? "Nobody matches." : "Nobody has signed up yet."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Waitlist({ data, reload }: { data: AdminData; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [cap, setCap] = useState(String(data.cap));
  const act = async (key: string, body: Record<string, unknown>, ok: string) => {
    setBusy(key);
    try {
      await adminCall(body);
      toast.ok(ok);
      await reload();
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="grid gap-3 p-3">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const n = Number(cap);
          if (Number.isInteger(n) && n > 0) void act("cap", { action: "cap", cap: n }, `Sign-ups capped at ${n}.`);
        }}
      >
        <label className="grid gap-1 text-[12px] text-muted">
          Sign-up cap (accounts)
          <Input type="number" min={1} value={cap} onChange={(e) => setCap(e.target.value)} className="h-8 w-28" disabled={data.capFromEnv} />
        </label>
        <Button type="submit" loading={busy === "cap"} disabled={data.capFromEnv || cap === String(data.cap)}>
          Save cap
        </Button>
        <span className="text-[12px] text-muted">
          {data.capFromEnv ? "Set by the server's COVERAGE_SIGNUP_CAP for now." : "New Google accounts past the cap join the waitlist. People already in always get in."}
        </span>
      </form>
      <div className="overflow-x-auto rounded border border-line">
        <table className="w-full text-[13px]">
          <thead className="bg-subtle">
            <tr>
              <th className={th}>#</th>
              <th className={th}>Email</th>
              <th className={th}>Joined the list</th>
              <th className={th}>Status</th>
              <th className={th}>
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.waitlist.map((w, i) => (
              <tr key={w.email} className="border-t border-line">
                <td className={cn(td, "num text-muted")}>{i + 1}</td>
                <td className={td}>
                  <div className="font-semibold text-ink">{w.email}</div>
                  {w.name && <div className="text-[12px] text-muted">{w.name}</div>}
                </td>
                <td className={td}>{day(w.at)}</td>
                <td className={td}>{w.approvedAt ? `Let in ${day(w.approvedAt)}: they can sign in now` : "Waiting"}</td>
                <td className={cn(td, "text-right whitespace-nowrap")}>
                  {!w.approvedAt && (
                    <Button size="sm" loading={busy === w.email} onClick={() => void act(w.email, { action: "approve", email: w.email }, `${w.email} can sign in now.`)}>
                      Let in
                    </Button>
                  )}{" "}
                  <Button size="sm" variant="ghost" onClick={() => void act(`x${w.email}`, { action: "unlist", email: w.email }, `${w.email} removed from the list.`)}>
                    Remove
                  </Button>
                </td>
              </tr>
            ))}
            {!data.waitlist.length && (
              <tr>
                <td colSpan={5} className="px-3 py-6 text-center text-muted">
                  Nobody is waiting.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-[12px] text-muted">Letting someone in doesn&apos;t email them yet: tell them to sign in with that Google account.</p>
    </div>
  );
}

function UsageTable({ title, rows }: { title: string; rows: UsageRow[] }) {
  return (
    <div className="min-w-0 rounded border border-line">
      <div className="border-b border-line px-3 py-2 text-[13px] font-semibold">{title}</div>
      <table className="w-full text-[13px]">
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-line first:border-t-0">
              <td className={cn(td, "max-w-[220px] truncate")} title={r.label}>
                {r.label}
              </td>
              <td className={cn(td, "num text-right text-muted")}>{r.calls} calls</td>
              <td className={cn(td, "num text-right text-muted")}>{tokens(r.tokens)}</td>
              <td className={cn(td, "num text-right")}>{r.unpriced && r.cost === 0 ? "no price" : money(r.cost)}</td>
            </tr>
          ))}
          {!rows.length && (
            <tr>
              <td className="px-3 py-6 text-center text-muted">No AI calls in the last 30 days.</td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function Ai({ data }: { data: AdminData }) {
  return (
    <div className="grid gap-3 p-3">
      <p className="text-[12px] text-muted">
        Every account together, last 30 days. Costs are estimates from list prices; people bring their own AI keys, so this is what it costs them, not you.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        <UsageTable title="By model" rows={data.ai.byModel} />
        <UsageTable title="By task" rows={data.ai.byTask} />
      </div>
    </div>
  );
}

function Message({ data, reload }: { data: AdminData; reload: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async (body: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try {
      await adminCall(body);
      toast.ok(ok);
      setText("");
      setLink("");
      await reload();
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-3 p-3">
      <div className="rounded border border-line bg-subtle p-3 text-[13px]">
        <div className="text-[12px] text-muted">Showing now</div>
        {data.announcement ? (
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <span>
              {data.announcement.text}
              {data.announcement.link && <span className="text-muted"> · {data.announcement.link}</span>}
              <span className="block text-[12px] text-muted">
                Posted {day(data.announcement.at)} by {data.announcement.by}
              </span>
            </span>
            <Button size="sm" variant="danger" loading={busy} onClick={() => void send({ action: "unannounce" }, "Message taken down.")}>
              Take it down
            </Button>
          </div>
        ) : (
          <div className="mt-1 text-muted">Nothing. Everyone sees a message as a bar under the header until they close it.</div>
        )}
      </div>
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) void send({ action: "announce", text: text.trim(), link: link.trim() || undefined }, "Message is up for everyone.");
        }}
      >
        <label className="grid gap-1 text-[12px] text-muted">
          Message (one or two sentences)
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={400} rows={2} className="rounded border border-line-2 bg-panel px-2.5 py-1.5 text-[13px] text-ink focus-visible:outline-2 focus-visible:outline-brass-strong" />
        </label>
        <label className="grid gap-1 text-[12px] text-muted">
          Link (optional: a page here like /extension, or an https address)
          <Input value={link} onChange={(e) => setLink(e.target.value)} className="h-8" />
        </label>
        <div>
          <Button type="submit" variant="primary" loading={busy} disabled={!text.trim()}>
            {data.announcement ? "Replace the message" : "Post to everyone"}
          </Button>
        </div>
      </form>
    </div>
  );
}
