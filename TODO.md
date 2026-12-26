## Store approvals (2026-12-24): only the owner can do these; steps in docs/store-submissions.md

- [ ] Set `COVERAGE_REVIEW_EMAIL`, `COVERAGE_REVIEW_PASSWORD` in Vercel, redeploy, reconnect Claude / ChatGPT and try it.
- [ ] Decide on a custom domain (needed for Google's verification; changes the extension and plugin addresses too).
- [ ] Chrome + Edge: upload 1.27.0 (same store build as 1.26.0) with the new privacy answers. Then ChatGPT and Claude directories (videos, identity check).
- [ ] Google OAuth: decide whether Docs / Drive access is worth a second restricted scope, then branding → scopes → CASA.

## Speed: what's left (2026-12-22; docs/benchmarks.md)

- Time Simplify and Claude in Chrome with the popup's "Time a tool here" (same blank form, 3 runs each) and add the numbers.
- Run extension 1.25.0 on a real Greenhouse, Lever and Workday form and on real Gmail; compare with the made-up pages.

## Product vision: 7 steps (owner, 2026-12-17; summary in memory + CLAUDE.md)

1. **Re-approach:** "Plan 2 with timing" built 2026-12-24 (/reapproach, `check:timing`; CLAUDE.md). Left: look at it with the owner's real data; after ~30 sends per wording
   pick one; then bank campaigns (3–4 new people at a time, Plan 3) and other users' opt-in timing data (counts only; privacy page first). Bank coverage should still show the
   best team per bank, and at first all teams flagged as needing outreach.
2. **Meeting detection:** done 2026-12-24 (chat / interview / HR screener, from the title, who sent the invite and the emails around
   it; "To verify" asks when unsure; `check:meetings`). Left: turn any wrong one you correct into a test case (made-up names).
3. **Smart replies** (step 3): auto-draft replies to bankers. Not trusted yet; build with review, never auto-send.
4. **Interview prep / post-chat subtab** (step 7): decide whether post-coffee-chat needs its own page.
5. **Tech recruiting** (after the sectors work): needs its own flow, integrated with the leading models through MCP
   (people bulk-apply to tech roles); not just another firm list.
6. **Background role search (cron).** A scheduled job that keeps searching for new relevant roles for your sectors
   (most useful for PE / VC, where postings are rare), with a text when one appears. Uses Vercel Schedules / QStash.
7. **Interview rounds input** (step 5; the scan reads rounds and times since 2026-12-22, `lib/appStage.ts`): type first / second round dates directly (probably on Process), alongside the
   automatic Gmail scan; the coordinator re-prioritizes outreach from them.

## Tailored first emails from their LinkedIn (owner, 2026-12-04: "a gpt feature where you can custom-tailor emails a bit more … looks at their linkedin, pulls out some interesting things, and asks them about it")

Today the AI writes only the career-path hook ("your path from X to Y"), and only when `contact.profile` holds their
LinkedIn text (Find people with Verify on, or the extension capture); E3 keeps ~20% on template wording. Next: read the
profile for 1-2 specific, checkable things (a deal, a career switch, a club, a startup, a cause) and write one question
about them as an `[[AI: ...]]` slot, with the facts quoted back so nothing is invented (outreach rules: never invent
experience); show what it picked on the draft so the owner can swap it. Fetch the profile when missing (extension).

## UI polish, second pass (owner, 2026-12-02: "remind me to have us polish the UI again… second-pass")

The CRM redesign (docs/DESIGN.md) is in, and the 12-01 accessibility tour fixed labels / hidden pages. Next pass:
walk every page in Chrome (demo data on 127.0.0.1, 390 px + desktop), list what still breaks DESIGN.md (KPI tiles,
pill rows, long text above lists, buttons beyond one primary per header), the shared `DataTable` (D-1) and saved views
for Applications / Info sessions / Activity log / Drafts / Find people, and the "Take the 1-minute tour" pill that
covers Settings checkboxes. Ask the owner which pages bother them most before starting.

## Applications tracker (owner, 2026-12-02: "your build order is good, start implementing")

Design agreed 2026-12-01 (one record per firm + program + summer; status from email, portal, extension, sheet, you):
1. **Unified record + table from what Coverage already has**: started 2026-12-02 (see CLAUDE.md).
2. ~~Workday portal reader in the extension (read-only "My Applications") + a daily check~~: built 2026-12-26, test build only (CLAUDE.md
   "Application portals"). Not yet run on a real Workday portal: try "Check portals" on one firm first and compare it with the page.
3. Other systems: JPM's Oracle site, Oleeo, Goldman's site, iCIMS; AI reader for unknown portals.
4. Alerts (text on interview / offer / rejection), Process board and To-do wiring.
5. Gmail scan on the server so statuses update with no tab open.
Open questions for the owner: which portals first, saved-login sign-in vs "sign in needed", daily vs on demand, text on
every change vs big ones, which page showed Deutsche's status.

## Insta-text: banks that OPENED that you haven't applied to (owner, 2026-12-01)

Built the same day: when you apply (the firm's "thank you for applying" email, the extension, a status you set),
Coverage texts you who to tell, adds To-do reminders, moves the bank to Applied and records "SA opened"
(`lib/applied.ts`, `lib/appliedRun.ts`). Still to build:
- ~~Detect openings you haven't applied to and text right away~~: built 2026-12-22, sent by the server (CLAUDE.md "Opening alerts").
- ~~Read application confirmations on the server, so "you applied" texts go out with Coverage closed~~: built 2026-12-22 (CLAUDE.md
  "Applied texts from the server"). Not yet seen live.

## Demo videos to record (owner, 2026-11-30: "remind me to have you click & record videos")

Placeholders on the landing page (`/welcome` → "See it in action", the priority picker, each `/welcome/<product>`) until
each `url` in `src/components/landing/demos.ts` is filled. The shot list for each is in that file and shows on the
placeholder on localhost or with `?record=1`. Record against the live demo (`/?demo=1`, made-up data):
overview (2 min) · find · outreach · followups · coverage · prep · applications · text · extension · claude.

## 00000. Top of the list (owner, 2026-11-28)

- **Screenshot computer use for LinkedIn people search** ("start using screenshot-LLM, real computer use"): the
  extension already takes CDP screenshots and does real clicks (`agent.js#runFill`, `trustedInput`, `click_xy`). Give
  Find people a computer-use mode that drives the LinkedIn search by screenshot (pick a provider's computer-use model
  in Settings), with the rules + profile check (`peopleRun.ts`) still deciding who is added. Log every decision with
  your Add / Left out as labels, toward a small Jev-like judge later.
- **Live checks for 2026-11-28:** Find people v2 with extension 1.22.0 (one bank, verify on), Draft & schedule on one
  person, Schedule in Gmail via the extension.

## 0000. Next (owner, 2026-11-23)

- ✅ 2026-11-24 **9 PM text builder** (Reminders → Your text).
- **Live check:** a custom text actually arriving at 9 PM; the To-do / Cold / Warm pages on your real data.
- **Live checks for the 2026-11-23 Follow-ups work:** extension 1.20.0 "Schedule in Gmail" on one real draft (Gmail
  selectors unverified); Claude in Chrome via the `schedule-in-gmail` skill; the overviews at 390 px.
- ✅ 2026-11-28 **Landing page by product**: sign-up pitch, 4 products (= the app's categories) with pages at
  /welcome/<product>, demo slot (`SITE.demoVideo`: paste a YouTube / Vimeo / .mp4 link when the video exists).
- ✅ 2026-11-28 **Outreach home** (/outreach) + LinkedIn people search (extension 1.21.0, test build) + Email settings.
  Live check still needed: one real LinkedIn search run, Draft → Schedule on real accounts, 390 px.

## 00. Owner's reminders (2026-11-22, "remind me")

- ✅ 2026-11-28 (landing products = the app's Outreach / Follow-ups / Bank coverage / Prep categories) **Re-bundle the site by feature**: organize the products and regroup the navigation / landing around features
  (Outreach, Tracking, Insights, …) instead of today's Follow-ups / Banks / Outreach / Prep categories.
- ✅ 2026-11-28 (shown; the detectRegion audit itself is still open: send examples of wrong offices) **Location accuracy**: offices / regions read wrong for some people (sheet text, LinkedIn, Apollo disagree); audit
  `detectRegion`, `officeOf`, the enrichment city check, and show where each location came from (like teams).
- ✅ 2026-11-30 (action labels SEND NOW / HOLD / CHECK on drafts, per-change undo) **Email labelling + organization** for manual users: Gmail labels that mirror state (outreach-rules A5:
  Outreach/SEND NOW, HOLD, Sent - waiting, Replied, Bounced, CHECK), a visible log of what Coverage changed and why,
  and an undo per change.
- ✅ 2026-11-29 (Email addresses, Referrals tabs) **Corrections needs more things to correct**: people's team / office / title / status source, chat verdicts,
  wrong calendar matches, email addresses / aliases, referral links, application rows. (Now under the profile menu.)
- **Applications** is hidden under the profile menu until the auto-application work resumes (or a partnership, e.g.
  Simplify, for job applications).

## 000. Queued 2026-11-21

**Owner's asks after the Process tracker shipped (in the agreed order, see the chat of 2026-11-21):**
- A. ✅ 2026-11-21 **Accuracy:** tracked jobs tagged Summer Analyst vs Insight / early program (+ summer year); only SA counts as
  "applied" (JP Morgan showed Applied from an insight program; its SA isn't out). Process tracker = Summer 2028
  (junior) only, 2027 on its own board. Non-banks (e.g. RCLCO) filtered out.
- B. ✅ 2026-11-21 (/corrections) **"Corrections" tab** (name TBD; for reworking anything the app guessed): add / remove banks, offices, teams,
  tiers; insight programs applied to (add, remove); override any automatic assumption.
- C. ✅ 2026-11-21 **Process tracker manual color** per bank (Piper Sandler / Axom / Citizens light green after a bad chat).
- D. ✅ 2026-11-22 (/think) **"Things to think about" list:** dated reminders ("reach out in January"); people who replied then went quiet
  (tabs: 1 day / 1 week / longer; bank, last-reply date, their message when expanded); earlier re-follow-ups (e.g.
  Colin Bryant, Deutsche Bank).
- E. ✅ 2026-11-22 (CRM redesign phases 1–3 + /person, /bank pages; chats counted only when calendar + email agree, the rest asked on /think → Chats to confirm) **Bank coverage redesign** on `banking_pipeline_ranked_list.html`: ranked list in tiers (Act now / This week /
  Pipeline / Watching), stage chips, row = rank · firm · group/office · next action · stage · days left, detail panel
  (why ranked #N, score bars, contacts); split by office.
- F. **Gmail add-on proof of concept** (design in progress): sidebar + no-mistakes thank-you first (locked template,
  name "First Last", To/firm/domain check, the bank's email pattern vs the stored first/last name escalated to the
  user, thread check, sign-off check, draft only), then calendar invites, then forwarded intros.
- G. ✅ 2026-11-29 (/analytics under Home: funnel, 12 weeks, engaged-reply rate by send time / day / template / hook / tier / team / office with open rates; Email opens; AI usage by feature / model / day with estimated cost) **Analytics**.
- H. **Finish email open tracking** (extension pixel). Last.

1. ✅ 2026-11-28 (`lib/engagement.ts`: firm score, Analytics, Email lab) **Reply rate is inflated (owner):** "replied" counts anyone who ever wrote back, including people who replied once and
   then ghosted (no call, no answer to your next email). Split replied → engaged vs. went quiet, and use it in the firm
   score, Analytics and the lab's reply rates.
2. **Sync upgrades #3–#5 belong to the mobile app (owner):** per-tab sheet sync, files straight to storage (presigned
   URLs), and contacts / cell edits as the source of truth instead of the .xlsx. Step 1 of the mobile app.
3. **Reply-tracking misses:** ask the owner for specific people the tracker got wrong (how you reached out / who
   replied) after the duplicates were merged; the 5 same-email duplicates split replies across two records.

## 00. Owner's list (2026-10-19, after the redesign)

1. ✅ 2026-11-28 (layout: one column of numbered steps, one primary action; deals already had size / date / role / source) **Coffee chat prep page (/prep):** not redesigned yet (the owner couldn't give feedback while the redesign was in
   progress). Give it the new layout (one column of steps, less text, one primary action), make it accessible and easy to
   use. **Bank brief deals need more detail:** today each deal is one line. Add size, date, target/acquirer, what the bank did
   (sell-side / buy-side / financing), why it matters, and the source link.
2. **"Why <Bank>" sounds generated ("botted").** The owner will give feedback later and may want a stronger expert
   reviewing it. Don't tune it before that feedback arrives.
3. **Guided tour (Clippy-style tutorial)** over the live UI, step by step (see 0b below), plus the owner's "20 essentials".
   **First version BUILT 2026-11-30:** guided setup (`/start`) + header tour + Home checklist (CLAUDE.md "Guided setup").
   Still open: tour stops inside pages (not just the header), the "20 essentials", phone layout of the tour.
4. **Landing page** for new users: needs designing (the public page before someone has data).
5. **Contacts ↔ conversations in the spreadsheet. BUILT 2026-10-19** (see CLAUDE.md "Conversations + activity log"; layout
   below approved by the owner). Open: the GS tab's template row says Conversation = "x/10", Notes = "(link)", Comments =
   "(notes)": an older plan for those columns; ask the owner if the rating/link split should come back. Growing a full
   table (inserting rows) isn't done. Decided 2026-10-19 (preventive: no duplicates seen yet):
   - The **Contact Information** table is the only list of people. A **Conversation** table row never creates a contact. It
     links to one (email → LinkedIn → name + bank; unclear = the app asks). Someone not in Contact Information is added there first.
   - **Keep the per-bank Conversation table** (rows 5–15 on the owner's tabs; grow past 10 when needed). **One row per person**:
     later conversations are appended to that row, not given new rows.
   - Each conversation holds **date + type** (coffee chat / call / info session / email / in person), **notes + postmortem Doc
     link**, and an **AI grade + takeaways** (what they promised: intro, referral, resume review). No next-step field.
   - Proposed cell mapping (confirm with the owner before building): Name / Email / Position / Location copied from the
     linked person; Date = latest conversation; Conversation = types and count ("Coffee chat ×2 · Info session"); Notes =
     one dated line per conversation + the Doc link; Comments = latest grade + takeaways. Full detail lives in the app
     (`contact.chats[]`), the sheet keeps the summary.
   - The manual log tab (6), Google Docs import (7), transcripts and calendar calls all write through this same path.
6. **Manual activity log tab: BUILT 2026-10-19 (/log).** A page to log by hand what the owner did (conversations, emails, calls, coffee chats), each
   attached to a person (depends on 5).
7. **Google Docs → conversations:** the owner keeps call notes / postmortems in Google Docs. Auto-import them into the
   conversation records (and the spreadsheet), matched to the person, then AI-grade them like transcripts (`api/prep/grade`).
   The owner has enabled the APIs and will re-accept Google permissions. They asked for the "Google Docs MCP" rather than
   the plain Docs REST API, so confirm what that means for a deployed app before building.
8. **Admin tab:** AI usage per task type (draft, fill, grade, bank brief, prep, filter, extract…), tokens and estimated
   cost per user and per route, over time. Needed before offering users **free tokens for paid AI with limits** (per-user
   quotas, server-side metering of the owner-paid key; today every AI call uses the user's own keys and nothing is logged
   except `[ai]` lines in Vercel logs).
9. **Spreadsheet typing is slow (owner, 2026-10-21, "super slow"):** after the extension work (agent test bench, then
   Granola), profile and fix input latency on /sheet. Likely suspects: every cell commit runs `syncGridEdits` (two full
   `parseSnapshots` passes over all tabs) plus `contactPatches` for every contact, and the whole grid re-renders. Measure
   first (React profiler / performance marks), then e.g. parse only the edited tab, memoize derived patches, virtualize rows.

## 0. Owner's next priorities (2026-10-06)

**a) Desks per bank (specialty firms). DONE 2026-10-06** (`lib/specialty.ts`, see CLAUDE.md). Open question: should NY TMT
shops (LionTree, Raine, Allen) count for the NY Generalist desk? Today they don't. Today a desk is "not offered" only when the COVERAGE tab says the office doesn't
hire, or names exactly one other team (`desks.ts#deskStatus` → `offices.ts#officeTeam`). A specialist firm with no
COVERAGE detail (Leerink = healthcare; the owner applied anyway) still counts as a Tech / Generalist gap everywhere.
Plan: a bank-level specialty (`banks.ts`: Leerink → Healthcare, Qatalyst / Tidal → Tech, Houlihan RX, …, editable on
/coverage) that marks desks of other teams `not_offered`, unless the owner opts a desk in. An application to a specialist
firm adds the firm without implying the owner's desks apply there.

**b) Redesign for general users.** The sidebar has 9 items and the pages are dense. Simplify the nav (e.g. Today /
People / Emails / Banks / Settings), hide power features (Email lab, sheet grid tools) behind "Advanced", and add a real
user guide: screenshots plus a guided tour (Clippy-style, step by step over the live UI), along with the owner's "20
essentials" (to be written by the owner).

**c) Calendar-aware outreach (requested 2026-10-06, later).** Read the owner's Google Calendar (read-only scope, through the
same server Google connection as automatic sending) for info sessions / coffee chats / recruiting events:
- Match events to banks (title, organizer domain, attendees' domains → `canonBank`) and to contacts (attendee emails).
- People the owner just met at an info session: "no need to cold-email" (suppress on Drafts / Find / coverage insights).
- Banks with an info session today/yesterday: a WhatsApp nudge to follow up with the people met, then a reminder ~1 week later
  to "bug them" (same 9am digest, new section, e.g. "*Info session follow-ups*").
- Log the event on the bank (coverage card: "Info session 10/3") and count it as a touch for the desk.

**d) Later: "browser use".** An agent layer on top of the existing infra (Claude driving the dashboard / Gmail). Not now.

## 1. Real 9am "what's due today" WhatsApp ping — BUILT 2026-10-06 (QStash + Upstash Redis; see CLAUDE.md "Automatic sending")

Left: watch the first real sends/texts in Vercel logs; Google app verification if more than ~100 people use it.
Original plan, kept for reference:

**Built so far (10/2026):** the browser sends the WhatsApp digest itself (`Shell#useDailyWhatsApp`), once a day the first
time the dashboard is open at/after 9am. A day the dashboard is never opened gets no text; that's what this item fixes.

**Goal:** every morning around 9am (user's timezone) a WhatsApp message lists who to follow up with today, even if the
dashboard isn't open. Only the ping is wanted, not pre-scheduled "planned" messages (ntfy/Twilio scheduling can be
demoted in the UI once this ships).

**Why it needs new infra:** all data lives in the browser (IndexedDB), so the server doesn't know who's due. The
browser must push a small due-list snapshot to server storage, and a cron job reads it and sends.

**Plan**
1. Storage: provision a store from the Vercel Marketplace (Upstash Redis is simplest, or Vercel Blob with one JSON
   per user). Load the `marketplace` / `vercel-storage` skills first.
2. Identity: no accounts exist. Generate a random `pingId` (128-bit) in Settings, and use it as the storage key.
   The user's CallMeBot phone + apikey have to be stored server-side too (encrypt at rest with an env secret).
3. Sync: whenever contacts change (debounced) and on app load, POST `/api/ping/sync` with
   `{ pingId, tz, phone, apikey(enc), days: { "YYYY-MM-DD": ["Name (Bank NY): Follow-up #1", …] } }` for the next ~35 days
   (reuse `upcomingDigests` in `src/lib/reminders.ts`). Store no emails or notes, only names, banks and labels.
4. Cron: `vercel.ts` → `crons: [{ path: "/api/ping/cron", schedule: "0 * * * *" }]` (hourly). Hobby plans only allow
   daily crons, so either run at one fixed UTC hour or upgrade. Each run: for each user whose local time is 9:xx and who
   hasn't been pinged today, send `days[today]` via CallMeBot and record `lastSent`. Protect the route with `CRON_SECRET`.
5. UI: Settings → WhatsApp → toggle "Daily 9am ping" (shows last sent time). Keep "WhatsApp me today's list" as manual.
6. Privacy note in the UI: what gets stored server-side, plus a "Delete my ping data" button.

## 2. Background Gmail sync with the tab closed
Today sync needs one click per browser session (Google token model). To sync from a cron: switch to the OAuth **code** flow with
offline access, store the refresh token server-side (encrypted), and use the **client secret** there (never in the browser). This
shares its storage and cron with item 1, so build them together.

## 3. Smaller follow-ups
- Template editor: expose the `step` field for follow-up templates (import sets it; manual editing can't yet).
- Rate-limit `/api/keys/test` (it can be used as a key-checking oracle; low risk, but cheap to add).
- Browser click-through test of all pages with real keys (never done in-session: the browser tool was denied).
- Consider merging legacy `(NY)` tabs into the main bank tabs in the owner's workbook.

## Gmail labels that mirror outreach state (docs/outreach-rules.md A5): not built

`Outreach/SEND NOW`, `Outreach/HOLD - desk full`, `Outreach/Sent - waiting`, `Outreach/Replied`, `Outreach/Bounced`,
`Outreach/CHECK - email or role`. Creating labels and labelling threads needs the `gmail.modify` (or `gmail.labels` + modify)
scope. The app asks for `gmail.compose` + `gmail.readonly` only, so this means a scope change and new consent. Decide with
the owner before adding it. Then: `labels.create` once, and `threads.modify` from `gmailSync` when the status changes.
