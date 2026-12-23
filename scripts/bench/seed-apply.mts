/** Writes a made-up applicant (info, writing, cover letter template, jobs) as the browser stores it, for the autofill benchmark. */
import fs from "node:fs";
import { makeWorkspace } from "./fixture";
import { persistedState, useStore } from "../../src/lib/store";
import { EMPTY_APPLY, EMPTY_PROFILE, type JobApplication } from "../../src/lib/apply";
import { letterPdf } from "../../src/lib/coverLetter";

const [out, jobs] = [process.argv[2], JSON.parse(process.argv[3]) as { id: string; company: string; url: string }[]];
const w = makeWorkspace("owner");
const at = new Date().toISOString();
const key = (id: string, provider?: "deepseek") => ({ id, value: `bench-${id}`, addedAt: at, ok: true, provider, models: provider ? ["bench-model"] : undefined });
useStore.setState((s) => ({
  ...w,
  settings: { ...s.settings, vault: { ...s.settings.vault, jev: [key("jev")], ai: [key("ai", "deepseek")] }, ai: { ...s.settings.ai, provider: "deepseek", model: "bench-model" } as never },
  apply: {
    ...EMPTY_APPLY,
    profile: {
      ...EMPTY_PROFILE,
      firstName: "Sam", lastName: "Rivera", email: "sam.rivera@example.com", phone: "555-010-0199", address1: "1 Example Way", city: "Los Angeles", state: "California", zip: "90001",
      linkedin: "https://www.linkedin.com/in/sam-rivera-example", school: "University of California, Los Angeles", degree: "Bachelor's", major: "Economics", gpa: "3.9", gradDate: "2029-06-15",
      authorized: "yes", sponsorNow: "no", sponsorFuture: "no", over18: "yes", gender: "decline", hispanic: "no", veteran: "no", disability: "decline", howHeard: "LinkedIn", relocate: "yes", background: "Investment banking intern; tutoring.",
    },
    samples: [{ id: "cl", kind: "cover_letter", title: "Cover letter", text: "December 1, 2026\n\nDear Hiring Team,\n\nI am writing to apply to Quarry Bank.\n\nSincerely,\nSam Rivera", addedAt: at }] as never,
    jobs: jobs.map((j) => ({ ...j, role: "Summer Analyst", status: "saved", createdAt: at })) as JobApplication[],
  },
}));
const resume = Buffer.from(letterPdf("Sam Rivera\n\nExample Capital, Investment Banking Intern\nUniversity of California, Los Angeles")).toString("base64");
fs.writeFileSync(out, JSON.stringify({ store: JSON.stringify({ state: persistedState(), version: 12 }), snapshots: w.snapshots, resume }));
