/** Writes the made-up workspace as the browser stores it (scripts/bench/ui.mjs loads it into IndexedDB). */
import fs from "node:fs";
import { makeWorkspace, type Size } from "./fixture";
import { persistedState, useStore } from "../../src/lib/store";

const [size, out] = process.argv.slice(2) as [Size, string];
const w = makeWorkspace(size);
useStore.setState({ ...w, workbook: { fileName: "bench.xlsx", name: "bench.xlsx", importedAt: new Date().toISOString() } as never });
fs.writeFileSync(out, JSON.stringify({ store: JSON.stringify({ state: persistedState(), version: 12 }), snapshots: w.snapshots }));
