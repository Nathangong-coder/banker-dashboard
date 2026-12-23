/**
 * How long the dashboard's own work takes, per action, on a made-up workspace (fixture.mts):
 *   npm run bench:site [-- --size owner|large] [--json out.json]
 * Every row is the median of repeated runs, in ms. "owner" = a real season (90 bank tabs), "large" = ~2,000 people.
 */
import fs from "node:fs";
import { SIZES, makeWorkspace, type Size } from "./fixture";
import { contactPatches, mergePatches, parseSnapshots } from "../../src/lib/workbook";
import { useStore, persistedState } from "../../src/lib/store";
import { toDocs, serialize } from "../../src/lib/syncDocs";
import { buildCoverage } from "../../src/lib/coverage";
import { todoItems } from "../../src/lib/todoList";
import { queueCounts } from "../../src/lib/queues";
import { coldDueCount } from "../../src/lib/followupsOverview";

const rows: Record<string, Record<string, number>> = {};
function time(name: string, size: Size, fn: (i: number) => unknown, n = 9) {
  fn(-1); // warm up (JIT, first-use caches)
  const t: number[] = [];
  const stop = performance.now() + 2000;
  for (let i = 0; i < n && (i < 3 || performance.now() < stop); i++) {
    const a = performance.now();
    fn(i);
    t.push(performance.now() - a);
  }
  t.sort((a, b) => a - b);
  (rows[name] ??= {})[size] = Number(t[t.length >> 1].toFixed(2));
}

const arg = (k: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined);
for (const size of (Object.keys(SIZES) as Size[]).filter((x) => !arg("--size") || arg("--size") === x)) {
  const w = makeWorkspace(size);
  useStore.setState({ ...w, patches: {}, workbook: { fileName: "bench.xlsx" } as never });
  const st = () => useStore.getState();
  const sheet = w.contacts.find((c) => c.email)!.ref!.sheet;
  time("Read the whole workbook (parseSnapshots)", size, () => parseSnapshots(st().snapshots.map((s) => ({ ...s }))));
  time("Edit a cell (position)", size, (i) => st().setCell(sheet, "19:5", `Analyst ${i}`));
  time("Edit a cell (status)", size, (i) => st().setCell(sheet, "19:9", i % 2 ? "Sent" : "Replied"));
  time("Paste 50 cells", size, (i) => st().applyCellEdits({ [sheet]: Object.fromEntries(Array.from({ length: 50 }, (_, k) => [`${30 + (k % 10)}:${8 + (k % 5)}`, { v: `x${i}` }])) }));
  time("Undo", size, () => st().undoGrid());
  time("Pending changes for the grid", size, () => mergePatches(contactPatches(st().contacts.map((c) => c), st().snapshots), st().patches));
  const id = w.contacts[3].id;
  time("Change one person's status", size, (i) => st().setStatus([id], i % 2 ? "sent" : "replied"));
  time("Serialize everything for IndexedDB (each save)", size, () => JSON.stringify({ state: persistedState(), version: 12 }));
  time("Diff everything for account sync (each push)", size, () => serialize(toDocs(persistedState())));
  const s = st();
  time("Bank coverage + Process data", size, () => buildCoverage({ contacts: [...s.contacts], tables: s.tables, targets: s.targets, coverage: { ...s.coverage, plan: undefined }, banks: s.banks, followUp: s.settings.followUp }));
  time("Header badges (every contact change)", size, () => {
    const c = [...s.contacts];
    coldDueCount(c, s.banks, s.settings.followUp);
    return queueCounts(todoItems(c, s.banks, s.settings.followUp, undefined, Date.now()), c, Date.now(), s.settings);
  });
  console.log(`${size}: ${w.snapshots.length} tabs, ${w.contacts.length} people, ${(JSON.stringify({ state: persistedState() }).length / 1e6).toFixed(1)} MB of saved state`);
}
console.table(rows);
if (arg("--json")) fs.writeFileSync(arg("--json")!, JSON.stringify(rows, null, 2));
