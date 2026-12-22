/**
 * A made-up workspace for the speed benchmarks (no real people): bank tabs laid out like the real tracker (a
 * Conversation table on top, a Contact Information table below, an OVERVIEW and a COVERAGE tab), with people at every
 * stage of outreach. `owner` is about the size of a real season, `large` is ten times that.
 */
import type { Contact, SheetSnapshot } from "../../src/lib/types";
import { parseSnapshots } from "../../src/lib/workbook";
import { STARTER_TARGETS } from "../../src/lib/banks";

export const SIZES = { owner: { tabs: 90, people: 3 }, large: { tabs: 120, people: 17 } } as const;
export type Size = keyof typeof SIZES;

const FIRST = ["Maya", "Owen", "Priya", "Liam", "Chloe", "Noah", "Ines", "Theo", "Ruth", "Caleb", "Mina", "Jonas", "Elif", "Ravi", "Nora", "Felix", "Tess"];
const LAST = ["Alder", "Brandt", "Castell", "Dorsey", "Ekwueme", "Farrow", "Grieves", "Hollis", "Ibarra", "Jansen", "Kessler", "Lindqvist", "Marlow", "Novak", "Okafor", "Pereira", "Quill"];
const STATUS = ["Sent", "Followed up (1x)", "Replied", "Pending", "Call scheduled", "Sent", "Followed up (2x)"];
const day = (ago: number) => {
  const d = new Date(Date.now() - ago * 86_400_000);
  return `${d.getMonth() + 1}/${d.getDate()}/${d.getFullYear()}`;
};

export function makeSnapshots(size: Size): SheetSnapshot[] {
  const { tabs, people } = SIZES[size];
  const names = [...new Set(STARTER_TARGETS.map((t) => t.name))];
  while (names.length < tabs) names.push(`Made Up Partners ${names.length}`);
  const out: SheetSnapshot[] = [];
  const styles = [{ b: 1 as const, bg: "#d9e1f2" }, { sz: 10 }, { sz: 10, wrap: 1 as const }];
  const cover: SheetSnapshot["cells"] = {};
  ["Bank", "Tier", "Office", "SA seats here?", "Teams / groups recruiting here", "Notes"].forEach((h, i) => (cover[`3:${i + 1}`] = { v: h }));
  let cr = 4;
  for (let t = 0; t < tabs; t++) {
    const bank = names[t];
    const cells: SheetSnapshot["cells"] = {};
    const put = (r: number, c: number, v: string, link?: string) => (cells[`${r}:${c}`] = link ? { v, link } : { v });
    put(1, 1, `${bank} Application Tracker`, "#OVERVIEW!A1");
    ["#", "Name", "Email", "Position", "Location", "Date", "Conversation", "Notes", "Comments"].forEach((h, i) => put(5, i + 1, h));
    for (let i = 1; i <= 8; i++) put(5 + i, 1, String(i));
    put(16, 1, "Contact | Information");
    ["#", "Name", "Location", "Email", "Position", "LinkedIn", "Team", "Contacted", "Status", "Connection / Comment", "Last emailed/contacted", "Referral?"].forEach((h, i) => put(18, i + 1, h));
    for (let i = 0; i < Math.max(30, people + 10); i++) {
      const r = 19 + i;
      put(r, 1, String(i + 1));
      if (i >= people) continue;
      const f = FIRST[(t + i) % FIRST.length];
      const l = `${LAST[(t * 3 + i * 5) % LAST.length]}${i >= LAST.length ? i : ""}`;
      const st = STATUS[(t + i) % STATUS.length];
      put(r, 2, `${f} ${l}`);
      put(r, 3, ["SF", "NY", "LA"][i % 3]);
      if ((t + i) % 5) put(r, 4, `${f}.${l}@example${t}.com`.toLowerCase(), `mailto:${f}.${l}@example${t}.com`.toLowerCase());
      put(r, 5, ["Analyst", "Associate", "Vice President"][(t + i) % 3]);
      put(r, 6, "LinkedIn", `https://www.linkedin.com/in/${f}-${l}-${t}`.toLowerCase());
      put(r, 7, ["Tech", "M&A", "Healthcare", "Generalist"][(t + i) % 4]);
      if (st !== "Pending") put(r, 8, day(3 + ((t * 7 + i) % 40)));
      put(r, 9, st);
      put(r, 10, i % 2 ? "UCLA alum, class of 2019" : "Read about the software team's sell-side work");
    }
    const cellStyle: Record<string, number> = {};
    for (const k of Object.keys(cells)) cellStyle[k] = k.startsWith("18:") || k.startsWith("5:") ? 0 : 1;
    out.push({ name: `B${t}`, rows: 60, cols: 12, cells, format: { version: 2, styles, cellStyle, colWidths: { 1: 40, 2: 150, 4: 210, 10: 260 }, rowHeights: {}, merges: [[1, 1, 1, 6], [16, 1, 16, 6]], hiddenCols: [], hiddenRows: [] } });
    for (const o of ["SF", "NY"]) {
      [bank, "Bulge Bracket", o, "Yes", "Tech, Generalist", ""].forEach((v, i) => v && (cover[`${cr}:${i + 1}`] = { v }));
      cr++;
    }
  }
  const over: SheetSnapshot["cells"] = { "1:1": { v: "OVERVIEW" } };
  out.forEach((s, i) => (over[`${i + 3}:2`] = { v: names[i], link: `#${s.name}!A1` }));
  out.unshift({ name: "OVERVIEW", rows: tabs + 3, cols: 6, cells: over }, { name: "COVERAGE", rows: cr, cols: 6, cells: cover });
  return out;
}

/** The dashboard's state for those sheets, with a season's worth of email history on the people. */
export function makeWorkspace(size: Size) {
  const snapshots = makeSnapshots(size);
  const { contacts, tables, targets } = parseSnapshots(snapshots);
  const people: Contact[] = contacts.map((c, i) => {
    const at = c.sentAt ?? new Date(Date.now() - 9 * 86_400_000).toISOString();
    if (!c.sentAt) return c;
    const mail = Array.from({ length: 1 + (i % 5) }, (_, n) => ({ id: `m${i}_${n}`, at: new Date(Date.parse(at) + n * 86_400_000).toISOString(), dir: n % 2 ? "in" : "out", subject: "UCLA Student Seeking to Connect", snippet: "I hope this email finds you well! ".repeat(4) }));
    return {
      ...c,
      draft: { subject: "UCLA Student Seeking to Connect", body: "Hi there,\n\nI hope this email finds you well! ".padEnd(900, "lorem ipsum ") },
      mail: { checkedAt: at, messages: mail },
      history: Array.from({ length: 4 }, () => ({ at, kind: "note", text: "Synced from Gmail" })),
    } as unknown as Contact;
  });
  return { snapshots, contacts: people, tables, targets };
}
