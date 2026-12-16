"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BookUser, Download, ExternalLink, Search } from "lucide-react";
import { useStore } from "@/lib/store";
import { TIE_LABEL, filterRolodex, rolodex, rolodexCsv, type RolodexEntry, type Tie } from "@/lib/rolodex";
import { Button, Card, Empty, Input, PageHeader, Select } from "@/components/ui";
import { Tabs } from "@/components/crm";
import { Cell, ListTable, NameCell, Row } from "@/components/FollowupsUi";

const ago = (iso?: string) => {
  if (!iso) return "—";
  const days = Math.round((Date.now() - Date.parse(iso)) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : days < 60 ? `${days} days ago` : new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
const md = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "numeric", day: "numeric", year: "2-digit" }) : "");

/** What the relationship is, in one line: "Talked · 2 chats, last 11/6 · first wrote 11/2". */
function tieLine(e: RolodexEntry) {
  const bits = [TIE_LABEL[e.tie]];
  if (e.referredTo.length) bits.push(`to ${e.referredTo.join(", ")}`);
  if (e.chats) bits.push(`${e.chats} chat${e.chats === 1 ? "" : "s"}${e.lastChat ? `, last ${md(e.lastChat)}` : ""}`);
  if (e.callAhead) bits.push(`call booked ${new Date(e.callAhead).toLocaleDateString(undefined, { weekday: "short", month: "numeric", day: "numeric" })}`);
  if (e.firstReply) bits.push(`first wrote ${md(e.firstReply)}`);
  return bits.join(" · ");
}

/**
 * Rolodex (owner, 2026-12-15: "a rolodex of contacts for people that did respond to me (that will be important
 * later)"; docs/DESIGN.md L-1): everyone who wrote back, met you or referred you, strongest tie first.
 */
export default function RolodexPage() {
  const router = useRouter();
  const contacts = useStore((s) => s.contacts);
  const all = useMemo(() => rolodex(contacts), [contacts]);
  const [tie, setTie] = useState<Tie | "all">("all");
  const [q, setQ] = useState("");
  const [bank, setBank] = useState("");
  const banks = useMemo(() => [...new Set(all.map((e) => e.c.bank).filter(Boolean))].sort(), [all]);
  const shown = useMemo(() => filterRolodex(all, { q, tie, bank: bank || undefined }), [all, q, tie, bank]);
  const count = (t: Tie | "all") => (t === "all" ? all.length : all.filter((e) => e.tie === t).length);

  const download = () => {
    const blob = new Blob([rolodexCsv(shown)], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `rolodex-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <>
      <PageHeader
        title="Rolodex"
        sub="Everyone who wrote back, met you or referred you, from your email conversations, chats and referrals."
        right={
          <Button icon={<Download className="size-3.5" />} disabled={!shown.length} onClick={download}>
            Export CSV
          </Button>
        }
      />
      <Tabs
        className="my-3"
        value={tie}
        onChange={setTie}
        tabs={(["all", "referred", "talked", "replied"] as const).map((t) => ({ id: t, label: t === "all" ? "Everyone" : TIE_LABEL[t], count: count(t) }))}
      />
      <Card>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, bank, team, school, notes" className="pl-8" aria-label="Search the rolodex" />
          </div>
          <Select value={bank} onChange={(e) => setBank(e.target.value)} aria-label="Bank" className="w-auto">
            <option value="">All banks</option>
            {banks.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
          <span className="num text-[12px] text-muted">
            {shown.length} {shown.length === 1 ? "person" : "people"} · {new Set(shown.map((e) => e.c.bank)).size} banks
          </span>
        </div>
        {shown.length === 0 ? (
          <Empty icon={<BookUser className="size-6" />} title={all.length ? "Nobody matches" : "Nobody has written back yet"}>
            {all.length ? "Try another search or tab." : "People show up here once they reply, you talk, or they refer you."}
          </Empty>
        ) : (
          <ListTable head={["Person", "Reach them", "Relationship", "Last contact"]}>
            {shown.map((e) => (
              <Row key={e.c.id}>
                <Cell main>
                  <NameCell
                    name={e.c.name}
                    sub={[e.c.position, e.c.bank, [e.c.location || (e.c.region !== "Other" ? e.c.region : ""), e.c.team].filter(Boolean).join(" · ")].filter(Boolean).join(" · ")}
                    onOpen={() => router.push(`/person?id=${encodeURIComponent(e.c.id)}`)}
                  />
                </Cell>
                <Cell className="text-[12.5px]">
                  {e.c.email && (
                    <a href={`mailto:${e.c.email}`} className="block truncate text-brass-ink hover:underline lg:max-w-[240px]">
                      {e.c.email}
                    </a>
                  )}
                  <div className="flex gap-3 text-muted">
                    {e.c.phone && <span className="num">{e.c.phone}</span>}
                    {e.c.linkedin && (
                      <a href={e.c.linkedin} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-brass-ink hover:underline">
                        LinkedIn <ExternalLink className="size-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </Cell>
                <Cell className="max-w-[440px] text-[12.5px]">
                  <div className="text-ink-2">
                    {tieLine(e)}
                    {e.flags.length > 0 && <span className="text-muted"> · {e.flags.join(", ")}</span>}
                  </div>
                  {e.note && <div className="truncate text-[12px] text-muted" title={e.note}>{e.note}</div>}
                </Cell>
                <Cell className="num text-[12px] whitespace-nowrap text-muted">
                  {ago(e.lastContact)}
                  {e.next && <div className="text-amber">{e.next}</div>}
                </Cell>
              </Row>
            ))}
          </ListTable>
        )}
      </Card>
    </>
  );
}
