"use client";

import { Fragment, useMemo, useState } from "react";
import { Plus, Tags, Trash2 } from "lucide-react";
import Link from "@/components/Link";
import { Button, Card, Input, Modal, Select, toast } from "@/components/ui";
import { MIN_SAMPLE } from "@/lib/analytics";
import { verdict, type Arm } from "@/lib/experiments";
import { CATEGORIES, GROUPS, TOO_NEW_DAYS, groupStats, tagDue, tagStats, taggerKey, validRule, withTag, type EmailRow, type EmailTag, type RowKind, type TagRule, type TagStat } from "@/lib/emailTags";
import { useStore } from "@/lib/store";
import { askSignIn } from "@/lib/session";
import { cn, fmtDate, uid } from "@/lib/util";

/**
 * Analytics by email tag (owner, 2026-12-27): replies and opens for each kind of email ("tailored - v1", "fellow bruin"
 * under "Same uni"), sent and about to be sent. Tags come from each email's own text (lib/emailTags.ts), never Gmail labels.
 */
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : "—");
const link = "font-medium text-brass-ink hover:underline";

export function EmailTagTable({ rows, tags, opens, kind, setKind, only, setOnly }: { rows: EmailRow[]; tags: EmailTag[]; opens: Map<string, boolean>; kind: RowKind; setKind: (k: RowKind) => void; only: string; setOnly: (t: string) => void }) {
  const [open, setOpen] = useState<{ id: string; label: string } | null>(null);
  const mine = useMemo(() => withTag(rows.filter((r) => r.kind === kind), only, tags), [rows, kind, only, tags]);
  const stats = useMemo(() => tagStats(mine, tags, opens), [mine, tags, opens]);
  const groups = useMemo(() => groupStats(mine, tags, opens), [mine, tags, opens]);
  const present = useMemo(() => {
    const all = rows.filter((r) => r.kind === kind);
    return { tags: tagStats(all, tags), groups: groupStats(all, tags) };
  }, [rows, kind, tags]);
  const best = Math.max(0, ...stats.filter((s) => s.counted >= MIN_SAMPLE).map((s) => s.rate));

  // The two approaches with the most emails, compared without calling a winner early.
  const [a, b] = stats.filter((s) => s.tag.category === "approach").sort((x, y) => y.counted - x.counted);
  const armOf = (s: TagStat): Arm => ({ id: s.tag.id, label: s.tag.label, drafted: 0, sent: s.counted, replied: s.engaged, quiet: s.quiet, rate: s.rate, lo: s.lo, hi: s.hi });
  const line = a && b ? `${a.tag.label} vs ${b.tag.label}: ` + verdict(armOf(a), armOf(b)).replace(" Safe to make it the only active one.", "") : "";
  const show = (s: TagStat, indent = false) => <Row key={s.tag.id} s={s} indent={indent} best={best} onOpen={() => setOpen({ id: s.tag.id, label: s.tag.label })} />;

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-2.5">
        <h3 className="text-[14px] font-semibold">What each kind of email gets</h3>
        <Select value={kind} onChange={(e) => { setKind(e.target.value as RowKind); setOnly(""); }} aria-label="Which emails" className="w-auto">
          <option value="first">First emails</option>
          <option value="followup">Follow-ups</option>
        </Select>
        <Select value={only} onChange={(e) => setOnly(e.target.value)} aria-label="Only emails tagged" className="w-auto">
          <option value="">All tags</option>
          {present.groups.map((g) => (
            <option key={g.tag.id} value={g.tag.id}>
              Only {g.tag.label}
            </option>
          ))}
          {present.tags.map((t) => (
            <option key={t.tag.id} value={t.tag.id}>
              Only {t.tag.label}
            </option>
          ))}
        </Select>
        <TagNow rows={rows} />
      </div>
      {line && <p className="border-b border-line px-4 py-2 text-[13px] text-ink-2">{line}</p>}
      {stats.length ? (
        <div className="relative overflow-x-auto">
          <table className="w-full text-[13px] sm:min-w-[560px]">
            <thead className="bg-subtle text-[12px] text-muted">
              <tr className="text-left">
                <th className="px-4 py-2 font-semibold">Tag</th>
                <th className="px-2 py-2 text-right font-semibold">Sent</th>
                <th className="px-2 py-2 text-right font-semibold sm:w-[36%] sm:text-left">Engaged replies</th>
                <th className="hidden px-2 py-2 text-right font-semibold sm:table-cell">Went quiet</th>
                <th className="px-2 py-2 text-right font-semibold">{kind === "first" ? "Opened" : ""}</th>
                <th className="px-4 py-2 text-right font-semibold">Going out</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {CATEGORIES.map((cat) => {
                const list = stats.filter((s) => s.tag.category === cat.id);
                if (!list.length) return null;
                return (
                  <Fragment key={cat.id}>
                    <tr>
                      <th colSpan={6} scope="colgroup" className="px-4 pt-3 pb-1.5 text-left text-[12px] font-semibold text-muted">
                        {cat.label}
                      </th>
                    </tr>
                    {cat.id !== "connection"
                      ? list.map((s) => show(s))
                      : GROUPS.map((g) => {
                          const inside = list.filter((s) => s.tag.group === g);
                          const total = groups.find((x) => x.tag.group === g);
                          if (!total) return null;
                          // One plain "standard" tag needs no line of its own under "No tie".
                          return (
                            <Fragment key={g}>
                              {show(total)}
                              {(inside.length > 1 || inside[0]?.tag.id !== "tie-none") && inside.map((s) => show(s, true))}
                            </Fragment>
                          );
                        })}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="p-4 text-[13px] text-muted">{kind === "first" ? "No first email is tagged yet." : "No follow-up is tagged yet. Follow-ups are read from Gmail's sent mail."}</p>
      )}
      <p className="border-t border-line px-4 py-2 text-[12px] text-muted">
        An email counts under every tag it has. The pale bar is the likely range; under {MIN_SAMPLE} emails is too few to tell. Emails under {TOO_NEW_DAYS} days old with no answer aren&apos;t counted yet.
      </p>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `Emails tagged ${open.label}` : ""} wide>
        {open && <EmailList rows={withTag(mine, open.id, tags)} tags={tags} />}
      </Modal>
    </Card>
  );
}

function Row({ s, indent, best, onOpen }: { s: TagStat; indent: boolean; best: number; onOpen: () => void }) {
  const few = s.counted < MIN_SAMPLE;
  return (
    <tr className={cn("hover:bg-subtle", few && "text-muted")}>
      <td className={cn("py-1.5 pr-2 pl-4", indent && "pl-8")}>
        <button type="button" className="text-left hover:underline" onClick={onOpen}>
          {s.tag.label}
        </button>
      </td>
      <td className="num px-2 py-1.5 text-right">{s.sent}</td>
      <td className="px-2 py-1.5">
        <div className="flex items-center gap-2">
          <div className="relative hidden h-2 flex-1 overflow-hidden rounded-full bg-track sm:block" title={s.counted ? `Likely between ${Math.round(s.lo * 100)}% and ${Math.round(s.hi * 100)}%` : undefined}>
            {s.counted > 0 && <div className="absolute h-2 bg-step-1" style={{ left: `${s.lo * 100}%`, width: `${(s.hi - s.lo) * 100}%` }} />}
            <div className={cn("absolute h-2 rounded-full", !few && s.rate === best && best > 0 ? "bg-brass-strong" : "bg-step-2")} style={{ width: `${s.rate * 100}%` }} />
          </div>
          <span className="num w-full text-right whitespace-nowrap sm:w-20">
            {pct(s.engaged, s.counted)} <span className="text-muted">({s.engaged})</span>
          </span>
        </div>
      </td>
      <td className="num hidden px-2 py-1.5 text-right sm:table-cell">{s.quiet || "—"}</td>
      <td className="num px-2 py-1.5 text-right">{s.tracked ? pct(s.opened, s.tracked) : ""}</td>
      <td className="num px-4 py-1.5 text-right">{s.upcoming || "—"}</td>
    </tr>
  );
}

const OUTCOME: Record<EmailRow["outcome"], string> = { engaged: "Replied", quiet: "Replied, then quiet", none: "No answer", waiting: "Just sent", upcoming: "About to be sent" };

function EmailList({ rows, tags }: { rows: EmailRow[]; tags: EmailTag[] }) {
  const [n, setN] = useState(50);
  const label = new Map(tags.map((t) => [t.id, t.label]));
  const sorted = [...rows].sort((a, b) => Number(!!a.at) - Number(!!b.at) || (b.at ?? "").localeCompare(a.at ?? ""));
  return (
    <>
      <ul className="divide-y divide-line text-[13px]">
        {sorted.slice(0, n).map((r) => (
          <li key={`${r.contact.id}:${r.step}`} className="py-2">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <Link href={`/person?id=${encodeURIComponent(r.contact.id)}`} className="font-semibold text-ink hover:underline">
                {r.contact.name}
              </Link>
              <span className="text-ink-2">{r.contact.bank}</span>
              <span className="ml-auto text-muted">
                {OUTCOME[r.outcome]}
                {r.at ? ` · ${r.step ? `follow-up #${r.step}, ` : ""}${fmtDate(r.at)}` : ""}
              </span>
            </div>
            <div className="mt-0.5 text-[12px] text-muted">{r.tags.map((t) => label.get(t)).filter(Boolean).join(" · ")}</div>
          </li>
        ))}
      </ul>
      {sorted.length > n && (
        <Button size="sm" className="mt-2" onClick={() => setN(n + 100)}>
          Show more ({sorted.length - n})
        </Button>
      )}
    </>
  );
}

/** How many sent emails are tagged, and "Tag them now" (else the background sync does it, a few at a time). */
function TagNow({ rows }: { rows: EmailRow[] }) {
  const contacts = useStore((s) => s.contacts);
  const settings = useStore((s) => s.settings);
  const [busy, setBusy] = useState("");
  const due = useMemo(() => {
    const key = taggerKey(settings);
    return contacts.filter((c) => tagDue(c, key)).length;
  }, [contacts, settings]);
  const first = rows.filter((r) => r.kind === "first" && r.outcome !== "upcoming");
  const tagged = first.filter((r) => r.tags.length).length;
  const run = async () => {
    if (askSignIn("read your sent emails")) return;
    setBusy("Reading Gmail…");
    try {
      const { tagSentEmails } = await import("@/lib/emailTagsRun");
      const r = await tagSentEmails({ onProgress: (d, t) => setBusy(`${d} of ${t}…`) });
      if (!r.read) toast.err("Coverage can't read your sent mail yet. Connect Google in Settings → Account and tick “View your email messages” (read-only), then try again.");
      else toast.ok(`Tagged ${r.emails} emails to ${r.people} people.${r.left > 0 ? ` ${r.left} people left: Gmail asked to slow down, so press it again in a minute.` : ""}`);
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy("");
    }
  };
  return (
    <span className="ml-auto flex items-center gap-3 text-[12px] text-muted">
      <span>
        {tagged} of {first.length} sent emails tagged
      </span>
      {(due > 0 || busy) && (
        <Button size="sm" icon={<Tags className="size-3.5" />} loading={!!busy} disabled={!!busy} title="Reads the emails you already sent and tags them here. Nothing changes in Gmail." onClick={() => void run()}>
          {busy || "Tag sent emails now"}
        </Button>
      )}
    </span>
  );
}

/** Tags of your own: a name and words the email has. For a wording you changed yourself ("tailored - v2"). */
export function OwnTags({ rows }: { rows: EmailRow[] }) {
  const rules = useStore((s) => s.settings.emailTagRules);
  const setSettings = useStore((s) => s.setSettings);
  const [label, setLabel] = useState("");
  const [phrase, setPhrase] = useState("");
  const [category, setCategory] = useState<TagRule["category"]>("approach");
  const ok = validRule({ label, phrase });
  const save = (next: TagRule[]) => setSettings((s) => ({ ...s, emailTagRules: next }));
  const add = () => {
    if (!ok) return;
    save([{ id: uid("own"), label: label.trim().slice(0, 60), phrase: phrase.trim().slice(0, 300), category }, ...(rules ?? [])]);
    setLabel("");
    setPhrase("");
    toast.ok("Tag added. Drafts have it now; emails already sent are read again on the next sync, or press “Tag sent emails now”.");
  };
  return (
    <Card>
      <h3 className="border-b border-line px-4 py-2.5 text-[14px] font-semibold">Your own tags</h3>
      <div className="space-y-3 p-4 text-[13px]">
        <p className="text-ink-2">Changed your wording? Name it and paste words only that version has. “…” stands for anything in between.</p>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <label className="w-full sm:w-44">
            <span className="mb-1 block text-[12px] text-muted">Tag</span>
            <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="tailored - v2" maxLength={60} />
          </label>
          <label className="min-w-0 flex-1 basis-64">
            <span className="mb-1 block text-[12px] text-muted">Words in the email</span>
            <Input value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="Your move from … to … caught my eye" maxLength={300} />
          </label>
          <label>
            <span className="mb-1 block text-[12px] text-muted">Counts as</span>
            <Select value={category} onChange={(e) => setCategory(e.target.value as TagRule["category"])}>
              <option value="approach">Approach (instead of tailored / template)</option>
              <option value="yours">An extra tag</option>
            </Select>
          </label>
          <Button type="submit" icon={<Plus className="size-3.5" />} disabled={!ok}>
            Add tag
          </Button>
        </form>
        {!!rules?.length && (
          <ul className="divide-y divide-line border-t border-line">
            {rules.map((r) => (
              <li key={r.id} className="flex items-center gap-3 py-2">
                <span className="font-semibold">{r.label}</span>
                <span className="min-w-0 flex-1 truncate text-muted" title={r.phrase}>
                  “{r.phrase}”
                </span>
                <span className="num text-[12px] text-muted">{rows.filter((x) => x.tags.includes(r.id)).length} emails</span>
                <Button size="sm" variant="ghost" aria-label={`Remove ${r.label}`} icon={<Trash2 className="size-3.5" />} onClick={() => save(rules.filter((x) => x.id !== r.id))} />
              </li>
            ))}
          </ul>
        )}
        <p className="text-[12px] text-muted">
          The email wording itself is in{" "}
          <Link href="/settings?tab=email" className={link}>
            Settings → Email
          </Link>
          .
        </p>
      </div>
    </Card>
  );
}
