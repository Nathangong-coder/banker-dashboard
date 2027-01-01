"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BookUser, ChevronDown, Download, ExternalLink, Search } from "lucide-react";
import { useStore } from "@/lib/store";
import { CIRCLE_LABEL, GROUPS, TIE_LABEL, filterRolodex, rolodex, rolodexCsv, rolodexLeftOut, rolodexStats, sectionsOf, type Circle, type RolodexEntry, type RolodexGroup } from "@/lib/rolodex";
import { NO_MEETINGS, withoutInterviewer, type MeetingRec } from "@/lib/meetings";
import { addInterviewer } from "@/lib/meetingActions";
import { canonBank } from "@/lib/banks";
import { AddContactModal } from "@/components/AddContact";
import { Button, Card, Empty, Input, Kpi, Menu, PageHeader, Select, toast } from "@/components/ui";
import type { Contact } from "@/lib/types";
import { Tabs } from "@/components/crm";
import { Cell, ListTable, NameCell, Notice, Row } from "@/components/FollowupsUi";

const ago = (iso?: string) => {
  if (!iso) return "—";
  const days = Math.round((Date.now() - Date.parse(iso)) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : days < 60 ? `${days} days ago` : new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
};
const md = (iso?: string) => (iso ? new Date(iso).toLocaleDateString(undefined, { month: "numeric", day: "numeric", year: "2-digit" }) : "");

/** What the relationship is, in one line: "Talked · 2 chats, last 11/6 · first wrote 11/2". */
function tieLine(e: RolodexEntry) {
  const when = e.interviewed && `interviewed you ${md(e.interviewed.at)}${e.interviewed.round ? ` (${e.interviewed.round.toLowerCase()})` : ""}`;
  const bits = [e.circle === "network" ? TIE_LABEL[e.tie] : e.circle === "hr" ? (e.role ?? "HR & recruiting") : when ? `I${when.slice(1)}` : "Interviewed you"];
  if (e.circle !== "network" && e.tie === "referred") bits.push("referred you");
  if (when && e.circle !== "interviewer") bits.push(when);
  if (e.referredTo.length) bits.push(`to ${e.referredTo.join(", ")}`);
  if (e.chats) bits.push(`${e.chats} chat${e.chats === 1 ? "" : "s"}${e.lastChat ? `, last ${md(e.lastChat)}` : ""}`);
  if (e.callAhead) bits.push(`call booked ${new Date(e.callAhead).toLocaleDateString(undefined, { weekday: "short", month: "numeric", day: "numeric" })}`);
  if (e.firstReply) bits.push(`first wrote ${md(e.firstReply)}`);
  return bits.join(" · ");
}

/**
 * Rolodex (owner, 2026-12-15: "a rolodex of contacts for people that did respond to me (that will be important
 * later)"; docs/DESIGN.md L-1): everyone who wrote back, met you, referred you or interviewed you. It sorts itself into
 * your networking, interviewers and HR, each person once, so the counts add up (owner, 2027-01-01).
 */
export default function RolodexPage() {
  const router = useRouter();
  const contacts = useStore((s) => s.contacts);
  const meetings = useStore((s) => s.coverage.meetings) ?? NO_MEETINGS;
  // One "now" for the visit: the list, the counts and "left out" agree with each other.
  const [now] = useState(() => Date.now());
  const all = useMemo(() => rolodex(contacts, now, meetings), [contacts, now, meetings]);
  const leftOut = useMemo(() => rolodexLeftOut(contacts, now, meetings), [contacts, now, meetings]);
  const stats = useMemo(() => rolodexStats(all), [all]);
  const nameless = useMemo(() => withoutInterviewer(meetings, contacts, now), [meetings, contacts, now]);
  const update = useStore((s) => s.updateContact);
  const [showLeft, setShowLeft] = useState(false);
  /** Your mark on someone (referred you, where they're filed, left out), with Undo. */
  const mark = (c: Contact, patch: Pick<Partial<Contact>, "rolodex" | "rolodexAs">, said: string) => {
    const before = { rolodex: c.rolodex, rolodexAs: c.rolodexAs };
    update(c.id, patch, { at: new Date().toISOString(), type: "note", note: `Rolodex: ${said}` });
    toast.ok(`${c.name}: ${said}`, [{ label: "Undo", onClick: () => update(c.id, before) }]);
  };
  const file = (e: RolodexEntry, to: Circle) => e.circle !== to && { label: `Move to ${CIRCLE_LABEL[to]}`, onClick: () => mark(e.c, { rolodexAs: to, rolodex: e.c.rolodex === "hide" ? undefined : e.c.rolodex }, `moved to ${CIRCLE_LABEL[to]}`) };
  const [group, setGroup] = useState<RolodexGroup | "all">("all");
  const [by, setBy] = useState<"how" | "bank">("how");
  const [q, setQ] = useState("");
  const [bank, setBank] = useState("");
  const banks = useMemo(() => [...new Set(all.map((e) => e.c.bank).filter(Boolean))].sort(), [all]);
  const shown = useMemo(() => filterRolodex(all, { q, group, bank: bank || undefined }), [all, q, group, bank]);
  const sections = useMemo(() => sectionsOf(shown, by), [shown, by]);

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
        sub="Find anyone you know and how you know them."
        right={
          <Button icon={<Download className="size-3.5" />} disabled={!shown.length} onClick={download}>
            Export CSV
          </Button>
        }
      />
      {all.length > 0 && (
        <div className="kpi-strip mt-3">
          <Kpi label="People" value={stats.people} sub={`at ${stats.banks} ${stats.banks === 1 ? "bank" : "banks"}`} />
          <Kpi label="From networking" value={stats.network} />
          <Kpi label="Interviewed you" value={stats.groups.interviewer} sub={stats.knewAndInterviewed ? `+${stats.knewAndInterviewed} from networking` : undefined} />
          <Kpi label="HR & recruiting" value={stats.groups.hr} />
        </div>
      )}
      <NoInterviewer recs={nameless} contacts={contacts} />
      <Tabs
        className="mb-3"
        value={group}
        onChange={setGroup}
        tabs={[{ id: "all" as const, label: "Everyone", count: stats.people }, ...GROUPS.map((g) => ({ id: g.id, label: g.label, count: stats.groups[g.id] }))]}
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
          <Select value={by} onChange={(e) => setBy(e.target.value as "how" | "bank")} aria-label="Sort people into" className="w-auto">
            <option value="how">Grouped by how you know them</option>
            <option value="bank">Grouped by bank</option>
          </Select>
          <span className="num text-[12px] text-muted">
            {shown.length} {shown.length === 1 ? "person" : "people"} · {rolodexStats(shown).banks} banks
          </span>
        </div>
        {shown.length === 0 ? (
          <Empty icon={<BookUser className="size-6" />} title={all.length ? "Nobody matches" : "Nobody has written back yet"}>
            {all.length ? "Try another search or tab." : "People show up here once they reply, you talk, or they refer or interview you."}
          </Empty>
        ) : (
          <ListTable head={["Person", "Reach them", "Relationship", "Last contact", ""]}>
            {sections.map((sec) => (
                <Group key={sec.id} title={sec.title} hint={sec.hint} count={sec.rows.length} show={group === "all" || by === "bank"}>
                  {sec.rows.map((e) => (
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
                      <Cell className="max-w-[440px] text-[12.5px] max-lg:min-w-0 max-lg:max-w-none max-lg:basis-full">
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
                      <Cell shrink>
                        <Menu
                          label={`More for ${e.c.name}`}
                          items={[
                            e.tie !== "referred" && { label: "They referred me", hint: "Passed your resume along, introduced you", onClick: () => mark(e.c, { rolodex: "referred", rolodexAs: undefined }, "marked as referred you") },
                            e.tie === "referred" && !e.c.referral && { label: "Not a referral", onClick: () => mark(e.c, { rolodex: "show" }, "not a referral") },
                            "divider",
                            file(e, "network"),
                            file(e, "interviewer"),
                            file(e, "hr"),
                            e.c.rolodexAs && { label: "Sort automatically again", onClick: () => mark(e.c, { rolodexAs: undefined }, "sorted automatically again") },
                            "divider",
                            { label: "Remove from Rolodex", hint: "A shared inbox, or not someone you know", onClick: () => mark(e.c, { rolodex: "hide" }, "removed from the Rolodex") },
                          ]}
                        />
                      </Cell>
                    </Row>
                  ))}
                </Group>
            ))}
          </ListTable>
        )}
      </Card>
      {leftOut.length > 0 && (
        <div className="mt-3 rounded-lg border border-line bg-panel">
          <button type="button" onClick={() => setShowLeft((x) => !x)} aria-expanded={showLeft} className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[13px]">
            <ChevronDown className={`size-4 text-muted transition-transform ${showLeft ? "" : "-rotate-90"}`} aria-hidden="true" />
            <span className="font-semibold">Left out</span>
            <span className="num text-muted">{leftOut.length}</span>
            <span className="text-[12px] text-muted">Shared inboxes and people you removed</span>
          </button>
          {showLeft && (
            <ul className="divide-y divide-line border-t border-line text-[13px]">
              {leftOut.map(({ c, why }) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
                  <span className="font-medium">{c.name}</span>
                  <span className="text-[12px] text-muted">{c.bank}</span>
                  <span className="text-[12px] text-muted">· {why}</span>
                  <button type="button" onClick={() => mark(c, { rolodex: "show" }, "put back in the Rolodex")} className="ml-auto text-[12px] font-medium text-brass-ink hover:underline">
                    Put back
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}

/** Interviews where nobody who interviewed you is saved (HR sent the invite): say who it was and they're counted. */
function NoInterviewer({ recs, contacts }: { recs: MeetingRec[]; contacts: Contact[] }) {
  const [adding, setAdding] = useState<MeetingRec | null>(null);
  const [open, setOpen] = useState(false);
  if (!recs.length && !adding) return null;
  const one = recs.length === 1;
  const pick = (r: MeetingRec) => (
    <Menu
      label={`Who interviewed you at ${r.firm}?`}
      trigger={(toggle) => (
        <Button size="sm" onClick={toggle}>
          Say who
        </Button>
      )}
      items={[
        ...contacts
          .filter((c) => canonBank(c.bank) === canonBank(r.firm ?? "") && !c.interviews?.some((x) => x.ref === r.id))
          .slice(0, 12)
          .map((c) => ({
            label: c.name,
            hint: c.position || undefined,
            onClick: () => {
              addInterviewer(r.id, c.id);
              toast.ok(`${c.name} saved as your interviewer`);
            },
          })),
        { label: "Someone new…", onClick: () => setAdding(r) },
      ]}
    />
  );
  const line = (r: MeetingRec) => `${r.firm}, ${md(r.at)}${r.round ? ` (${r.round.toLowerCase()})` : ""}`;
  return (
    <>
      {recs.length > 0 && (
        <div className="mb-3">
          <Notice
            action={
              one ? (
                pick(recs[0])
              ) : (
                <Button size="sm" aria-expanded={open} onClick={() => setOpen((x) => !x)}>
                  {open ? "Close" : "Show them"}
                </Button>
              )
            }
          >
            {one ? `Not counted yet: who interviewed you at ${line(recs[0])}?` : `${recs.length} interviews have no interviewer saved, so those people aren't counted yet.`}
          </Notice>
          {open && !one && (
            <ul className="mt-1 divide-y divide-line rounded-lg border border-line bg-panel text-[13px]">
              {recs.map((r) => (
                <li key={r.id} className="flex items-center gap-3 px-3 py-2">
                  <span className="min-w-0 flex-1">{line(r)}</span>
                  {pick(r)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <AddContactModal open={!!adding} onClose={() => setAdding(null)} defaultBank={adding?.firm} onAdded={(c) => adding && addInterviewer(adding.id, c.id)} />
    </>
  );
}

/** A section's rows under a plain header (a tab already says which group it is, so it's left out there). */
function Group({ title, hint, count, show, children }: { title: string; hint: string; count: number; show: boolean; children: React.ReactNode }) {
  return (
    <>
      {show && (
        <tr className="border-b border-line bg-subtle max-lg:block">
          <td colSpan={5} className="px-4 py-1.5 text-[12px] max-lg:block">
            <span className="font-semibold text-ink-2">{title}</span> <span className="num text-muted">{count}</span> <span className="text-muted">· {hint}</span>
          </td>
        </tr>
      )}
      {children}
    </>
  );
}
