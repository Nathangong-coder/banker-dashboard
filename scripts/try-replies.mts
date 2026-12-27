/**
 * npm run try:reply [-- --model anthropic:claude-opus-5-5,google:gemini-3-pro] [--email "Hi, …"]
 *
 * What the real models write back to a banker, side by side, with the same code the app uses (lib/server/replyDecide.ts):
 * is it about your availability (rules + Jev + model), then the reply. Keys from .env / the environment, never printed:
 * ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY / GOOGLE_API_KEY, DEEPSEEK_API_KEY, ZAI_API_KEY, JEV_API. Without
 * --model: the strongest model of each provider you have a key for. Nothing is sent to anyone but the models. If a reply
 * sounds wrong, change a rule or an example in src/lib/replyExamples.ts and run it again. Made-up emails only.
 */
import { decideReply, settingsFrom, writeReply, type Brains } from "../src/lib/server/replyDecide";
import type { AiProvider, Contact } from "../src/lib/types";

for (const f of [".env", ".env.local"]) {
  try {
    process.loadEnvFile(f);
  } catch {
    // Not there: fine.
  }
}
const env = process.env;
const KEYS: Partial<Record<AiProvider, string | undefined>> = { anthropic: env.ANTHROPIC_API_KEY, openai: env.OPENAI_API_KEY, google: env.GEMINI_API_KEY || env.GOOGLE_API_KEY, deepseek: env.DEEPSEEK_API_KEY, glm: env.ZAI_API_KEY };
const BEST: Partial<Record<AiProvider, string>> = { anthropic: "claude-opus-5-5", openai: "gpt-5", google: "gemini-3-pro-preview", deepseek: "deepseek-chat", glm: "glm-5.3" };
const arg = (k: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : undefined);
const specs = (arg("--model")?.split(",") ?? Object.entries(BEST).map(([p, m]) => `${p}:${m}`)).map((x) => ({ provider: x.split(":")[0] as AiProvider, model: x.split(":").slice(1).join(":") })).filter((s) => KEYS[s.provider]);
if (!specs.length) {
  console.log("No AI key found. Put one in .env (git-ignored), e.g. ANTHROPIC_API_KEY=… or GEMINI_API_KEY=…, or use Reply alerts → Try an email on the site, which uses the keys in your account.");
  process.exit(0);
}
const EMAILS = arg("--email")
  ? [arg("--email")!]
  : [
      "Hi Alex, happy to help. Quick question first: what made you pick banking over consulting, and is there a group you're leaning toward?\n\nBest,\nJordan",
      "Alex, looping in Priya Raman from our healthcare team, she went through this process two years ago and would be a better person to talk to. Good luck!\n\nJordan",
      "Hey Alex, swamped with a deal until mid January so I can't promise a call. In the meantime I'd read a couple of recent S-1s and get comfortable walking through a DCF out loud.\n\nJordan",
      "Alex, thanks for the note. We don't take calls with students outside of our formal events, but the application is on our site.\n\nJordan",
      "Sure, could you send me a few times for early next week? 20 minutes is fine.\n\nJordan",
      "Good chatting yesterday. I mentioned you to our recruiter. Did you end up applying?\n\nJordan",
    ];
const settings = settingsFrom(
  JSON.stringify({ profile: { name: "Alex Kim", school: "State University", year: "Class of 2029", major: "Economics", email: "alex.kim@example.edu", phone: "555-010-0199", pitch: "During a summer internship I worked on multiple tech deals, which got me interested in the tech sector." } }),
  "America/Los_Angeles",
);
const c = { id: "x", name: "Jordan Ellis", firstName: "Jordan", bank: "Example Partners", region: "NY", location: "New York", position: "Associate", status: "replied" } as unknown as Contact;
const jev = env.JEV_API ? [env.JEV_API.trim()] : [];
if (!jev.length) console.log("(no JEV_API: the model decides what each email is about)\n");
for (const text of EMAILS) {
  console.log(`${"=".repeat(78)}\n${text}\n`);
  const outs = await Promise.all(
    specs.map(async (s) => {
      const brains: Brains = { jev, ai: new Request("https://coverage.invalid/api/replies/suggest", { headers: { "x-ai": JSON.stringify({ chain: [{ provider: s.provider, model: s.model, keys: [KEYS[s.provider]], ids: ["env"] }] }) } }) };
      const t0 = Date.now();
      const email = { text, at: new Date() };
      try {
        const { read, decision } = await decideReply({ c, email, settings, brains });
        const w = await writeReply({ c, email, read, about: decision.about, settings, templates: [], busy: [], now: new Date(), brains });
        return `--- ${s.provider}:${s.model}, ${((Date.now() - t0) / 1000).toFixed(1)} s. ${decision.why}.\n${w.notes.map((n) => `! ${n}\n`).join("")}\n${w.body.split("\n\nAlex Kim")[0]}\n`;
      } catch (e) {
        return `--- ${s.provider}:${s.model} failed: ${(e as Error).message.slice(0, 200)}\n`;
      }
    }),
  );
  console.log(outs.join("\n"));
}
