/**
 * Made-up emails from made-up students, so the Comparison page can be seen before anyone shares anything. The rates come
 * from the small table below, not from any real school, bank or person. Same numbers every time. Pure.
 */
import { DAYS, TIME_BUCKETS } from "./segments";
import type { SharedEmail, Tie } from "./compare";

/** What each trait is worth here (log-odds); check:compare tests that the page finds these again. */
export const TRUTH = {
  bank: { "Bulge bracket": -0.35, "Elite boutique": -0.15, "Middle market": 0.3, "Boutique / other bank": 0.45 } as Record<string, number>,
  level: { Analyst: 0.25, Associate: 0, VP: -0.45 } as Record<string, number>,
  tie: { same: 0.75, other: 0.2, background: 0.35, none: 0 } as Record<Tie, number>,
  wording: { tailored: 0.4, template: 0 } as Record<string, number>,
  hour: [0, 0.4, 0.25, -0.1, -0.45, -0.3, -0.4],
  day: { Mon: 0, Tue: 0.15, Wed: 0.15, Thu: 0.1, Fri: -0.3 } as Record<string, number>,
  fellow: { michigan: 0.25, "notre-dame": 0.45, nyu: -0.35, usc: 0.1 } as Record<string, number>,
};
const CAMPUS: { id: string; students: number; alumni: number }[] = [
  { id: "ucla", students: 7, alumni: 7 },
  { id: "michigan", students: 8, alumni: 13 },
  { id: "nyu", students: 8, alumni: 16 },
  { id: "usc", students: 7, alumni: 8 },
  { id: "texas", students: 6, alumni: 9 },
  { id: "indiana", students: 6, alumni: 7 },
  { id: "notre-dame", students: 5, alumni: 6 },
  { id: "berkeley", students: 5, alumni: 9 },
  { id: "georgetown", students: 2, alumni: 5 },
];
const NEAR: Record<string, string[]> = { ucla: ["berkeley", "usc"], berkeley: ["ucla", "usc"], usc: ["ucla", "berkeley"] };

/** A repeatable random number (mulberry32). */
function dice(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function exampleEmails(seed = 5): { mine: SharedEmail[]; pool: SharedEmail[] } {
  const r = dice(seed);
  const pick = <T,>(list: readonly (readonly [T, number])[]): T => {
    let x = r() * list.reduce((a, [, w]) => a + w, 0);
    return (list.find(([, w]) => (x -= w) < 0) ?? list[list.length - 1])[0];
  };
  const bell = () => (r() + r() + r() + r() - 2) * Math.sqrt(3);
  const yes = (v: number) => r() < 1 / (1 + Math.exp(-v));
  const schools = [...CAMPUS.map((c) => [c.id, c.alumni] as const), ["elsewhere", 22] as const];
  const bankers = Array.from({ length: 700 }, (_, i) => ({
    id: `b${i}`,
    school: pick(schools),
    bank: pick([["Bulge bracket", 40], ["Elite boutique", 25], ["Middle market", 22], ["Boutique / other bank", 13]]),
    level: pick([["Analyst", 52], ["Associate", 33], ["VP", 15]]),
    office: pick([["New York", 60], ["San Francisco", 20], ["Los Angeles", 12], ["Chicago", 8]]),
  }));
  const emailsOf = (student: string, school: string, me: boolean): SharedEmail[] => {
    const skill = me ? 0.1 : bell() * 0.3;
    const tailors = me ? 0.8 : 0.25 + r() * 0.5;
    const hours = me ? [2, 10, 16, 14, 42, 12, 4] : [4, 26, 24, 14, 18, 9, 5].map((w) => w * (0.4 + 1.2 * r()));
    const own = me ? 16 : 3 + r() * 3;
    const line = [...bankers].map((b) => ({ b, k: r() ** (1 / (b.school === school ? own : me && b.bank === "Bulge bracket" ? 1.4 : 1)) })).sort((x, y) => y.k - x.k);
    return line.slice(0, me ? 96 : 35 + Math.floor(r() * 60)).map(({ b }): SharedEmail => {
      const tie: Tie = b.school === school ? (r() < 0.9 ? "same" : "none") : NEAR[school]?.includes(b.school) && r() < 0.7 ? "other" : r() < 0.05 ? "background" : "none";
      const wording = r() < tailors ? "tailored" : "template";
      const h = pick(hours.map((w, i) => [i, w] as const));
      const day = pick(DAYS.slice(0, 5).map((d, i) => [d, [14, 26, 26, 24, 10][i]] as const));
      const v = TRUTH.bank[b.bank] + TRUTH.level[b.level] + TRUTH.tie[tie] + TRUTH.wording[wording] + TRUTH.hour[h] + TRUTH.day[day] + (tie === "same" ? (TRUTH.fellow[school] ?? 0) : 0) + skill;
      const replied = yes(v - 2.15);
      return { student, school, banker: b.id, bank: b.bank, level: b.level, office: b.office, tie, wording, hour: TIME_BUCKETS[h].label, day, replied, ...(r() < 0.75 ? { opened: replied || yes(v * 0.8 - 0.55) } : {}) };
    });
  };
  const pool = CAMPUS.flatMap((c) => Array.from({ length: c.students }, (_, i) => emailsOf(`${c.id}-${i}`, c.id, false)).flat());
  return { mine: emailsOf("you", "ucla", true), pool };
}
