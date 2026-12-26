/**
 * npm run bench:draft [-- --models custom:deepseek-v4.1-flash,glm:glm-5.3-flash] [--show]
 *
 * Runs the email-blank benchmark (src/lib/draftBench.ts) against real models with keys from .env / the environment
 * (never printed): QWENCLOUD_API_KEY (Alibaba DashScope, which also serves DeepSeek, GLM and Kimi models), ZAI_API_KEY,
 * DEEPSEEK_API_KEY, GEMINI_API_KEY / GOOGLE_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY. Same prompt and checks as the
 * app (lib/server/draftFill.ts). Prints pass rate, speed, tokens and estimated cost per 100 emails per model.
 */
import { makeModel } from "../src/lib/server/ai";
import { generateFills } from "../src/lib/server/draftFill";
import { extractSlots, trimProfile } from "../src/lib/draftSlots";
import { BENCH_CASES, rankSummaries, scoreCase, summarize, type CaseResult } from "../src/lib/draftBench";
import type { AiProvider } from "../src/lib/types";
import type { LanguageModel } from "ai";
import { wrapLanguageModel } from "ai";

for (const f of [".env", ".env.local"]) {
  try {
    process.loadEnvFile(f);
  } catch {
    // Not there: fine.
  }
}

const DASHSCOPE = "https://dashscope-intl.aliyuncs.com/compatible-mode/v1";
type Spec = { provider: AiProvider; model: string; key: string; baseURL?: string };
const env = process.env;
const defaults: Spec[] = [
  ...(env.QWENCLOUD_API_KEY
    ? ["deepseek-v4.1-flash", "glm-5.3", "qwen3.8-flash", "qwen3.7-flash", "kimi-k3", "qwen3.8-max"].map((model) => ({ provider: "custom" as const, model, key: env.QWENCLOUD_API_KEY!, baseURL: DASHSCOPE }))
    : []),
  ...(env.ZAI_API_KEY ? [{ provider: "glm" as const, model: "glm-5.3-flash", key: env.ZAI_API_KEY }] : []),
  ...(env.DEEPSEEK_API_KEY ? [{ provider: "deepseek" as const, model: "deepseek-chat", key: env.DEEPSEEK_API_KEY }] : []),
  ...(env.GEMINI_API_KEY || env.GOOGLE_API_KEY ? [{ provider: "google" as const, model: "gemini-2.5-flash", key: (env.GEMINI_API_KEY || env.GOOGLE_API_KEY)! }] : []),
  ...(env.ANTHROPIC_API_KEY ? [{ provider: "anthropic" as const, model: "claude-haiku-4-5", key: env.ANTHROPIC_API_KEY }] : []),
  ...(env.OPENAI_API_KEY ? [{ provider: "openai" as const, model: "gpt-5-mini", key: env.OPENAI_API_KEY }] : []),
];

const args = process.argv.slice(2);
const show = args.includes("--show");
const pick = args[args.indexOf("--models") + 1];
const specs: Spec[] =
  args.includes("--models") && pick
    ? pick.split(",").flatMap((x) => {
        const [provider, ...rest] = x.split(":");
        const model = rest.join(":");
        const d = defaults.find((s) => s.provider === provider);
        return d ? [{ ...d, model }] : (console.warn(`No key for ${provider}; skipped ${model}`), []);
      })
    : defaults;
if (!specs.length) {
  console.log("No AI keys found. Put e.g. QWENCLOUD_API_KEY=… or ZAI_API_KEY=… in .env (git-ignored).");
  process.exit(0);
}

function counted(model: LanguageModel, tally: { in: number; out: number }): LanguageModel {
  return wrapLanguageModel({
    model: model as Parameters<typeof wrapLanguageModel>[0]["model"],
    middleware: {
      wrapGenerate: async ({ doGenerate }) => {
        const r = await doGenerate();
        const u = r.usage as unknown as { inputTokens?: { total?: number } | number; outputTokens?: { total?: number } | number };
        const n = (v: unknown) => (typeof v === "number" ? v : ((v as { total?: number })?.total ?? 0));
        tally.in += n(u?.inputTokens);
        tally.out += n(u?.outputTokens);
        return r;
      },
    },
  });
}

async function runModel(spec: Spec) {
  const results: CaseResult[] = [];
  for (const c of BENCH_CASES) {
    const slots = extractSlots(c.subject, c.body);
    const tally = { in: 0, out: 0 };
    const t0 = Date.now();
    try {
      const model = counted(makeModel(spec.provider, spec.key, spec.model, spec.baseURL), tally);
      const { profile, ...rest } = c.contact;
      const r = await Promise.race([
        generateFills(model, { maxRetries: 1 }, { contact: { ...rest, profile: trimProfile(profile) }, sender: c.sender, slots, fullProfile: profile }),
        new Promise<never>((_, no) => setTimeout(() => no(new Error("timed out after 90 s")), 90_000)),
      ]);
      results.push(scoreCase(c, r.raw, Date.now() - t0, tally));
    } catch (e) {
      const msg = (e instanceof Error ? e.message : String(e)).split("\n")[0].slice(0, 140);
      results.push({ ...scoreCase(c, {}, Date.now() - t0, tally), ok: false, error: msg, issues: [msg] });
    }
  }
  return { spec, results };
}

console.log(`Email blanks benchmark: ${BENCH_CASES.length} cases × ${specs.length} model(s)…\n`);
const runs = await Promise.all(specs.map(runModel));
const sums = rankSummaries(runs.map((r) => summarize(r.spec.model, r.results)));
const pad = (s: string | number, n: number) => String(s).padEnd(n);
console.log(pad("model", 24) + pad("passed", 9) + pad("avg s", 8) + pad("tokens in/out", 16) + "$ per 100 emails");
for (const s of sums) console.log(pad(s.model, 24) + pad(`${s.passed}/${s.total}`, 9) + pad(s.avgSeconds, 8) + pad(`${s.tokensPerEmail.in}/${s.tokensPerEmail.out}`, 16) + (s.costPer100 === undefined ? "?" : `$${s.costPer100}`) + (s.errors ? `  (${s.errors} errors)` : ""));

for (const r of runs) {
  const bad = r.results.filter((x) => !x.ok);
  if (!bad.length && !show) continue;
  console.log(`\n${r.spec.model}:`);
  for (const x of show ? r.results : bad) console.log(`  ${x.ok ? "✓" : "✗"} ${x.id}: ${x.ok ? "" : x.issues.join("; ")}${show || !x.ok ? `\n      → ${JSON.stringify(x.fills)}` : ""}`);
}
