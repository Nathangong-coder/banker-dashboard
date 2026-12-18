"use client";

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import Link from "@/components/Link";
import { Button, Card, Input, toast } from "@/components/ui";
import { ObjectHeader } from "@/components/crm";
import { adminCall, useAdminData } from "@/components/adminData";

/**
 * Who's an admin (owner, 2026-12-17: "a special page to myself that manages admin permissions & who is admin based
 * on email"). Only the owner (COVERAGE_OWNER_EMAILS on the server) sees or changes this; admins can't add admins.
 */
export default function AdminPeoplePage() {
  const { data, error, reload } = useAdminData();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (key: string, body: Record<string, unknown>, ok: string) => {
    setBusy(key);
    try {
      await adminCall(body);
      toast.ok(ok);
      setEmail("");
      await reload();
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  if (!data || data.role !== "owner")
    return (
      <div className="mx-auto max-w-lg p-6">
        <Card className="p-5 text-[13px]">{!data && !error ? "Checking who you are…" : "Only the owner manages admins."}</Card>
      </div>
    );
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 p-3">
      <ObjectHeader
        icon={<ShieldCheck className="size-4" />}
        eyebrow="Admin"
        title="Who's an admin"
        actions={
          <Link href="/admin" className="inline-flex h-8 items-center rounded border border-line-2 bg-panel px-3 text-[13px] font-medium text-brass-ink hover:bg-hover">
            Back to admin
          </Link>
        }
      />
      <Card className="grid gap-3 p-4 text-[13px]">
        <p className="text-ink-2">
          Admins see every user, the waitlist, AI usage, and can post a message to everyone. Only you (the owner) can add or remove admins. Admin access follows
          the Google email: it starts the next time they open a page.
        </p>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (valid) void act("add", { action: "addAdmin", email: email.trim() }, `${email.trim()} is an admin now.`);
          }}
        >
          <label className="grid gap-1 text-[12px] text-muted">
            Google email
            <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className="h-8 w-72 max-w-full" />
          </label>
          <Button type="submit" variant="primary" loading={busy === "add"} disabled={!valid}>
            Make admin
          </Button>
        </form>
        <div className="overflow-x-auto rounded border border-line">
          <table className="w-full">
            <thead className="bg-subtle">
              <tr>
                <th className="px-3 py-2 text-left text-[12px] font-semibold text-muted">Email</th>
                <th className="px-3 py-2 text-left text-[12px] font-semibold text-muted">Role</th>
                <th className="px-3 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {(data.owners ?? []).map((e) => (
                <tr key={`o${e}`} className="border-t border-line">
                  <td className="px-3 py-2 font-semibold">{e}</td>
                  <td className="px-3 py-2">Owner (set on the server)</td>
                  <td />
                </tr>
              ))}
              {(data.admins ?? []).map((e) => (
                <tr key={e} className="border-t border-line">
                  <td className="px-3 py-2 font-semibold">{e}</td>
                  <td className="px-3 py-2">Admin</td>
                  <td className="px-3 py-2 text-right">
                    <Button size="sm" variant="danger" loading={busy === e} onClick={() => void act(e, { action: "removeAdmin", email: e }, `${e} isn't an admin anymore.`)}>
                      Remove
                    </Button>
                  </td>
                </tr>
              ))}
              {!data.admins?.length && (
                <tr className="border-t border-line">
                  <td colSpan={3} className="px-3 py-4 text-center text-muted">
                    No other admins yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
