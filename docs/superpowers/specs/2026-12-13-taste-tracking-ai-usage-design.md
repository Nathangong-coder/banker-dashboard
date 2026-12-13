# Recruiting taste, wider open tracking, AI usage by task, bank-type groups (owner, 2026-12-13)

Four projects, built in this order: **1 open tracking → 2 AI usage → 3 bank-type groups → 4 recruiting taste.**
Each ships as its own commit(s) and passes `npm run build`, `typecheck`, `lint` and the relevant `check:*`.

## Why (owner's words, condensed)

- "Upgrade the whole site so it's more tailored": setup asks for your top 10 banks and roughly which teams at each;
  everything leads with those. Saved on the account as "user taste", with the data model left open because Coverage
  may be ported into / integrated with other businesses later.
- The Process tracker (and Bank coverage) should group banks by type (Bulge Bracket, Elite Boutique…), each group
  collapsible with a colored summary.
- Email tracking showed only 6 emails. It should cover every email the owner drafts, by hand or through Coverage,
  without canceling and re-scheduling anything. Later: phone Gmail too (once the iOS / Android app exists).
- AI usage should be split by task with a pie chart, look like DeepSeek's usage page (`DeepSeek - AI usage reference
  image.png` in the repo root, local only), filter by ticking several tasks, show a stacked bar chart (detailed = a
  color per task, summary = one color), log by the hour from now on, and export a PDF.

## Goals / non-goals / anti-goals

- **Goals:** as above.
- **Non-goals:** hiding banks outside the top 10 (they stay, ranked below and unhighlighted: owner, 2026-12-13);
  per-bank office picks in setup (offices stay one list); tracking emails written AND scheduled on the phone in one
  go (later, with the phone app); editing emails already in Gmail's Scheduled folder (impossible: Gmail's API has no
  edit for them, and canceling / re-scheduling is ruled out by the owner).
- **Anti-goals:** Coverage changing a draft's wording, recipients, attachments or thread; touching personal email;
  overwriting a draft the owner is in the middle of writing; anything that makes bank mail filters likelier to block
  the owner's emails; a heavier page or more Redis / Vercel usage than the features need (see "Usage budget" in
  CLAUDE.md).

## Answers given to the owner (keep consistent with the UI copy)

- **Can bankers see the pixel?** Not in normal reading: it's a 1×1 transparent image at the very end. It can be
  noticed by: anyone viewing the email's source; tracker-detecting add-ons (e.g. Ugly Email, PixelBlock; some mail
  apps mark "this email contains a tracker"); security teams reading gateway logs. Many bank Outlook setups block
  remote images until "download pictures" is clicked: then nothing loads, no open is recorded, and the banker only
  sees Outlook's usual "some pictures were blocked" bar, which every HTML email gets.
- **Will it get emails rejected?** One image from an HTTPS address rarely decides it: gateways (Proofpoint, Mimecast,
  Microsoft Defender) weigh the sender's reputation, SPF / DKIM, links and attachments (the resume PDF is the bigger
  factor). The likelier effects are the image being stripped or blocked (no open recorded) or, rarely, a delay.
  The image is served from `banker-dashboard-three.vercel.app`, a shared-hosting domain, which some URL filters
  score lower than a custom domain. There's no data to give a rate, so project 1 adds a way to measure it (E5 below).

---

## 1. Open tracking for every draft

### Today (why the count is low)

A pixel is added only by `lib/trackingActions.ts#pixelFor`, called when Coverage itself writes a Gmail draft, and only
while Settings → Track opens is on. Not tracked: drafts made before it was turned on (until Redraft); anything written
in Gmail (the extension's compose tracking, `extension/sites/gmail.js`, is test-build only); holiday check-ins
(`lib/checkIns.ts` never calls `pixelFor`). A tracked email only counts as "sent" once `sentMatches` lines it up with
the contact's send date.

### Approaches considered

| | Covers | Doesn't cover | Picked |
|---|---|---|---|
| A. Server adds the pixel to drafts already in Gmail (`drafts.get` raw → append image → `drafts.update`) | drafts that sit ≥ 10 min, from any device, tab closed | write-and-schedule-immediately | **yes** |
| B. Extension adds it in Gmail's compose window (exists, test build) → store build | everything written in Gmail on the computer, incl. immediate Schedule send | phone | **yes** |
| C. Cancel + re-schedule scheduled emails with a pixel | everything | n/a | **no** (owner ruled it out) |

### A. Draft sweep (server)

- New `lib/server/draftSweep.ts`, run from the hourly `tick` and from `api/server/sync` (≥ 5 min apart per account,
  `minGapMs` like `trackAccount`), only for accounts with tracking on (sync body sends `tracking: {on, sweep}`; kept
  on the account as `account.tracking`).
- `drafts.list` (newest 50) → `drafts.get?format=metadata` for To / Cc / internalDate → candidates:
  - addressed to someone in `account.people` (or an alias) or to a domain a contact uses / `BANK_DOMAINS`;
  - message not modified for **10 minutes** (internalDate; avoids a draft open in Gmail);
  - not already carrying our pixel path (`PIXEL_PATH_RE`).
- For each (≤ 25 per run): `drafts.get?format=raw` → pure `lib/mimePixel.ts#addPixelToRaw(raw, url)`: find the
  `text/html` part (top level or inside multipart/alternative / mixed / related), decode its transfer encoding
  (quoted-printable / base64 / 7bit), insert `<img …>` before the final `</div>` / `</body>` (else append), re-encode
  as base64 with 76-char lines, leave every other byte of the message as it was. No html part (plain-only draft) →
  skip. Any parse doubt → skip. Then `drafts.update {id, message: {raw, threadId}}`.
- Re-check right before the update: `drafts.get?format=metadata` again; if internalDate moved, skip this round.
- Pixel ids are minted server-side with the account's pixel key (same as `api/server/pixel`). Each added pixel is
  stored in `sweep:<id>` (hash, 14-day TTL) as `{id, to[], subject, draftId, threadId, at}` and returned in the sync
  response until acked (same pattern as reply texts). The dashboard registers them as `TrackedMessage` with
  `source: "sweep"`, the contact matched by address, kind = first / follow-up #n / reply by the contact's state (pure
  helper in `trackingActions.ts`, covered by `check:opens`).
- Gmail push (when configured) also watches `DRAFT`, so a changed draft triggers a sweep ≥ 10 min later instead of
  waiting for the hour. Without push, the hourly tick + syncs are the cadence.
- Setting: Settings → Email → Sending → Track opens → "Also add it to drafts you write in Gmail" (on by default when
  Track opens is on). Needs automatic sending's Google connection (`gmail.compose`, already granted).

### B. Extension compose tracking in the store build

- `pack-extension.mjs`: stop stripping `sites/gmail.js` / the tracking options; keep stripping `gmailSchedule.js`
  (scheduling stays test-only). `mail.google.com` stays an **optional** host permission, asked when the user turns
  "Track emails I write in Gmail" on (Options, or a button on the tracking status card that asks the extension).
- Bump the extension + `SITE.extension.version` together; update `extension/README.md`'s store answers,
  `/extension/privacy` §5a and `/privacy` §8 + `legalUpdated`.

### Also in this project

- `checkIns.ts` gets `pixelFor` (kind `"check-in"`, new `TrackedKind`).
- Tracking status (`components/TrackingStatus.tsx`, `/tracking`) rewritten in plain words: **Tracked** (sent emails
  carrying the image) · **Waiting** (drafts / scheduled with the image) · **Sent without it** and why (before you
  turned it on / written in Gmail without the extension / on your phone / plain-text draft), each a number with the
  list behind it. "What an open means" in two lines (opens are "at least": blocked images = no open; Apple Mail and
  scanners can open on delivery, shown separately).
- **E5 "tracked vs not"** (owner may switch it off): an experiment in `settings.experiments`, 90 / 10 tracked /
  untracked on first emails, so reply rate and bounces can be compared with the lab's existing verdict rules. Pixel
  skipped for the untracked arm (`pixelFor` checks it). Off until the owner turns it on in Settings → Experiments.

## 2. AI usage by task

- **Hourly log from now on.** Key `YYYY-MM-DDTHH|task|provider/model` (UTC hour). Hours older than 14 days roll up
  into the existing daily keys (`YYYY-MM-DD|…`) so the synced `s:aiUsage` doc stays small; 120 days kept. Old daily
  keys keep working (they show in day views; hourly views note "hourly since Dec 13").
- **Tasks.** `callApi` sends `x-ai-task` (a task id) from each caller; the server only echoes it back into
  `x-ai-usage` (never trusted for anything else; unknown ids → the route's default). Tasks and categories in
  `lib/aiTasks.ts` (pure):
  - Email drafting: first emails, follow-ups, thank-yous (info sessions), check-ins, scheduling replies, cover letters
  - Reading email: replies, noise filter, availability, application emails
  - Prep: coffee chat prep, bank briefs, grading chats
  - Finding people: screening, LinkedIn keywords, info-session captures
  - Applications: application answers, job review
  - Templates & lab: importing templates, new angles
  - Browser agent: Gmail scheduling fallback, application autofill (the extension's `/agent` usage)
  - Other: key tests, anything unmapped
  Sending an email uses no AI (said on the page).
- **Page** (Analytics → AI usage), DeepSeek layout in Coverage's tokens (light / dark):
  - Filter bar: Time (today, 7 / 30 / 90 days, custom), **Tasks** (a menu of checkboxes, by category, "all"), Model,
    Clear filters, **Export PDF**.
  - Highlights: Cost (USD, estimate) · Requests · Tokens.
  - Main chart: stacked bars over time (hours when the range ≤ 2 days, else days), metric switch Cost / Requests /
    Tokens, and **Detailed** (a color per ticked task) / **Summary** (one color) switch.
  - Pie (donut) by task category, with the legend as a small table (share, cost, requests).
  - Per model (like DeepSeek's "deepseek-flash" row): requests over time + tokens stacked input / cached / output.
  - Table by task (calls, tokens, cost).
  - Charts are hand-drawn SVG components (no chart library), colors from tokens per the dataviz skill.
- **PDF export:** a generated download (`coverage-ai-usage-YYYY-MM-DD.pdf`) with the period, filters, the three
  numbers, the stacked chart, the pie and the task / model tables. Library: `jspdf`, loaded only when Export is
  pressed; charts are rasterised from their SVG.

## 3. Bank-type groups (Process board + Bank coverage)

- Type = `coverage.tierOf` (yours) > the workbook's lists > the built-in lists (`segments.ts#tierIndex`); unknown =
  "Other firms". Order by `tierRank`: Bulge Bracket, Elite Boutique, Middle Market, other IB, Private Equity, Other.
- **Process board:** one collapsible lane per type across the step columns. Lane header: type name, bank count, a
  thin bar split by the banks' health colors (the card colors) and a one-line count by step ("3 networking · 1
  applied"). Collapsed = header only. State per lane in localStorage (`process:lanes`). Existing filters (tier select,
  search, starred / active) keep working; the tier select goes away (the lanes replace it).
- **Bank coverage grid:** the same grouping as collapsible row groups, header summary = the progress-step colors
  (`bg-step-1..4`) of that group's cells.

## 4. Recruiting taste

- **Data** (`lib/taste.ts`, pure, `check:taste`; stored as `settings.taste`, synced as its own `s:taste` doc):

  ```ts
  interface Taste {
    version: 1;
    updatedAt: string;
    /** Ordered, ≤ 10. key = canonBank; name as typed. */
    firms: { key: string; name: string; teams: string[]; offices?: string[] }[];
    /** The offices you're recruiting in (one list for every firm unless a firm sets its own). */
    offices: string[];
    /** Open for later dimensions (roles, sectors, products…), so other businesses can read the same shape. */
    extra?: Record<string, string[]>;
  }
  ```

  Helpers: `inTaste(key)`, `tasteRank(key)` (0–9, else 10+), `tasteTeams(key)`, `sortByTaste(list, keyOf)`.
- **Setup:** the Firms step becomes "Your top 10 banks": search + suggestions (tier order), each picked firm a row with
  team chips (the setup's TEAMS, multi-select, default = your cycle's teams), drag to reorder. The current per-cycle
  firm lists still exist ("Also keep an eye on…", optional).
- **Existing accounts:** on first load after this ships, taste is seeded from `coverage.processStars` (ordered by
  tier) + `coverage.deskPick` teams, and Home shows "Confirm your top 10" until confirmed.
- **Stars = the shortlist.** Starring a bank adds it to taste (11th → "replace which?"); unstarring removes it. One
  concept, not two.
- **Teams per bank:** taste teams × taste offices = that bank's default desks (`bankDesks.ts#targetDesks` base when the
  bank is in taste and has no `deskPick`). Checked / unchecked on the Process card, the bank page "Desks here" and
  Settings → Recruiting → Your top banks.
- **Everywhere you set things:** taste firms first + a quiet highlight (star icon, no pill: DESIGN.md B-3) in the
  Process board (first in every lane / cell), Bank coverage, Outreach board, To-do, Cold / Warm follow-ups, Things to
  think about, Find people's company list, Find jobs, Applications, global search, and the 9 PM text's Big banks
  section. Notifications (built later) read `taste` from the account.
- `settings.taste` goes to the server with the sync body (like `textLayout`) so the 9 PM text and later notifications
  can use it.

## What's left to the builder

File / component names beyond those above, the exact lane summary layout, chart details, the PDF layout, which
pages get the taste sort first if time runs short (Process, Bank coverage, To-do, follow-ups first).

## Calls I made (owner to check)

- E5 tracked-vs-untracked experiment (off until you turn it on).
- The sweep waits 10 minutes after a draft's last edit and only touches drafts to bankers.
- Hourly AI data kept 14 days, then rolled into days.
- PDF via a small library loaded only on Export.
- Stars and the top 10 become one thing.
- Tier select on the Process board replaced by the lanes.
