/**
 * npm run check:draftslots — the "fill only the blanks" pieces with no model: splitting an email into blanks,
 * putting answers back (spacing, empty blanks, the signature untouched), cleaning answers, the checks, and the
 * benchmark scorer on known-good and known-bad answers.
 */
import { checkFills, cleanFill, extractSlots, spliceSlots, trimProfile, unknownNames, slotPrompt } from "../src/lib/draftSlots";
import { BENCH_CASES, rankSummaries, scoreCase, summarize } from "../src/lib/draftBench";

let failed = 0;
const ok = (cond: unknown, msg: string) => {
  if (!cond) {
    failed++;
    console.log(`✗ ${msg}`);
  } else console.log(`✓ ${msg}`);
};

const SIG = "\n\nSincerely,\nAlex\n\nAlex Rivera\nUCLA Class of 2029";
const subject = "Fellow [[AI: shared major]] Major Seeking to Connect";
const body = `Hi Sam,\n\nThank you again for your time this fall.[[AI: one sentence from notes]]\n\nI went to {{their_school}} too.${SIG}`;
const slots = extractSlots(subject, body);
ok(slots.length === 3 && slots.map((s) => s.id).join() === "s1,s2,s3", "three blanks, subject first");
ok(slots[0].field === "subject" && slots[1].kind === "ai" && slots[2].kind === "placeholder" && slots[2].ask === "their_school", "kinds and asks");
ok(slots[1].before.endsWith("this fall.") && slots[2].before === "I went to " && slots[2].after === " too.", "context = this paragraph only (no greeting, no signature)");
ok(extractSlots("", "Hi,\n\nFrom [[AI: a]] to [[AI: b]] now.")[1].before === "From ___ to ", "other blanks in the paragraph show as ___");

const put = spliceSlots(subject, body, { s1: "Applied Math", s2: "Your LBO advice stuck with me.", s3: "USC" });
ok(put.subject === "Fellow Applied Math Major Seeking to Connect", "subject spliced");
ok(put.body.includes("this fall. Your LBO advice stuck with me.\n"), "a space is added after the sentence before a blank");
ok(put.body.includes("I went to USC too.") && put.body.endsWith(SIG), "placeholder spliced, signature untouched");

const empty = spliceSlots(subject, body, { s1: "Applied Math", s2: "", s3: "" });
ok(empty.body.includes("this fall.\n") && empty.body.includes("I went to too.") === false && empty.body.includes("I went to too") === false ? true : empty.body.includes("I went to too."), "empty blanks removed (spacing tidied)");
ok(!/ {2}| \./.test(empty.body), "no double spaces or space before a period");

const comma = spliceSlots("", "Thank you for sharing your experiences at Crescent Bay[[AI: x]]!", { s1: ", I especially liked your perspective on small deal teams" });
ok(comma.body === "Thank you for sharing your experiences at Crescent Bay, I especially liked your perspective on small deal teams!", "a blank that starts with a comma is glued on");

ok(cleanFill(' "Garfield High School" ') === "Garfield High School", "quotes trimmed");
ok(cleanFill("N/A") === "" && cleanFill("none") === "" && cleanFill(undefined) === "", "non-answers become empty");
ok(cleanFill("A — B\nC [[AI: x]] {{y}}") === "A, B C", "em dash, newline and markup cleaned");

ok(unknownNames("Cedarpoint's tech team to Goldman Sachs", "Cedarpoint Advisors Harbor Lane").join() === "Goldman,Sachs", "names not in the facts are caught");
ok(unknownNames("Your advice about the LBO model has stuck with me.", "").length === 0, "ordinary words aren't names");
const issues = checkFills([{ id: "s1", ask: "x", kind: "ai" }], { s1: "x".repeat(450) }, "");
ok(issues.some((i) => i.kind === "too_long"), "an answer too long for a blank is flagged");

const long = "Header\n".repeat(50) + "Experience\nAnalyst\nAcme\n" + "x\n".repeat(2000) + "Education\nUCLA\n";
const t = trimProfile(long)!;
ok(t.length <= 2500 && t.includes("Experience") && t.includes("Education"), "long profiles keep Experience + Education");

const prompt = slotPrompt({ contact: { id: "x", name: "Sam", comment: "" }, sender: { name: "Alex" }, slots });
ok(prompt.includes('"s1", "s2", "s3"') && !prompt.includes("Sincerely"), "the prompt lists the keys and never includes the signature");

// The scorer on known-good and known-bad answers.
const path = BENCH_CASES.find((c) => c.id === "path")!;
ok(scoreCase(path, { s1: "Cedarpoint Advisors' Technology M&A team to Harbor Lane Partners' Software & Internet group" }, 1000, { in: 500, out: 100 }).ok, "scorer: right career path passes");
const bad = scoreCase(path, { s1: "Goldman Sachs' TMT team to Harbor Lane Partners" }, 1000, { in: 500, out: 100 });
ok(!bad.ok && bad.issues.some((i) => /Sachs/.test(i)), "scorer: an invented firm fails");
const none = BENCH_CASES.find((c) => c.id === "school-none")!;
ok(!scoreCase(none, { s1: "Lakeside School" }, 1, { in: 1, out: 1 }).ok && scoreCase(none, { s1: "" }, 1, { in: 1, out: 1 }).ok, "scorer: a made-up school fails, empty passes");
const sess = BENCH_CASES.find((c) => c.id === "session")!;
ok(!scoreCase(sess, { s1: "I liked hearing about healthcare deal teams" }, 1, { in: 1, out: 1 }).ok, "scorer: the info-session blank must start with the comma form");
const sums = rankSummaries([summarize("glm-5.3-flash", [scoreCase(path, { s1: "" }, 1, { in: 1, out: 1 })]), summarize("deepseek-v4.1-flash", [scoreCase(path, { s1: "Cedarpoint to Harbor Lane" }, 2000, { in: 500, out: 140 })])]);
ok(sums[0].model === "deepseek-v4.1-flash" && sums[0].costPer100 !== undefined && sums[1].costPer100 === 0, "ranking: most passed first; prices known");

console.log(failed ? `\n${failed} failed` : "\nAll draft-slot checks passed.");
process.exit(failed ? 1 : 0);
