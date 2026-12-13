# Recruiting taste, wider open tracking, AI usage by task, bank-type groups: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Track opens on every draft (Coverage's and hand-written), show AI usage by task DeepSeek-style with a PDF export, group the Process board / Bank coverage by bank type, and make a top-10 "taste" lead every page.

**Architecture:** Pure rules in `src/lib/*.ts` covered by `npm run check:*` scripts (this repo has no unit test suite: the check scripts ARE the tests); server pieces in `src/lib/server/*` called from the existing `tick` and `api/server/sync` routes; UI in client components restyled per docs/DESIGN.md.

**Tech Stack:** Next.js 16 (App Router), React 19, Tailwind v4, TypeScript, Zustand, Gmail REST API, the Chrome extension (plain JS MV3), `jspdf` (new, lazy-loaded).

**Spec:** `docs/superpowers/specs/2026-12-13-taste-tracking-ai-usage-design.md`

## Global Constraints

- Order: open tracking → AI usage → bank-type groups → taste. Commit on `main` after each task; never push without the owner's OK.
- Every task ends with `npm run typecheck && npm run lint` green; each project ends with `npm run build` green.
- Never write regex code through Bash heredocs (`\b` becomes a backspace byte); use Edit / Write.
- Files are CRLF; don't do `"}\n"` string surgery.
- Tokens only, no hex in components (DESIGN.md C-*); no pill per row (B-3); one brand button per header (B-1).
- Sweep: only drafts unmodified for **10 minutes**, only to bankers, only appends the image, **≤ 25 drafts per run**, ≥ 5 min between runs per account.
- E5: **90% tracked / 10% untracked**, first emails only, off by default.
- AI usage: hourly keys from now on, hours older than **14 days** roll into days, **120 days** kept.
- Taste: **≤ 10 firms**; banks outside it stay visible, ranked after it.
- No new polling; new Redis keys have TTLs (CLAUDE.md "Usage budget").
- Extension and `SITE.extension.version` bump together (1.24.0).

## Review Focus

1. A draft open in Gmail while the sweep runs: the sweep must not save over the owner's typing → 10-min rule + re-read internalDate right before `drafts.update` (Task 2 test: `pickSweepDrafts` skips a draft edited 9 min ago; sweep skips when internalDate changed between reads).
2. Drafts with attachments, inline images, non-UTF-8 charsets or quoted-printable HTML: every byte outside the HTML part stays identical (Task 1 tests).
3. One email tracked twice (Coverage's pixel, then the sweep or the extension): any existing `/api/o/<id>.gif` means "already tracked" (Task 1 `hasPixel`, Task 6 extension check).
4. Mixed daily (before today) and hourly AI usage, and hours shown in the owner's zone while stored in UTC (Task 7 tests).
5. A taste firm spelled differently from the coverage list ("Mizuho Greenhill" vs "Greenhill"), and an 11th star (Task 12 tests).

---

## Project 1: Open tracking

### Task 1: MIME pixel insertion (pure)

**Files:**
- Create: `src/lib/mimePixel.ts`
- Modify: `scripts/check-opens.mts` (add a "mimePixel" section)

**Interfaces:**
- Produces: `addPixelToRaw(raw: string, imgUrl: string): string | null` (raw = RFC 2822 text, NOT base64url; null = skip: no html part, already tracked, or unparseable); `hasPixel(text: string): boolean` (any `/api/o/<id>.gif`, using `PIXEL_PATH_RE` from `pixel.ts`); `decodeB64url(s): string` / `encodeB64url(s): string` (binary-safe, latin1 strings).

- [ ] **Step 1: Write failing checks** in check-opens: (a) multipart/alternative with quoted-printable html → result contains the img exactly once, before the last `</div>`, html part now `Content-Transfer-Encoding: base64`, text/plain part byte-identical; (b) multipart/mixed with a base64 PDF attachment → attachment block byte-identical; (c) nested multipart/related (logo) inside mixed → img in the html part, logo untouched; (d) plain-only message → `null`; (e) html already containing `/api/o/x.y.abcdefghijkl.abcdefghijk.gif` → `null`; (f) `charset=iso-8859-1` html with `=E9` → decoded bytes kept (round-trip through base64 equals the original decoded bytes + img); (g) headers (Subject, In-Reply-To, References, Cc) byte-identical.
- [ ] **Step 2: Run** `npm run check:opens` → fails (module missing).
- [ ] **Step 3: Implement.** Split by boundary from the Content-Type header (recursive, CRLF or LF as found); decode QP / base64 / 7bit / 8bit as latin1 bytes; insert `<img src="URL" width="1" height="1" alt="" style="display:block;width:1px;height:1px;border:0">` before the last `</div>` else `</body>` else append; re-encode base64 76-char lines with the message's line ending; rewrite only that part's CTE header.
- [ ] **Step 4: Run** `npm run check:opens` → all pass.
- [ ] **Step 5: Commit** `Open tracking: add the tracking image to a raw Gmail draft without touching anything else`.

### Task 2: Server draft sweep

**Files:**
- Create: `src/lib/draftSweepRules.ts` (pure), `src/lib/server/draftSweep.ts`
- Modify: `src/lib/server/accounts.ts` (Account gains `tracking?: { on: boolean; sweep: boolean }`), `src/lib/serverSyncBody.ts` (`tracking`, `sweepAck: string[] ≤ 200`), `src/app/api/server/sync/route.ts`, `src/app/api/server/tick/route.ts`, `src/lib/server/gmailPush.ts` (labelIds + `"DRAFT"`; the push handler also runs the sweep), `scripts/check-tracking.mts`

**Interfaces:**
- Consumes: `addPixelToRaw`, `hasPixel` (Task 1); `mintPixelId`, `pixelKeyFor`, `pixelUrl` (pixel.ts); `gmail`, `accessToken` (google.ts); `appUrl` (accounts.ts); `BANK_DOMAINS` (util.ts).
- Produces:
  - `interface DraftMeta { id: string; messageId: string; threadId: string; to: string[]; cc: string[]; subject: string; internalDate: number }`
  - `pickSweepDrafts(drafts: DraftMeta[], who: { emails: Set<string>; domains: Set<string> }, now: number): DraftMeta[]` (≤ 25, quiet ≥ 10 min, a recipient matches)
  - `bankerAddresses(people: Account["people"]): { emails: Set<string>; domains: Set<string> }` (people's emails + their non-personal domains + `BANK_DOMAINS`)
  - `interface SweptPixel { id: string; to: string[]; subject: string; draftId: string; threadId: string; at: string }`
  - `sweepDrafts(a: Account, req: Request | null, opts: { minGapMs: number; budgetMs: number }): Promise<number>`; `sweptList(id): Promise<SweptPixel[]>`; `ackSwept(id, ids: string[])`
  - Redis: `sweep:<acct>` hash (14-day TTL), `sweepat:<acct>` (last run, TTL 1 day). Sync response gains `swept: SweptPixel[]`.

- [ ] **Step 1: Failing checks** in check-tracking: `pickSweepDrafts` keeps a draft to `a@gs.com` last edited 11 min ago; skips one edited 9 min ago; skips one to `friend@gmail.com`; keeps one Cc'ing a tracked person; caps at 25; `bankerAddresses` excludes gmail.com / ucla.edu domains.
- [ ] **Step 2: Run** `npm run check:tracking` → fails.
- [ ] **Step 3: Implement** the rules, then `sweepDrafts`: skip unless `a.tracking?.on && a.tracking.sweep && a.google`; `drafts.list?maxResults=50` → `drafts.get?format=metadata&metadataHeaders=To,Cc,Subject` → pick → per draft `format=raw`, skip when `hasPixel`, `addPixelToRaw`, re-get metadata and skip if internalDate changed, `PUT drafts/<id>` `{id, message:{raw, threadId}}`, `hset sweep:<acct>`. The base URL in the tick comes from `appUrl` with no request: use `process.env.NEXT_PUBLIC_SITE_URL ?? SITE.url`.
- [ ] **Step 4: Wire it**: sync route (after tracking, `minGapMs 5 min`, budget 15 s; `ackSwept(b.sweepAck)`; save `b.tracking` on the account; return `swept`); tick (budget 20 s per account with tracking on); push handler.
- [ ] **Step 5: Run** `npm run check:tracking && npm run check:store && npm run typecheck` → pass.
- [ ] **Step 6: Commit** `Open tracking: the server adds the tracking image to drafts you write in Gmail (to bankers, after 10 quiet minutes)`.

### Task 3: Dashboard side: register swept pixels, setting, check-ins

**Files:**
- Modify: `src/lib/opens.ts` (`TrackedKind` + `"check-in"`, source + `"sweep"`), `src/lib/trackingActions.ts`, `src/lib/serverSync.ts`, `src/lib/types.ts` (`settings.tracking.sweep?: boolean`, undefined = on), `src/lib/checkIns.ts`, `src/app/settings/page.tsx` (the switch under Track opens), `src/lib/trackingView.ts#kindLabel`, `scripts/check-opens.mts`

**Interfaces:**
- Consumes: `SweptPixel` (Task 2).
- Produces: `sweptToTracked(s: SweptPixel, contacts: Contact[]): TrackedMessage` (contact = first contact owning a `to` address or alias; kind: no `sentAt` → `first`; replied → `reply`; else `follow-up` step `followUps + 1`; no contact → `gmail`).

- [ ] **Step 1: Failing checks**: `sweptToTracked` for a new contact → first/step 0; for `followUps: 1` → follow-up step 2; unknown address → kind gmail, no contactId; source `"sweep"`.
- [ ] **Step 2: Run** `npm run check:opens` → fails.
- [ ] **Step 3: Implement**; `serverSync` sends `tracking: { on, sweep }` and `sweepAck` (ids registered last run), registers `swept` via `registerTracked`; `checkIns.ts` calls `pixelFor({ kind: "check-in", … })` and `notePixelDraft`.
- [ ] **Step 4: Run** `npm run check:opens && npm run check:followups && npm run typecheck` → pass.
- [ ] **Step 5: Commit**.

### Task 4: E5 tracked vs untracked (90 / 10)

**Files:**
- Modify: `src/lib/defaults.ts` (experiment `exp_e5_tracked`, arms `tracked` weight 90 / `untracked` weight 10, `active: false`, label "E5 · Open tracking on vs off"), `src/lib/store.ts` (migration adds it if missing, version +1), `src/lib/outreach.ts#assignOutreachArms` (assign E5 on first emails only), `src/lib/trackingActions.ts#pixelFor` (undefined when the contact's E5 arm is `untracked`), `scripts/check-outreach.mts`

- [ ] **Step 1: Failing check**: over 1,000 seeded first emails with E5 active, the untracked share is 10% ± 3; follow-ups never get an E5 arm; with E5 inactive no arm is set.
- [ ] **Step 2: Run** `npm run check:outreach` → fails. **Step 3: Implement** with `pickWeighted`. **Step 4: Run** → pass.
- [ ] **Step 5: Commit**.

### Task 5: Tracking status in plain words

**Files:**
- Modify: `src/lib/trackingView.ts` (add `trackingBreakdown`), `src/components/TrackingStatus.tsx`, `src/app/tracking/page.tsx` (header meta line), `scripts/check-opens.mts`

**Interfaces:**
- Produces: `trackingBreakdown(messages: TrackedMessage[], contacts: Contact[], since?: string): { tracked: number; waiting: number; untracked: { beforeOn: number; outside: number; e5: number }; list: Record<"tracked"|"waiting"|"beforeOn"|"outside"|"e5", string[]> }` (tracked = sent with image, test excluded; waiting = registered, not sent; beforeOn = emails a contact shows sent before `since` (sent / follow-up dates); outside = sent on/after `since` with no tracked message for that send; e5 = untracked arm).

- [ ] **Step 1: Failing checks** with 4 made-up contacts covering each bucket.
- [ ] **Step 2–4:** run fails → implement → card shows the five numbers as label-over-value pairs, each opening its list; two lines "What an open means"; buttons: Turn on "Also add it to drafts you write in Gmail", "Track emails I write in Gmail (extension)" → run passes.
- [ ] **Step 5: Commit**.

### Task 6: Compose tracking in the store extension (1.24.0)

**Files:**
- Modify: `scripts/pack-extension.mjs` (stop stripping `sites/gmail.js` and the `gmail:start/end` options block; keep stripping `gmailSchedule.js` and the scheduling option; the final "still contains" check then only looks for scheduling), `extension/manifest.json` (`version` 1.24.0; `https://mail.google.com/*` stays in `optional_host_permissions`), `extension/sites/gmail.js` (skip when the compose body already has a pixel), `extension/options.html`, `src/lib/site.ts` (`extension.version` "1.24.0", `legalUpdated` "2026-12-13"), `src/app/extension/privacy/page.tsx` §5a, `src/app/privacy/page.tsx` §8 (both: Coverage also adds the image to drafts to bankers you write in Gmail), `extension/README.md` (store answers: mail.google.com optional permission, why).

- [ ] **Step 1:** `npm run pack:extension` before the change → note the "still contains" guard.
- [ ] **Step 2:** change the script + files; `npm run pack:extension` → passes; unzip list contains `sites/gmail.js`, not the real `gmailSchedule.js`.
- [ ] **Step 3:** `npm run build` → pass.
- [ ] **Step 4: Commit** `Extension 1.24.0: track emails you write in Gmail in the store version too; privacy pages updated`.

## Project 2: AI usage by task

### Task 7: Tasks + hourly log (pure)

**Files:**
- Create: `src/lib/aiTasks.ts`, `scripts/check-aiusage.mts` (+ `"check:aiusage"` in package.json)
- Modify: `src/lib/aiUsage.ts`

**Interfaces:**
- Produces:
  - `AI_CATEGORIES = ["drafting","reading","prep","people","applications","templates","agent","other"] as const`, `CATEGORY_LABEL`
  - `AI_TASKS: Record<string, { label: string; category: AiCategory }>` with ids: `draft.first, draft.followup, draft.thanks, draft.checkin, draft.reply, apply.cover` (drafting); `read.replies, read.triage, read.availability, read.appEmails` (reading); `prep.chat, prep.bank, prep.grade` (prep); `people.screen, people.keywords, people.capture` (people); `apply.answer, jobs.review` (applications); `templates.import, templates.generate` (templates); `agent.gmail, agent.apply` (agent); `keys.test, other` (other)
  - `taskForRoute(route: string): string` (route default, e.g. `/api/draft` → `draft.first`, `/agent` → `agent.gmail`)
  - aiUsage.ts: `UsageRow` gains `task?: string`; `addUsage(log, route, rows, now)` writes `YYYY-MM-DDTHH|task|provider/model` (UTC hour) and rolls hour keys older than 14 days into `YYYY-MM-DD|task|…`; old keys `YYYY-MM-DD|/api/…|…` are read as `taskForRoute(route)`
  - `interface UsageFilter { from: Date; to: Date; tasks?: string[]; model?: string }`
  - `usageSeries(log, f: UsageFilter, bucket: "hour" | "day", metric: "cost" | "calls" | "tokens", tz: string): { buckets: string[]; byTask: Record<string, number[]>; hourlySince?: string }`
  - `usageBy(log, f, by: "task" | "category" | "model"): UsageSummary[]` (replaces `summarize` callers)

- [ ] **Step 1: Failing checks**: hourly key written; a 15-day-old hour key rolls into its day with sums kept; an old `/api/draft` daily key counts as `draft.first`; `usageSeries` hour buckets in `America/Los_Angeles` put a 07:00Z call at 23:00 the previous day; tasks filter keeps only ticked tasks; category totals = sum of their tasks.
- [ ] **Step 2: Run** `npm run check:aiusage` → fails. **Step 3: Implement.** **Step 4: Run** → pass.
- [ ] **Step 5: Commit**.

### Task 8: Tag every AI call with its task

**Files:**
- Modify: `src/lib/api.ts` (`callApi(path, body, { task? })` → header `x-ai-task`; usage rows get `task`), `src/lib/server/ai.ts` (`withAi` reads `x-ai-task`, keeps it only if `task in AI_TASKS`, adds it to each `x-ai-usage` row), `src/lib/store.ts#noteAiUsage`, `src/lib/agentRun.ts` (`agent.gmail` / `agent.apply` by run kind), callers: `lib/draftFill.ts#aiFill` (task from its caller: outreachRun → `draft.first`, followUpDraft → `draft.followup`, checkIns → `draft.checkin`, InfoSessionActions → `draft.thanks`, Scheduling reply → `draft.reply`), prep / grade / bank, replies classify, triage, scheduling parse, app emails, prospect filter, people keywords, infosession extract, apply answer / cover, jobs review, templates organize / generate, keys test.
- [ ] **Step 1:** `grep -rn "callApi(" src` → every AI route caller passes a task (list them in the commit message).
- [ ] **Step 2:** `npm run check:aiusage && npm run typecheck && npm run lint` → pass.
- [ ] **Step 3: Commit**.

### Task 9: AI usage page (DeepSeek layout)

**Files:**
- Create: `src/components/charts.tsx` (`StackedBars`, `Donut` (pie), `AreaSeries`; SVG, token colors, keyboard-focusable bars with tooltips), `src/components/AiUsagePanel.tsx`
- Modify: `src/app/analytics/page.tsx` (AI usage tab renders `AiUsagePanel`), `src/app/globals.css` (8 chart category tokens `--chart-1..8`, light + dark; run `npm run check:contrast`)

Layout (top to bottom): filter bar (Time: Today / 7 / 30 / 90 days / custom from–to; **Tasks** menu of checkboxes grouped by category with "All"; Model select; Clear filters; Export PDF) → highlights strip Cost · Requests · Tokens → main card "Cost / Requests / Tokens" metric switch + "Detailed / Summary" switch, stacked bars (hour buckets when range ≤ 2 days) → row: Donut by category + legend table (share, cost, requests) | per-model cards (requests area + tokens stacked in / cached / out) → table by task. Note line: "Sending an email uses no AI. Hourly since Dec 13; costs are estimates."

- [ ] **Step 1:** Read the dataviz skill; build the charts.
- [ ] **Step 2:** `npm run check:contrast && npm run check:selectors && npm run typecheck && npm run lint` → pass.
- [ ] **Step 3:** Click-test on 127.0.0.1 (`next start`, demo data with seeded `aiUsage`): ticking two tasks re-stacks, Summary = one color, 390 px no horizontal scroll, console clean.
- [ ] **Step 4: Commit**.

### Task 10: PDF export

**Files:**
- Create: `src/lib/aiUsagePdf.ts`
- Modify: `package.json` (`jspdf`), `AiUsagePanel.tsx`

**Interfaces:** `downloadUsagePdf(input: { period: string; filters: string; totals: {cost:number; calls:number; tokens:number}; byTask: UsageSummary[]; byModel: UsageSummary[]; charts: SVGSVGElement[] }): Promise<void>` (dynamic `import("jspdf")`; SVG → canvas → PNG at 2×; Letter portrait; file `coverage-ai-usage-YYYY-MM-DD.pdf`).

- [ ] **Step 1:** `npm install jspdf`. **Step 2:** implement; Export button calls it.
- [ ] **Step 3:** `npm run build` → pass; click Export on 127.0.0.1 → a PDF with title, three numbers, both charts, two tables (open it and look).
- [ ] **Step 4: Commit**.

## Project 3: Bank-type groups

### Task 11: Lanes on the Process board and groups on Bank coverage

**Files:**
- Create: `src/lib/bankTypes.ts`
- Modify: `src/app/process/page.tsx` (lanes replace the tier select), `src/components/CoverageGrid.tsx` (row groups), `scripts/check-coverage.mts`

**Interfaces:**
- Produces: `BANK_TYPES = ["Bulge Bracket","Elite Boutique","Middle Market","Investment Bank","Private Equity","Other firms"]`; `bankTypeOf(row: Pick<CoverageRow,"key"|"tier">, coverage: Pick<CoverageSettings,"tierOf"|"firmKind">): BankType`; `groupByType<T>(items: T[], typeOf: (t: T) => BankType): { type: BankType; items: T[] }[]` (fixed order, empty groups dropped); `laneSummary(views): { byColor: {color: string; n: number}[]; byStep: {step: string; n: number}[] }`.
- Lane header: chevron, type name, count, thin bar split by `healthColor`, "3 networking · 1 applied"; collapsed state in localStorage `process:lanes`; grid group header uses `bg-step-1..4` counts. Taste banks first inside each lane (after Task 12; until then stars first).

- [ ] **Step 1: Failing checks**: Goldman → Bulge Bracket, Solomon Partners → Elite Boutique (or what the built-in list says: assert the list's value), an unknown firm → Other firms, `coverage.tierOf` override wins; `groupByType` order fixed.
- [ ] **Step 2–4:** fail → implement → `npm run check:coverage && npm run check:grid` pass; click-test collapse, drag between steps inside a lane, 390 px.
- [ ] **Step 5: Commit**.

## Project 4: Recruiting taste

### Task 12: Taste data + stars

**Files:**
- Create: `src/lib/taste.ts`, `scripts/check-taste.mts` (+ package.json)
- Modify: `src/lib/types.ts` / `src/lib/store.ts` (top-level persisted `taste: Taste | null`, so it syncs as `s:taste`; setters `setTaste`, `toggleTasteFirm(key, name)`), `src/lib/syncDocs.ts` (if top-level fields need listing), process star handlers (`useBankViews`), `scripts/check-sync.mts`

**Interfaces:** `Taste` exactly as in the spec; `TASTE_MAX = 10`; `inTaste(t, key)`, `tasteRank(t, key): number` (0–9, else 99), `tasteTeams(t, key): string[]`, `sortByTaste<T>(t, list, keyOf): T[]` (stable), `addFirm(t, firm): { taste: Taste; full?: true }` (11th → `full`, unchanged), `seedTaste(stars: string[], tiers, deskPick, names): Taste` (order by tier rank, ≤ 10, teams from deskPick ids "SF|Tech" → "Tech"). Keys always via `canonBank`.

- [ ] **Step 1: Failing checks**: seed from 12 stars keeps 10 by tier; "Mizuho Greenhill" and "Greenhill" are the same firm; 11th add → `full`; `sortByTaste` keeps non-taste order; round-trip through `syncDocs` keeps taste.
- [ ] **Step 2–4:** fail → implement (starring = `toggleTasteFirm`; 11th → toast "Your top 10 is full: replace which?" with a menu; `processStars` kept in step for old code paths) → pass.
- [ ] **Step 5: Commit**.

### Task 13: Setup step + confirm card + teams per bank

**Files:**
- Modify: `src/lib/onboarding.ts` (`SETUP_STEPS` "Firms" → "Top 10 banks"; `applySetup` writes taste), `src/app/start/page.tsx` (`FirmsStep`: picker + team chips per firm + reorder; "Also keep an eye on…" keeps per-cycle firms), `src/components/RecruitingHome.tsx` (`Confirm your top 10` card while `taste` was seeded and not confirmed: `taste.extra?.confirmed`), `src/lib/bankDesks.ts#targetDesks` (taste teams × taste offices = base when the bank is in taste and has no deskPick), `src/components/DeskFocus.tsx` / bank page "Desks here" (team checkboxes write taste teams), `src/app/settings/page.tsx` (Recruiting → Your top banks), `scripts/check-onboarding.mts`, `scripts/check-flow.mts`

- [ ] **Step 1: Failing checks**: `applySetup` with 3 firms + teams → taste has them in order; `targetDesks` for a taste bank with teams [Tech] and offices [SF, NY] → SF|Tech, NY|Tech; a deskPick still wins.
- [ ] **Step 2–4:** fail → implement → `npm run check:onboarding && npm run check:flow` pass; click-test /start step and the Home card.
- [ ] **Step 5: Commit**.

### Task 14: Taste first everywhere + the 9 PM text

**Files:**
- Modify (sort with `sortByTaste` + a star icon next to the bank name, no pill): `src/app/process/page.tsx`, `src/components/CoverageGrid.tsx`, `src/lib/outreachBoard.ts`, `src/lib/todoList.ts`, `src/lib/followupsOverview.ts` (cold + warm), `src/lib/thinkAbout.ts` rows, `src/app/find/page.tsx` company list, `src/components/JobFinder.tsx`, `src/app/applications/page.tsx`, `src/components/GlobalSearch.tsx`; `src/lib/nightProgress.ts` (Big banks = taste firms, else today's rule); `src/lib/serverSyncBody.ts` + `serverSync.ts` (send `taste`, kept as `account.taste` for later notifications); `scripts/check-night.mts`

- [ ] **Step 1: Failing checks**: `todoItems` puts a taste bank's item first within its group; `nightProgress` lists taste firms in taste order; sync body accepts taste (≤ 10).
- [ ] **Step 2–4:** fail → implement → `npm run check:night && npm run check:followups && npm run check:outreachhome && npm run check:selectors` pass.
- [ ] **Step 5:** `npm run build`; click-test Process, Bank coverage, To-do, Outreach on 127.0.0.1 (demo).
- [ ] **Step 6: Commit**, then update CLAUDE.md with a section for this work (one commit).
