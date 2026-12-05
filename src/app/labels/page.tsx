"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Eye, RotateCcw, Tags } from "lucide-react";
import { useStore } from "@/lib/store";
import { ACTION, DEFAULT_LABELS, STATE, type LabelChange } from "@/lib/gmailLabels";
import { applyLabels, previewLabels, undoLabels } from "@/lib/gmailLabelsRun";
import { Button, Card, CardHeader, Checkbox, Empty, PageHeader, Progress, toast } from "@/components/ui";
import { OutreachBatches } from "@/components/OutreachBatches";

const Chip = ({ children, tone }: { children: string; tone: "add" | "remove" }) => (
  <span className={tone === "add" ? "mr-1 inline-block rounded bg-green-soft px-1.5 text-[11.5px] text-green" : "mr-1 inline-block rounded bg-red-soft px-1.5 text-[11.5px] text-red line-through"}>
    {tone === "add" ? "+ " : "− "}
    {children}
  </span>
);

/**
 * Gmail labels (L-6 setup + a preview table): Coverage labels each person's threads to match the tracker, shows every
 * change before making it, and keeps the last 5 runs so one can be undone.
 */
export default function LabelsPage() {
  const rules = useStore((s) => s.settings.labels) ?? DEFAULT_LABELS;
  const setSettings = useStore((s) => s.setSettings);
  const [plan, setPlan] = useState<LabelChange[] | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const undo = (at: string, index?: number) =>
    void undoLabels(at, index)
      .then((n) => toast.ok(`Put back the labels on ${n} email${n === 1 ? "" : "s"}.`))
      .catch((e: Error) => toast.err(e.message));
  const set = (patch: Partial<typeof rules>) => setSettings((s) => ({ ...s, labels: { ...(s.labels ?? DEFAULT_LABELS), ...patch } }));

  const preview = async () => {
    setBusy(true);
    setProgress({ done: 0, total: 1 });
    try {
      setPlan(await previewLabels({ onProgress: (done, total) => setProgress({ done, total }) }));
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };
  const apply = async () => {
    if (!plan?.length) return;
    setBusy(true);
    try {
      const n = await applyLabels(plan);
      toast.ok(`Changed labels on ${n} email${n === 1 ? "" : "s"} in Gmail. Undo is under Recent changes.`);
      setPlan(null);
    } catch (e) {
      toast.err((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const byPerson = useMemo(() => {
    const m = new Map<string, LabelChange[]>();
    for (const c of plan ?? []) m.set(c.contactId, [...(m.get(c.contactId) ?? []), c]);
    return [...m.values()];
  }, [plan]);

  return (
    <>
      <PageHeader
        title="Gmail labels"
        sub="Label each banker's threads to match your tracker. You see every change first."
        right={
          <Button variant="primary" icon={<Eye className="size-3.5" />} loading={busy && !!progress} onClick={() => void preview()}>
            Preview changes
          </Button>
        }
      />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader title={plan ? `${plan.length} email${plan.length === 1 ? "" : "s"} to change` : "Changes"} right={plan?.length ? <Button variant="primary" loading={busy} onClick={() => void apply()}>Apply {plan.length} changes</Button> : undefined} />
          {progress ? (
            <div className="p-4">
              <Progress value={progress.done} max={progress.total} label={`Reading labels on ${progress.done}/${progress.total} threads`} />
            </div>
          ) : !plan ? (
            <Empty icon={<Tags className="size-6" />} title="Nothing previewed yet">
              Preview reads the labels on every thread you wrote in (Gmail asks once for permission to change labels) and lists what would change. Nothing changes until you press Apply.
            </Empty>
          ) : !plan.length ? (
            <Empty icon={<Tags className="size-6" />} title="Gmail already matches your tracker" />
          ) : (
            <ul className="divide-y divide-line">
              {byPerson.map((list) => (
                <li key={list[0].contactId} className="px-4 py-2.5">
                  <div className="text-[13px] font-semibold text-ink">{list[0].name}</div>
                  {list.map((ch) => (
                    <div key={ch.draftId ?? ch.messageId ?? ch.threadId} className="mt-1 text-[12px]">
                      <span className="mr-2 text-muted">
                        {ch.draftId ? "Draft: " : ""}
                        {ch.subject || "(no subject)"}
                      </span>
                      {ch.remove.map((l) => <Chip key={l} tone="remove">{l}</Chip>)}
                      {ch.add.map((l) => <Chip key={l} tone="add">{l}</Chip>)}
                      {ch.why && <span className="ml-1 text-muted">· {ch.why}</span>}
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="grid content-start gap-3">
          <OutreachBatches />
          <Card>
            <CardHeader title="Which labels" />
            <div className="grid gap-3 px-4 pb-4 text-[13px]">
              <label className="flex items-center gap-2 font-medium text-ink"><Checkbox checked={rules.state} onChange={(v) => set({ state: v })} label="Where they are" />Where they are</label>
              <p className="-mt-2 ml-6 text-[12px] text-muted">
                One of {Object.values(STATE).join(", ")}. The old one comes off when it changes.
              </p>
              <label className="flex items-center gap-2 font-medium text-ink"><Checkbox checked={rules.bank !== false} onChange={(v) => set({ bank: v })} label="Bank, on every email with it" />Bank, on every email with it</label>
              <p className="-mt-2 ml-6 text-[12px] text-muted">IB/Bank/Evercore on bankers&apos; threads and drafts and on your application emails, so a bank&apos;s page opens all of it in Gmail. Only ever added.</p>
              <label className="flex items-center gap-2 font-medium text-ink"><Checkbox checked={rules.office} onChange={(v) => set({ office: v })} label="Office, bank and group" />Office, bank and group</label>
              <p className="-mt-2 ml-6 text-[12px] text-muted">IB/SF, IB/SF/Bank/Evercore, IB/SF/Group/Tech (each desk on a bank&apos;s page opens its office label). Uses your existing bank labels (e.g. Houlihan) when they match. Only ever added.</p>
              <label className="flex items-center gap-2 font-medium text-ink"><Checkbox checked={rules.action !== false} onChange={(v) => set({ action: v })} label="What to do with each draft" />What to do with each draft</label>
              <p className="-mt-2 ml-6 text-[12px] text-muted">
                {ACTION.sendNow}, {ACTION.hold} (that desk already has as many people waiting as your cap), or {ACTION.check} (address not verified, looks like someone else&apos;s, they left, or VP+ without a tie). Comes off once it&apos;s sent.
              </p>
              <label className="flex items-center gap-2 font-medium text-ink"><Checkbox checked={rules.auto} onChange={(v) => set({ auto: v })} label="Keep them up to date on every Sync" />Keep them up to date on every Sync</label>
              <p className="-mt-2 ml-6 text-[12px] text-muted">Only while Gmail&apos;s label permission is granted in an open tab (after a Preview). Each run is logged below.</p>
              <p className="text-[12px] text-muted">Labels you made yourself (DO NOT SEND, HOLD, Good…) are never removed.</p>
            </div>
          </Card>
          <Card>
            <CardHeader title="Recent changes" />
            {(rules.log ?? []).length === 0 ? (
              <p className="px-4 pb-4 text-[12px] text-muted">None yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {rules.log!.map((r) => {
                  const live = r.changes.map((ch, i) => ({ ch, i })).filter(({ ch }) => !ch.undone);
                  const isOpen = open === r.at;
                  return (
                    <li key={r.at} className="text-[12px]">
                      <div className="flex items-center gap-2 px-4 py-2">
                        <button type="button" onClick={() => setOpen(isOpen ? null : r.at)} className="flex flex-1 items-center gap-1 text-left text-ink-2 hover:text-ink" aria-expanded={isOpen}>
                          {isOpen ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                          {new Date(r.at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })} · {live.length} email{live.length === 1 ? "" : "s"}
                        </button>
                        <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} onClick={() => undo(r.at)}>
                          Undo all
                        </Button>
                      </div>
                      {isOpen && (
                        <ul className="max-h-72 overflow-y-auto border-t border-line bg-subtle">
                          {live.map(({ ch, i }) => (
                            <li key={i} className="flex items-start gap-2 px-4 py-1.5">
                              <div className="min-w-0 flex-1">
                                <span className="font-medium text-ink">{ch.name}</span>
                                {ch.draftId && <span className="text-muted"> · draft</span>}
                                <div>
                                  {ch.remove.map((l) => <Chip key={l} tone="remove">{l}</Chip>)}
                                  {ch.add.map((l) => <Chip key={l} tone="add">{l}</Chip>)}
                                </div>
                                {ch.why && <div className="text-muted">{ch.why}</div>}
                              </div>
                              <button type="button" onClick={() => undo(r.at, i)} className="shrink-0 text-brass-ink hover:underline">
                                Undo
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
