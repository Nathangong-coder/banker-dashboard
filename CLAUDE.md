@AGENTS.md
@docs/outreach-rules.md
@docs/DESIGN.md

# Coverage: IB networking dashboard (agent handoff notes)

## Every task: the owner's standing checklist (owner, 2026-12-15)

Before calling any task done, also check these and say what you found (even "nothing new"):

1. **UI, in Claude in Chrome.** Open what you changed (and the pages it feeds) in the owner's Chrome with Claude in
   Chrome, look at it, and diagnose UI gaps: clutter, repeated people / numbers, things that look clickable but
   aren't, empty states, spacing, 390 px. Fix what's clear; list the rest. Demo data on 127.0.0.1 (`next dev` /
   `next start -H 127.0.0.1`) for anything that writes; the owner's signed-in production site only to look or with
   their test contacts (Sharma: Jai Sharma, Andrew Sigh, and plus-addresses of the test inbox).
2. **Email send speed.** Time click → draft in Gmail → scheduled in Gmail on a test contact (2026-12-15 baseline:
   ~3.8 s draft + ~3.9 s dashboard prep + ~18.5 s extension Gmail run + ~2 s confirm ≈ 28 s waited). Any new delay
   on that path is a bug to fix or report. Time it with a page-side log of `fetch` + extension `message` events;
   a fetch wrapper must handle `URL` / `Request` inputs (`String(input.url ?? input)`), or Next's router breaks.
3. **Account sync.** The header must not sit on "Not saved"; a 400 from /api/sync/push means a doc the server refuses.

A Next.js 16 app (App Router, React 19, Tailwind v4, TypeScript) deployed on Vercel. It helps one student run IB recruiting outreach:
enrich emails in their .xlsx → find new bankers → draft emails → track follow-ups. See README.md for the user-facing overview.

## Commands

```bash
npm run dev                                   # localhost:3000
npm run build                                 # must pass before pushing (Vercel runs this)
npm run typecheck && npm run lint
npm run check:workbook -- "path/to/file.xlsx" # parser + write-back round-trip on a real workbook (no browser needed)
npm run check:templates -- "file.docx" ["Sender Name"]  # template-doc importer output (PROFILE='{"school":"UCLA",...}' to generalize)
npm run check:coverage -- "path/to/file.xlsx" # scoreboard for no desks / SF Tech / NY Generalist / both (must all differ)
npm run check:outreach                        # outreach rules: one rendered email per affinity, 80/20 + 70/30 shares, send window
npm run check:firms [-- "file.xlsx"]           # built-in firm facts: collisions, golden cases, guardrails, freshness, tab vs lists
npm run check:contrast                        # WCAG AA contrast of the palette pairs the UI uses (globals.css tokens)
npm run check:scheduling                      # availability → their time zone, calendar busy, phones, invite text
npm run check:selectors                       # no zustand selector returns a fresh object/array (React #185 "This page couldn't load")
npm run check:conversations                   # Conversation table: rows link to people (no duplicates), "• " lines only, idempotent writes
npm run check:apply                           # application autofill planning: profile rules, AI-only questions, never-filled fields
npm run check:jobs                            # job finder: career boards from links, internship / banking / US filters, dedupe; recruiters
npm run check:sync                            # account sync docs: round trip, one edit = one doc, tombstones, two tabs adding, push batches
npm run check:outreachhome                    # Outreach home: board ranking, LinkedIn queries / cards, word-for-word follow-ups
npm run check:followtiming                    # follow-up timing (draft day 5 / warn 6 / due + alert 7), smart lines, alerts
npm run check:timing                          # follow-up times suggested from your own sends, silent banks: what to change, follow-up wording test
npm run check:rolodex                         # Rolodex: who replied / talked / referred, order, filters, CSV
npm run check:pageviews                       # bank page desk sections (everyone once), Cold outreach + Outreach home sections
npm run check:flow                            # find → bank offices → draft → schedule → deleted draft, schedule runs, LinkedIn v2, tracking status
npm run check:emailfind                       # email lookup: Apollo / Hunter answers (mocked) → steps, candidates, actions, the Find emails box's lines
npm run bench:autofill | bench:gmail | bench:ui | bench:site  # how long things take, before / after: docs/benchmarks.md
npm run check:applied                         # "you applied" texts from the server: which emails count, firm, role, the text, what the dashboard pushes
npm run check:openings                        # opening alerts: Adventis layouts, career boards, roles / offices, the text, what the dashboard pushes
npm run check:meetings                        # calendar events: coffee chat, interview, info session, group event or neither
npm run check:mcp                             # ChatGPT / Claude connector: OAuth rules, every tool on demo data, directory rules, skills name real tools
npm run check:connect                         # the same connection end to end in a browser (needs a build; in-memory store) [-- --shots <folder>]
npm run pack:chat                             # ChatGPT + Claude upload ZIPs from plugin/coverage → dist/
npm run check:tailor                          # tailored first emails: the career path read by code, questions only when turned on, never invented, 2 hooks max
npm run check:compare | check:compare:live     # Comparison: the reasons add up, small groups never shown | sharing on the built site, in and out
npm run check:tags                            # email tags: every wording the app writes, older sent emails, your own tags, follow-ups, the numbers
npm run check:quickemail                      # /thank-you + /session-email: session names cleaned to the bank, the info-session template word for word
npm run check:smartreply                      # Smart reply: made-up emails of each kind → the reply, never an invented time / name / firm [-- --show]
npm run check:replyalert                      # Reply alerts: who decides what an email is about, what may go out in one press, the call's words, the examples
npm run check:replyalert:live                 # the same end to end: built site, stand-ins for Gmail / Twilio / Pushover / Jev / AI / QStash [-- --shots <folder>]
npm run try:reply                             # what real models write back to made-up emails (keys from .env) [-- --model provider:model,… --email "…"]
npm run check:asks                            # application emails: who to ask at a firm you applied to, when it goes quiet; a firm's confirmation → the Process tracker
npm run check:digestemail                     # daily digest email: what's in it, each name's link, the message Gmail gets
npm run check:digestemail:live                # the same end to end: built site, stand-ins for Gmail / QStash: the alarm, once a day, a retry
npm run check:stages                          # application news from email (interview, test, offer, no): reading, one text each, jobs, to-dos
npm run check:store                           # Postgres store answers like Upstash Redis for every call the server makes (.env.local + .env.neon)
npm run db:setup / db:migrate [-- --dry-run]  # create the Postgres tables / copy Redis → Postgres (see "Server storage")
```

**Parallel branches:** several chats work on this repo at once, and each adds its own dated section at the end of this file,
so merges conflict there. Keep both sections (neither replaces the other), then run typecheck, lint, the build and both sides' checks.

There is no unit test suite. `check:workbook` and `check:templates` are the regression checks for the two parsers.
Open work is tracked in **TODO.md**. The next big item is the real 9am WhatsApp ping (Vercel Cron + storage).
The owner's real workbook (`IB Recruiting - Master Spreadsheet vF.xlsx`) sits in the repo root locally but is **git-ignored and must
never be committed** (`*.xlsx`, `*.pdf`, `.env*` are ignored). The same goes for `Follow up Templates.docx` (the owner's template source; commit it only if asked).
`.env` holds the owner's Google CLIENT_ID/CLIENT_SECRET. The secret is used **only server-side** for automatic sending (Vercel env
`GOOGLE_CLIENT_SECRET`, sensitive, never sent to the browser) and **must never be printed, logged or committed**. `.env.local` sets
`NEXT_PUBLIC_GOOGLE_CLIENT_ID` (not secret) as the deployment's default Gmail client.

## Architecture: where things live

- **Accounts (2026-10-25, see "Accounts + login" below): the user's Coverage account is the source of truth**; each browser keeps a
  per-user cache. A Zustand store (`src/lib/store.ts`) is persisted to IndexedDB via `idb-keyval` under a namespace (`switchNamespace`:
  `u:<user id>`, `legacy` = pre-account data, `demo` = memory only). Large blobs (the original workbook ArrayBuffer, parsed sheet
  snapshots, the resume, the logo, extra resumes, the File System Access handle) are stored under separate `blob:*` keys (prefixed by
  the namespace) through the `blobs` helper, not inside the JSON-persisted state; all but the file handle sync to the account.
- **Bring your own keys, several per service.** `settings.vault.{apollo,hunter,serper,ai}` are ordered `ApiKeyEntry[]` lists.
  Every key is live-tested by `api/keys/test` **before** it's stored (`components/KeyVault.tsx`); single-value connections
  (Gmail, WhatsApp, ntfy, Twilio) are also saved only after a successful test. `lib/api.ts#callApi` sends all usable keys as
  JSON-array headers (`x-apollo-keys`, …) plus `x-ai` = `{provider, model, keys[], baseURL}`. On the server,
  `lib/server/keys.ts#withFallback` tries keys in order and falls through only on key problems (401/402/403/429/credits/quota).
  Server routes are **stateless proxies** that must never log or store keys. User-supplied base URLs go through
  `assertPublicHttps` (SSRF guard).
  - `api/enrich`: Apollo `people/bulk_match` (≤10 per call), then Hunter email-finder as a fallback.
  - `api/prospect/search`: Serper (Google search of `site:linkedin.com/in`), plus optional Apollo `mixed_people/api_search` → `bulk_match` by id.
    Apollo search returns obfuscated last names and no LinkedIn, so a match call (which costs credits) is needed to reveal them.
  - `api/prospect/filter`: AI screens candidates against the user's criteria text (structured output).
  - `api/draft`: `mode: "assign"` picks a template per contact; `mode: "fill"` rewrites `[[AI: …]]` slots.
  - `api/notify`: ntfy push (optional `At` delay, max 3 days on ntfy.sh), Twilio SMS (`ScheduleType=fixed` needs a MessagingServiceSid),
    or WhatsApp via CallMeBot (`GET api.callmebot.com/whatsapp.php`; self-only, send-now, no scheduling, free for personal use).
- **AI:** AI SDK 7 (`generateText` + `Output.object`; `generateObject` is gone). `lib/server/ai.ts#makeModel` supports anthropic,
  openai, google (Gemini), deepseek, glm (Z.ai via openai-compatible; China base `open.bigmodel.cn/api/paas/v4`), gateway, and custom
  OpenAI-compatible. Routes call `withAi(req, model => generateText(...))`. The provider is chosen explicitly in Settings, **never guessed from the key**:
  a Gemini key once got routed to the Gateway ("Unauthenticated… AI_GATEWAY_API_KEY"). The v1→v2 store migration guesses once from prefixes.
  `lib/keys.ts#pickDefaultModel` picks a default from the provider's model list (watch substring traps: "gemini" contains "mini").
- **Gmail is 100% browser-side** (`src/lib/gmail.ts`): Google Identity Services **token model** popup, which needs only a Client ID and no secret.
  The Client ID comes from `lib/keys.ts#googleClientId` (user's own, else `NEXT_PUBLIC_GOOGLE_CLIENT_ID`). The Google Cloud client must list the site under
  *Authorized JavaScript origins* (not redirect URIs). `connectGmail` rejects partial consent. Setup guide + error explainer: `components/GmailSetup.tsx`.
  Scopes: `gmail.compose` + `gmail.readonly`,
  then direct REST calls. `createDraft` builds MIME by hand (resume attachment, and `threadId`/`In-Reply-To` for follow-ups).
  `syncContact` reads `in:sent to:X` and `from:X` to backfill sentAt / followUps / repliedAt.
- **Resume** (`components/ResumeCard.tsx`, on Settings → Profile and /drafts): one file in `blob:resume`, `state.resumeAddedAt`. Attached
  only to first cold emails (`template.kind === "initial" && attachResume`); follow-ups and scheduling replies never attach it. Replacing it
  doesn't touch existing Gmail drafts; the card counts unsent ones made before the upload ("Update Gmail draft" re-attaches).

## Spreadsheet model (`src/lib/workbook.ts`): read this before touching it

- Parsed with ExcelJS **in the browser** (dynamic import). A contact table is any row whose headers include Name (or First+Last) **and**
  Email or LinkedIn. Header synonyms are in `HEADERS`. A tab titled "X Application Tracker" makes X the bank.
- The owner's bank tabs have two tables: a "Conversation" table (row 5) and a "Contact Information" table (row ~18, the one with LinkedIn
  and Status). The same person in both is merged by `dedupe`, which prefers the LinkedIn table as the write-back target.
- **Regions:** `Region = SF | LA | NY | CHI | Other` (`types.ts#REGIONS`). `detectRegion` checks NY, Chicago, LA (LA before SF: "Los Angeles,
  California" is LA), then Bay Area. An unmapped city is "Other". Only a blank location on a bank tab defaults to SF (it used to default
  everything, which put Chicago on the West Coast). Store v5 migration re-detects regions.
- **Titles:** `lib/titles.ts#currentTitle` takes the headline's first seniority word, skipping former/ex/incoming. Find uses
  `reconcileTitle(headline, aiPosition)`, since the AI screen sometimes returned an old role from the snippet. v5 migration fixes non-sheet
  contacts whose headline disagrees.
- **Region:** SF and NY people share **one bank tab**. The region is read from the Location (or legacy `Location/Team`) text (`detectRegion`),
  with legacy `(NY)` tabs as a fallback, and bank tabs otherwise default to SF. When the region is changed by hand, `locationForRegion` sets the
  location to the region code. `allocateRow` always prefers the main (non-"(NY)") bank tab.
- **Location vs team** (`src/lib/locationTeam.ts`): contacts have separate `location` ("SF", "Menlo Park") and `team` ("Tech", "RX").
  A combined `Location/Team` cell is read with `splitLocationTeam` and written back as `joinLocationTeam` ("SF · Tech"), compared by meaning
  so untouched cells are never rewritten. Sheet view's "Split Location/Team" (`splitLocationTeamPatches`) renames the header to Location and
  uses the table's first empty column (G on the owner's tabs) as Team, as reviewable manual patches. On save, `locationTeamDropdowns` adds
  Excel list validations with the error alert off (pick or type). Options = defaults + every value in use (`locationTeamOptions`), which is how
  "self-add" works. Store v4 migration splits old combined `location` values.
- **Write-back never mutates the original directly.** The grid shows `snapshot + patches`. Patches = `contactPatches(contacts, snapshots)`
  (derived: found emails, status changes, location/position edits, new people in blank numbered rows) merged with manual cell edits
  (`state.patches`). `buildWorkbook(originalBuffer, patches)` produces the file. After a save, the saved file becomes the new baseline
  (`saveWorkbook` re-parses it).
- **Grid edits are live:** `setCell` runs `syncGridEdits`, which parses the sheets (`parseSnapshots` over `applyPatches(snapshots, patches)`)
  before and after the edit and applies only the difference to contacts. A name typed into a contact table adds a contact, and later cell edits update it.
  Clearing the name removes the contact only if the dashboard holds no work for it. The list view's "Add contact" (`components/AddContact.tsx`
  → `actions.ts#addManualContact`) creates a `source: "manual"` contact in an `allocateRow` slot.
- **Formatting:** `readFormat` stores per tab `SheetSnapshot.format`: deduped cell styles (fill, font color, bold/italic/underline, size,
  alignment, wrap, borders; theme colors resolved from the workbook theme XML + tint), column widths / row heights in px, merges, and
  hidden rows/cols. SheetGrid renders it inline (merges as row/colSpan, off while "Contact rows only" is on). Unsaved cells keep the
  brass/green highlight on top. Snapshots from before this (`format.version !== FORMAT_VERSION`) are upgraded once in `Shell` from the
  stored workbook blob (`readFormats`).
- **Links between tabs** (`src/lib/sheetLinks.ts`): ExcelJS 4.4 drops `<hyperlink location="MS!A1">` on read and can't write them
  (it makes every link an external relationship), so every save used to strip OVERVIEW → bank tab and each title → OVERVIEW.
  They're read from the sheet XML with JSZip into snapshot cells as `link: "#MS!A1"`, and `buildWorkbook` writes them back into the
  saved XML (original links + patches; retyping keeps the link, clearing removes it). SheetGrid follows them (opens the tab, selects the
  cell). A link to a missing tab (the owner's ACTIVE BAY has `null!A1`) falls back to the tab whose bank matches the cell text.
  FORMAT_VERSION 2 re-reads links for older imports. Verified in real Excel via COM (Hyperlinks.SubAddress + Follow).
- **Ctrl/Cmd+S** (`WorkbookControls#useSaveShortcut`, mounted in Shell) blocks the browser's "Save page" and saves the workbook in place.
- Grid edits sync against `derived + manual` patches, so edits to a row that only exists as a pending dashboard write (Add contact /
  Find people) reach that contact. A non-sheet contact "owns" its row. Drafts shows `comment` (column J, Connection / Comment) as Notes.
- **Mass delete / reset** (store `deleteContacts`, `deleteRows`, `resetTracker`; `workbook.ts#blankTablesPatches`): All contacts →
  select → "Delete N" (optionally their rows, shifted up per table bottom-up; the row's old id is dropped from the match set
  because the person below inherits it). The grid's Delete row on a multi-table selection (Ctrl+A) deletes each table's part
  separately, keeping banners/headers. "Reset tracker" blanks every contact table (or one tab) as pending patches, or downloads
  a blank copy (`actions.ts#downloadBlankCopy`); headers, `#`, other tabs and formatting stay. All are one Ctrl+Z step.
  The "Not in the spreadsheet" filter lists dashboard-only contacts (`!ref`). `importWorkbook` merges by id only when
  `samePerson` (name / email / LinkedIn), so another workbook's row 19 doesn't inherit the old row 19's status, and a pending
  dashboard contact whose row is taken in the imported file loses its `ref` instead of overwriting someone.
- **Row → contact:** rows the parser can't see as people (no name in a table, or not in a table at all) get a "+" by the row number when
  `draftFromRow` reads a person from them. Outside a table it needs a LinkedIn or an email, since labels like "Bulge Bracket" look like names.
  Clicking opens AddContact pre-filled, with `ref` = that row (the table's columns, or the columns the values were found in). On the owner's
  workbook no existing row gets a "+", so keep it that way when loosening the heuristics. The tab bar search matches tab names and bank names (`canonBank`).
- **Grid (`components/SheetGrid.tsx`) is Excel-like:** click/drag/Shift selection, arrows/Tab/Enter, type-to-edit, a formula bar, Delete clears,
  copy/cut/paste as TSV (pastes from Excel; one value fills a block), Ctrl+Z (`state.gridUndo`, 50 steps, session-only, reset on import/save),
  and a right-click row menu. **Row delete/insert (`workbook.ts#shiftTableRows`, `store#shiftRows`) shift values only inside the contact table**
  (`tableBody` stops at section banners like "Contact | Information"). They leave the "#" column alone, and outside tables rows can only be
  cleared. The owner's tabs have merged banners but no formulas, and a whole-sheet value shift would break the merges. Moved contacts are
  renumbered (`s:<tab>:<row>` ids) so a re-import after saving matches. A deleted row's contact is dropped, or kept as `source: "manual"` if it
  has dashboard work. Cells a moved contact writes itself are removed from the shifted manual patches so derived values win.
- **Status mapping** (`statusFromSheet` / `STATUS_TO_SHEET`): "Sent" → `sent`. **"Pending" means queued, not sent yet** → `new`
  (confirmed by the owner). A dashboard status is written to the sheet only when it differs from what the sheet already implies. A bare **"Scheduled" = an email queued with Gmail's Schedule send** → `drafted` (checked against the owner's Gmail;
  "Call scheduled"/coffee/meeting → `call_scheduled`). "Removed"/"Bounced" → `ignored`. `followUpsFromSheet` reads "(2x)".
  On re-import (`store#importWorkbook`) a Status cell that changed since the last import (Excel edit, or a Gmail backfill) wins
  over the dashboard's status; `saveWorkbook` re-baselines `sheetStatus` so the dashboard's own writes don't count as edits.
- Re-import: an email that came from the sheet follows the sheet (clearing a wrong address in Excel clears it in the
  dashboard); emails the dashboard found (Apollo/Hunter/Gmail) are kept until saved.
- **Contacted column** (`src/lib/contacted.ts`): send dates live in the workbook. Contacted = the FIRST email only ("9/17/2026",
  "Scheduled 10/6/2026 9:00 AM"); the latest email or call goes to its own **"Last emailed/contacted"** column (owner, 2026-10-19;
  `LAST_CONTACTED_HEADERS`, added after the table, K on the owner's tabs). Legacy combined cells ("9/17/2026 · last 9/25/2026") are
  still read and get split on the next save. Read into `sentAt` / `lastTouchAt` (before a reply) or `lastEmailedAt` (after) / `scheduledAt`. `contactPatches` writes them, adding
  the header in the empty column left of Status (H on the owner's tabs; GS already had "Contacted") when missing, and
  compares by meaning so the owner's own formats aren't rewritten. Before this the sheet had no dates at all, so every
  "Sent" person showed as due ("sent date unknown").
- **Referral? column** (owner, 2026-10-20; `lib/checkboxes.ts`): every contact table gets a "Referral?" header after
  "Last emailed/contacted" (L on the owner's tabs; that header is added first so the order is the same everywhere), styled like
  the nearest real header. Saved as **native Excel cell checkboxes**: `buildWorkbook(…, checkboxes = referralColumns(tables))`
  turns yes/no/blank cells into booleans and `writeCheckboxes` re-adds the checkbox cell format + `featurePropertyBag.xml`
  (ExcelJS drops both on every save; XML copied from what Excel 365 writes, verified via COM `CellControl.Type = 2`). Free text
  in the column is left alone. Ticked = `contact.referral` (the same flag as /prep's "They referred me"); `sheetReferral` is the
  baseline, so a box ticked/unticked in Excel or the grid wins on re-import (`mergeReferral`; a brand-new column only adds).
  The grid shows the cells as clickable checkboxes. Older Excel shows TRUE/FALSE. A sheet tick is dated `referralDate` (the
  latest chat / call / reply / email, else now). Stats (home Referrals tile + funnel, Firms count + score) read `contact.referral`.
- **Excel edits are picked up live** (`actions.ts#pickUpExcelEdits`, `Shell#useExcelEdits`: on load, tab focus, every 60 s while
  visible): file on disk newer than `workbook.lastModified` → re-imported like a save's rebase (unsaved edits kept), toast
  "Picked up your edits from Excel". Only when read permission is already granted (`files.ts#canReadSilently`); after a
  browser restart that takes one Save click. `fileBusy` keeps it and `saveWorkbook` from running at the same time.
- Contact ids for sheet rows are `s:<sheet>:<row>`, stable across re-imports. `importWorkbook` merges by id (and by ref for people added
  from the dashboard that were already saved into the file) so workflow state (status, dates, drafts) survives a re-import.

## Server storage: Redis → Postgres (owner, 2026-11-02)

- **Why:** Upstash bills per command and the free plan ran out once; Neon Postgres bills compute time + storage. Neon
  `coverage-db` (Vercel Marketplace, us-east-1, free plan) is connected to every environment (`DATABASE_URL`; one
  database shared by production / preview / development, as Redis was). Locally: `vercel env pull .env.neon --environment development`.
- `accounts.ts#db()` returns `lib/server/store.ts#Store`: **`DATA_STORE=postgres` → `PgStore`**, else Upstash. PgStore keeps the
  same keys in `kv` / `kv_hash` / `kv_set` / `kv_list` / `kv_zset` (+ `kv_ttl` for collection expiry), jsonb values, and reads strings
  back through JSON.parse like Upstash does (routes rely on it). Expired rows read as missing; the hourly tick runs
  `sweepExpired`. multi/pipeline run in order, not atomically. hscan / scan return everything in one page. `npm run check:store`
  runs the same steps on both backends (23 checks); new Redis calls in server code must be added to the interface and the check.
- **Stays on Upstash:** the per-IP rate limiter (`proxy.ts`, rl:* keys) and QStash.
- **Cutover:** deploy (inert) → close every Coverage tab, not at :00 → `npm run db:migrate` (copies + compares; refuses
  when Postgres has data unless `--force`) → `DATA_STORE=postgres` in Vercel (production) → redeploy. Rollback = remove the
  env var + redeploy (Redis still has the pre-cutover data; writes made on Postgres meanwhile would not be in it).

## Accounts + login (owner, 2026-10-25; spec `docs/superpowers/specs/2026-10-25-accounts-login-design.md`)

- **Why:** the owner moved Edge → Chrome and couldn't bring their data (browser-only IndexedDB; the old Backup export missed most of
  it). Roadmap after this (owner): LinkedIn AI job review → mobile app design → App Store / Google Play → orchestrator.
- **Sign in with Google** (`openid email profile` only; no warning screen): `api/auth/google/start` (GET, state in Redis + a
  `coverage_signin` cookie on /api/auth) → `api/auth/google/callback` (code → ID token claims checked: iss, aud, exp, email_verified)
  → user `user:g:<sub>` (`lib/server/users.ts`) + session cookie `coverage_session` (HttpOnly, SameSite=Lax, 30 days sliding; Redis keeps
  sha256 only, `sess:<hash>`, `usersess:<uid>`). `currentUser` also rejects a non-GET whose Origin host isn't this host (compares the
  Host / x-forwarded-host header; `req.url` named another host under `next start`). `api/auth/me`, `signout`, `delete` (everything:
  data, blobs, linked server account with Google revoked, sessions), `link`. **Dev login** `api/auth/dev` answers only with
  `COVERAGE_DEV_LOGIN=1` on 127.0.0.1/localhost and never on Vercel (e2e). Google Cloud needs the redirect URI
  `<site>/api/auth/google/callback` (+ `http://127.0.0.1:<port>/…` for local tests).
- **Usage budget (owner, 2026-10-26: the free Upstash plan's 500K commands/month ran out → sign-in failed; Vercel Blob
  + Fast Origin Transfer over the Hobby limits):** background pulls every 2 min while visible, 10 min after 5 quiet
  pulls (was 30 s); `/api/sync/*` + `/api/auth/me` skip the per-IP rate limiter (session-checked anyway); the session
  check doesn't read the TTL (slides once a day from `at`); files re-upload only when their SHA-256 changed, the
  workbook (2.2 MB on the owner's file) + parsed sheets (0.9 MB) at most every 15 min (flushed on leave / sign-out /
  Download, re-checked by hash on start, no leave prompt): Excel autosave pickups re-uploaded ~3 MB each and every
  other signed-in browser downloaded it. **Files go up gzipped** when that saves ≥10% (`sync.ts`, `BlobMeta.gz`, 2026-11-21;
  owner's file: parsed sheets 545 → 48 KB, .xlsx 1,487 → 370 KB); `api/sync/blob` GET answers 409 "reload this tab"
  for a gzipped part without `x-sync-gz`, so a tab on older code can't loop on it. Failed syncs retry 15 s doubling to
  15 min (was a fixed 15 s, which re-downloaded a failing file 4×/min). The automatic-sending sync at most every 2 min unless the
  send queue changed, the 10-min one only while visible. Keep new polling / per-request Redis calls rare.
- **Sync** (`lib/syncDocs.ts` pure + `check:sync`; `lib/sync.ts` browser; `lib/server/userData.ts`): the persisted state is cut into docs
  (`c:` per contact, `aj:` job, `af:` found job, `is:` info session, `b:` bank, `p:<tab>\0<cell>` per manual cell edit, `cm:<field>\0<key>`
  per coverage-map key, `o:<list>` list orders, `s:<field>` the rest, `apply`, `cov`, `bm:<file>` file metas). Each is sealed with
  `SERVER_ENC_KEY` in hash `ud:<uid>`; `udrev:<uid>` counts pushes and `udlog:<uid>` (zset) holds each doc's last revision, so
  `api/sync/pull?since=N` returns changed docs + removed keys (≤3 MB per answer, `more`). Push = diff against what the server last had
  (`meta.synced` in IDB `sync:<uid>`), ≤500 KB per request, 3 s after a change. Pull on start / focus / every 30 s visible / BroadcastChannel
  from another tab. Last write wins per doc; a doc dirty here wins until pushed. **A browser opening an account for the first time pulls
  with the server winning** (its empty defaults must never be pushed over the account). Files: `api/sync/blob` in 3 MB parts → Vercel Blob
  private (`BLOB_READ_WRITE_TOKEN`) or Redis (`ublob:*`) without it.
- **Boot** (`components/useBoot.ts`, used by Shell): signed in → that user's namespace + `startSync`; signed in with pre-account data not
  yet moved (`localStorage coverage:moved`) → `components/Account.tsx#MoveData` (full backup download required before "Move it in" /
  "Use this browser's data" = `startSync({localWins})`, which also removes docs only the account had; "Use my account's data" keeps the
  old copy and adopts its automatic-sending account if the account has none); signed out with unmoved old data → legacy mode + bar
  (`NEXT_PUBLIC_SIGNIN_REQUIRED=1` = a sign-in screen instead: stage 3 of the rollout); otherwise the **demo** (`lib/demo.ts`, made-up
  names, memory only). `requireAccount` (throws) in `callApi`, `serverSync.call`, import/save, Google connects; `askSignIn` (returns) on
  key-gated buttons → "Sign in to …" modal. The extension bridge is off in the demo.
- **One server account per user:** `settings.server` ({id, token}) syncs like any setting, so every browser shares the Bearer
  credentials and all existing server routes are unchanged. `api/auth/link` ties it to `user.accountId`; another account (the moved
  browser's, or the user's previous one) is merged by `accounts.ts#mergeAccounts` (Google / WhatsApp / capture / Twilio / sends / inbox /
  track move over; its connector tokens are revoked) and deleted.
- **Connect Google** (Settings → Account card, or Follow-ups): same flow as automatic sending, plus `calendar.events` +
  `calendar.freebusy`, `login_hint` = the signed-in email, a different Google account than the signed-in one is refused, granted scopes
  stored. `api/server/google/token` hands the dashboard short-lived access tokens (cached sealed `gtok:<id>`); `lib/googleToken.ts` makes
  gmail.ts / gcal.ts / gdocs.ts use them before their GIS popups.
- **Backups:** `lib/backup.ts` = every saved field + every file as one JSON (Settings → Account → Download everything, the move screen);
  Settings → Backup → Import reads it (in an account it replaces the account on the next start: `coverage:replace-account`).
- **Extension 1.3.1:** saved logins sync — the worker (`background.js#syncVault`) and the dashboard (`applyBridge.ts#vault`, kept in
  `apply.vault`) exchange only the PIN-encrypted vault, newest `vaultAt` wins, an adopted copy is locked until the PIN is entered.
- **Tested 2026-10-25** on 127.0.0.1 (`next start`, dev login, real Upstash, Redis blob fallback; scratch harnesses, throwaway accounts
  deleted): API smoke (sessions, push/pull/tombstones, 5 MB file in 2 parts byte-identical, bad keys / names, cross-site refused,
  delete); headless Edge 23 + 9 checks: demo + nothing written, demo guard, old data bar, move screen + full backup + move (contacts,
  resume file, server account linked), second browser gets data + file + settings, UI edit pushed and picked up elsewhere, delete
  reaches other browsers, sign-out → demo with the cache removed, "use my account's data" leaves the old copy, "use this browser's"
  disabled before the backup and then replaces the account exactly. **Not run:** real Google sign-in (needs the redirect URI),
  Connect Google's new scopes, Vercel Blob itself, the extension's vault sync (not exercised headless), Chrome on a phone.
- Not done yet: the Settings "own Google Client ID" option is still there (fallback for the GIS popups); the guided demo tutorial
  belongs to the mobile design step.

## Automatic sending (server; `app/api/server/*`, `lib/server/{accounts,google,jobs}.ts`, `lib/serverSync.ts`)

- Provisioned on Vercel (team claude-hackathon, project banker-dashboard): **Upstash Redis** (`KV_REST_API_URL/TOKEN`) and
  **Upstash QStash** (`QSTASH_*`), both free plan, Redis auto-upgrade off. Env also has `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `SERVER_ENC_KEY` (32-byte base64, AES-256-GCM for the refresh token and CallMeBot key). QStash, not Vercel Cron: Hobby cron is daily only.
- **Accounts:** the browser makes `settings.server = {id, token}` (random) and calls with `Authorization: Bearer id.token`; the server keeps
  only sha256(token) (`authAccount`, created on first call). Redis: `acct:<id>` (tz, sealed Google refresh token + email, sealed WhatsApp,
  14-day digest plan), `sends:<id>` hash (one field per Gmail draft, so sync and jobs don't clobber each other), `digestday:<id>`, `accts` set.
- **Gmail:** "Turn on automatic sending" (/followups → Reminders) → `google/start` (state in Redis, 10 min) → Google consent (scope
  `gmail.compose` only, offline, prompt=consent) → `google/callback` stores the sealed refresh token → back to `/followups?tab=reminders&server=connected`.
  The Google client needs redirect URI `https://banker-dashboard-three.vercel.app/api/server/google/callback` (added 2026-10-06) and the
  consent screen **In production** (Testing = refresh tokens die after 7 days). Users never touch Google Cloud: they all use this client.
  Unverified app with a restricted Gmail scope: users click through Google's warning, and Google caps it at 100 users until verified.
- **Queue:** `contact.serverSend {draftId, step, sendAt}` (0 = first email, n = follow-up #n), set by "Draft & schedule all" / "Schedule N"
  (`queueSends`, slot = `followups.ts#nextSendSlot().at`). `syncServer` (Shell `useServerSync`: 4 s after changes + every 10 min) pushes the
  queue + `reminders.ts#digestPlan`; `sync` publishes one QStash job per send (`notBefore`, dedup id) and drops cancelled ones. `run-send`
  (signature-verified) sends the draft via `drafts.send` unless it was cancelled/rescheduled (sendAt mismatch); 404 = "missing". Results go back
  in the sync response, `applyFinished` moves the contact on (sent / followed_up, dates, threadId) and acks them. `nextAction` treats a
  future `serverSend.sendAt` like Gmail Schedule send (`queuedAt`).
- **Send mode** (`settings.sendMode`, switch above "Follow-ups due"): "Coverage sends them" (server queue) or "Gmail Schedule
  send (I click)" (drafts only; the user schedules each in Gmail, since the Gmail API has no Schedule send). **Undefined =
  Gmail since 2026-11-29** (owner: "native in Gmail"; `outreachRun.ts#sendModeOf`, every `sendMode === "coverage"` check);
  the extension's Gmail scheduling does the clicking. `/outgoing` (drafts → scheduled → sent 14 days) has "Move N to Gmail's
  Schedule send" (`moveCoverageSendsToGmail`, keeps future times). Person page = `components/PersonEmail.tsx` (edit
  subject / body, Put in Gmail, Schedule in Gmail, Discard; a Gmail-scheduled email is read-only: edit in Gmail).
  Switching modes doesn't cancel sends already queued (they keep their Cancel button under Scheduled).
- **Headers = one row (owner, 2026-11-29: "remove the eyebrow text below sections, simplify"; HubSpot-style):**
  `ObjectHeader` / `PageHeader` / `RecordHeader` show icon (soft tile) + title + actions only; `eyebrow`, `meta`, `sub`
  are accepted but not shown (`sub` = the title's tooltip, `eyebrow` = the record icon's label). Put real controls in
  `actions` / `controls`, never a sentence. Find people = setup steps (Companies → Who qualifies → Search hooks →
  Checks with the LinkedIn warning → Review; `settings.findPeople` saved on Run) → "Use your last settings?" next time
  → Running (progress bar: searches 80% / profile checks 20%, live feed of the last 12 results). No extension →
  "Search Google instead" = `/find?classic=1&banks=…` (FindSwitch reads the query). Outgoing: Cancel per row
  (Coverage → `cancelSend`, waiting → `removeFromHandoff`, Gmail-scheduled → Gmail's Scheduled folder: the API can't
  cancel those), `SendModeSwitch compact` in the header. `draftAndSchedule` names who it can't schedule and why
  (`whyNotSchedulable`).
- **Action labels + checklists + Gmail scheduling read (owner, 2026-11-30; `check:accuracy`):** /labels "What to do
  with each draft" (`settings.labels.action`, undefined = on): `gmailLabels.ts#draftActions` gives each unsent Gmail
  draft Outreach/SEND NOW, HOLD - desk full (desk's emailed-and-waiting + earlier drafts ≥ `livePerBank`, oldest draft
  first) or CHECK - email or role (`gmailLabelsRun.ts#checkWhy`: unverified, someone else's address, left, VP+ no
  tie); labels go on the draft's current message (`/drafts/<id>` → message id, re-resolved on apply / undo). Only
  labels Coverage put on (`labels.applied`, contact → label, `nextApplied`) are ever removed: the owner has their own
  "Outreach/HOLD - desk full". Recent changes expand per email with Undo each (`undoLabels(at, index)`, `undone`).
  `applyGmailScheduled({interactive})` falls back to this tab's Gmail access when the server can't read (waiting
  hand-offs never confirmed without it); waiting rows without the extension link to the draft in Gmail with the time.
  **Checklists** (`components/Checklists.tsx`, `settings.checklists`): Reminders, first visit seeds "Firm
  applications" (tracked banks); "Remind me on To-do" → `ChecklistTodo` on /todo.
- **Guided setup + tour + cycles (owner, 2026-11-30: a friend needs onboarding; `check:onboarding`):** a new, empty
  signed-in account goes to `/start` (Shell `useFirstRunSetup`; `settings.onboarding` stamps done / skipped / tour;
  profile menu → Recruiting setup, Take the tour). Steps: you (year in school → `gradYearFor`), work authorization
  (citizen / needs sponsorship / unsure + home country + markets), cycles (`lib/onboarding.ts#cyclesFor`: a sophomore
  = Summer G-2 sophomore internship + Summer G-1 junior SA, each with roles, focus), firms per cycle (`firmGroups`:
  market firms first, e.g. Canada's big six + PE / pensions; `NO_SPONSOR_REPORTED` = "reported", your
  `recruiting.sponsorship` wins; non-sponsors unpicked when you need sponsorship), offices / groups / timeline
  (`defaultTimeline`, typical dates), your story (pitch; never invented), tools (extension first). `applySetup`:
  profile, `settings.recruiting`, new accounts only get `rulesFrom` / `hooksFrom` (never the owner's UCLA / Seattle /
  tech-deal hook), `coverage.added` (`firmsToAdd`), `processCycle` (`boardsFrom`: one cycle = that board, several =
  "both"), plan desks (`desksFrom`), My info's work authorization. Process boards = the cycles (focus first,
  `?cycle=`), cards say "may not sponsor". Home: `RecruitingHome.tsx` (cycles with phase / next date, Get set up
  checklist). **Round 2 (same day):** setup is required for a new empty account (`useFirstRunSetup` until
  `onboarding.doneAt`; only /start, /settings, /extension reachable), 8 steps (`SETUP_STEPS`: + Resume & LinkedIn,
  both required; Connect = Google required to finish), autosaved as `onboarding.draft` (resumes on its step,
  `?step=N`). Tours (`Tour.tsx#TOURS`): `basics` (header) + section tours email / texts / find / banks / followups /
  prep that navigate page to page, point at `data-tour` anchors (outreach-steps, outreach-board, outgoing-mode,
  text-builder, process-cycles, learn…) and run hands-on tasks (`TourTasks.tsx`: google, emailLook, testDraft, ai,
  extension, finder, whatsapp); a `required` task blocks Next (never in the demo). Real tests in
  `lib/tourTests.ts`: `sendTestDraft` (your first-email template for a sample banker, to yourself, resume attached,
  `onboarding.tests.draft`), `sendTestText` (CallMeBot via api/notify; keys saved only after it goes through).
  `?tour=<id>&tstep=<n>` resumes a tour (Google's return, a reload); `onboarding.tours` / `tourStep` = done / where
  you left off. Home's "Learn each section" (`GetStarted`) lists the tours and their tests; ? button
  (`HelpMenu.tsx`) lists every tour. Landing: `ProductTour.tsx` + `?demo=1` (demo even when signed in, `useBoot`). **Extension version bar** (`ExtensionUpdateBar.tsx`):
  any page warns when the extension is older than `SITE.extension.version` (the owner's Coverage tab ran 1.20.0
  from an unpacked folder holding 1.22.0, so Gmail scheduling read as off). Extension 1.22.1: Gmail scheduling and
  open tracking share mail.google.com access (`options.js#SHARED`; turning one off no longer revokes the other).
- **Corrections part 2 (owner, 2026-11-29):** tabs Email addresses (`components/CorrectionsLinks.tsx#AddressesTab`:
  main + aliases with sources, Make main, Not theirs → `contact.notAliases`, which `referrals.ts#applyTracking` and
  `ledgerSync` never re-learn) and Referrals (`ReferralsTab`: who referred you with `referral.source`, Not a referral,
  add one by hand, change `referredBy`). **Bank tabs only for known banks:** `actions.ts#listedBanks` marks a firm
  `unknown` unless `isBankFirm` (tier / known / added / marked a bank) or it has applications; `planBankTabs` skips it
  ("not a known bank"). A test contact's made-up firm "Sharma" (an off-sheet address's domain word) had got a tab.
- **Analytics + AI usage (owner, 2026-11-29):** `/analytics` (Home): Outreach (`lib/analytics.ts`: `funnel`,
  `weekly`, `rateBy` over `segments.ts#dimensionOf` / `segmentOf`, engaged vs quiet, open rate from
  `firstEmailOpens`), Email opens (`trackingKpis`), AI usage. Usage: `server/ai.ts#counting` wraps every model in
  `withAi` (wrapGenerate → tokens; V3 usage is `{ total, cacheRead }`), `x-ai-usage` header → `api.ts` →
  `store.noteAiUsage` → `state.aiUsage` (`lib/aiUsage.ts`: day|route|provider/model cells, 120 days, synced as
  `s:aiUsage`; `PRICES` = approximate list prices, labelled estimates). Calls not through `withAi` (Jev) aren't counted.
- **9am text:** QStash hourly schedule → `tick`: accounts at local 9:00–20:59 without today's text get `digestMessages` (shared
  `lib/digestFormat.ts`) of the synced plan minus people the server followed up since, via CallMeBot. `getset` on `digestday` prevents doubles;
  failures roll back and show on the card. With the server on, the browser's own 9am send (`useDailyWhatsApp`) stands down.
- Tested 2026-10-06 against the real Redis with a local `next start` (create/auth/401/cancel/unsigned-job/disconnect) and Google's auth
  endpoint (prod redirect accepted, unregistered → redirect_uri_mismatch). The full send path needs the deployment.

## 9 PM text v2: every night, three messages (owner, 2026-11-21; `check:night`)

- **Why:** no texts Thu 11/19–Sat 11/21 (Vercel paused the Hobby project: no requests at all 11/19 22:00Z → 11/21
  23:00Z, back on the Pro upgrade), Mon–Thu only by design, 80–84 items per night in one list, calendar read for today only.
- `TEXT_DAYS` = every day. `digestFormat.ts#nightMessages` → ≤3 messages: 📊 Big banks (`account.progress`, built in the
  browser by `lib/nightProgress.ts`: starred banks on the Process tracker, else bulge bracket + elite boutique; health
  emoji, column, chats / emailed, application state, next step, week counts, ≤3 "do better" tips), ✅ To-do
  (`isTodoLabel`: thank-yous, info sessions, replies, referrals, check-ins, tomorrow's calls), 📬 Outreach (follow-ups,
  move on, offices to fill). ≤8 names per section then "+N more: <link>"; split at 1,400 chars (CallMeBot cuts at 1,500).
- Server (`tick#calendarItems`): `listEvents` for the last 7 days + the next 40 h → thank-yous for any matched call
  with no email since (today = "call today", earlier = "still owed"), unmatched chat-like events today, "Calls
  tomorrow: prep". `account.people` = everyone emailed or engaged (≤600, `engaged` flag gates first-name matches; it
  was 30 people). `account.planAt` = last plan push: older than 3 days or no plan → a "Coverage last synced …" line;
  progress older than 36 h → "(as of …)".
- **Bank health** (`lib/bankHealth.ts`): null = nobody emailed (white), 30 = emailed no chat, +4/reply, +14/chat (≤3),
  ±8 by chat rating, referral ≥88 (VP+ referrer = 100), red penalties (all moved on −15, declined −10, bad chat −8).
  `healthColor` / `healthEmoji` (in digestFormat so the server can use it).

## Process tracker, Bank coverage tabs, duplicates (owner, 2026-11-21)

- **/process** (`app/process/page.tsx`, nav Overview): every non-hidden bank (unscoped by desks, so a bank never vanishes
  behind a filter: Centerview's SF office is Generalist, so any "SF Tech" view dropped it) as a card in left-to-right
  steps (`lib/processTracker.ts#PROCESS_COLUMNS`: Watching → Networking → Applied / HireVue → First round → Superday →
  Offer, Closed; editable, `coverage.processColumns`). Drag = `coverage.processAt[key]`, else `guessColumn` (offer /
  interview / applied from Applications + the applications tab, emailed → Networking). Stars `coverage.processStars`
  (first in each step; the 9 PM Big banks list). Card color = `bankHealth`; foot = chats · emailed / target
  (`coverage.processTargets`, default cap × offices) · application; open = Relationship + Urgency rings (urgency's
  timeline = earliest open job deadline at that firm). "Active" view hides untouched non-top-tier banks; search finds
  any bank and offers "show it again" (hidden) or "Add". Those three maps are `cm:` sync docs.
- **/coverage** = three tabs (`?tab=`): Offices to fill (open offices as nodes per bank → `OfficePanel`: office facts
  from `officeInfo`, why it's open, who to email next, Draft / Find emails / Find people), Analytics (KPIs, steps bar,
  insights, `components/FirmsRanking.tsx` = the old /firms), Settings (recruiting plan, bank list, hidden, specialists).
  `/firms` → 307 to Analytics (`next.config.ts#redirects`). Shared: `components/useBankViews.ts`, `components/BankDetail.tsx`.
- **Duplicates** (`lib/duplicates.ts`, `check:offsheet`): `findDuplicates` (same email = certain; same firm + `looseSameName`
  with one side missing an email = likely), `mergedPatch`; `components/TrackerHygiene.tsx` notices on Follow-ups + Offices
  to fill (Merge / Merge all; a duplicate sheet row is deleted). `inTracker` / `trackerHits` use `looseSameName` so the
  sent-mail scan stops re-adding people. `OffSheetNotice` = "Add all N to tracker".
- Click-tested 2026-11-21 in headless Edge (CDP scratch driver, demo data on 127.0.0.1): board, drag to Superday, star,
  search, card rings, coverage tabs, office panel, /firms redirect, 390 px no horizontal scroll, console clean.

## Accuracy pass + Corrections (owner, 2026-11-21; `check:night` covers it)

- **Chats counted from evidence** (`lib/chatEvidence.ts`): logged chats, a past `call`, `contact.chatEvidence` =
  past calendar events with them as a guest (`calendarDay.ts#chatsIn` now gives EVERY tracked guest via
  `contactIds`; Eli Sanchez + Charles Kirby at BofA were one chat) and thank-you emails (`api/server/sent` with
  `kind: "thanks"` = `THANKS_QUERY` chat wording; only to someone who had replied or met you first). One chat per
  day; a thank-you ≤3 days after a chat is that chat. Shell `useSentScan` runs `gmailSync.ts#scanThankYous` (≤ 3 h)
  and `CalendarActions.ts#backfillCalendarChats` (120 days, ≤ 6 h). `bankHealth` / `talkedTo` / `liveKind` read it.
- **Programs** (`lib/programs.ts`): `programKind` (Summer Analyst / insight / other; the TITLE decides, your
  `job.program` wins), `summerOf`, `targetSummer([gradDate, settings.profile.year])` (class of 2029 → 2028).
  `appState` / `guessColumn` count only this cycle's SA (JPM's insight program showed "Applied").
- **Process tracker:** Summer <target> board + Summer <target-1> board (`placeKey` = "<summer>|<key>" for the
  other board's drags), `isBankFirm` (tier / known bank / `coverage.firmKind`) hides non-banks (RCLCO) behind
  "Other firms", your color per bank (`coverage.processColor`, a health score).
- **/corrections** (Overview nav): Firms (add / remove your firms, tier `coverage.tierOf`, bank or not, specialty,
  hidden), Programs & applications (tracked jobs: type, summer, status, add an insight program, remove; the
  sheet's applications tab listed read-only), Offices (hires / teams per office, `coverage.officeFacts`, set into
  `offices.ts#setOfficeOverrides` by a store subscription; beats the COVERAGE tab and the built-in lists). All
  these maps are `cm:` sync docs.
- Scripts that write files: never put `\b` in a Python non-raw string (it became a backspace byte; it also broke
  `InfoSessionActions.tsx`'s IB check before). The click-test driver runs Edge InPrivate with sync off: a fresh
  headless profile otherwise signs into the Windows account and syncs the owner's extensions.

## Things to think about (owner, 2026-11-22; `/think`, `lib/thinkAbout.ts`, `check:night` covers it)

- **Replies to answer:** `unansweredReplies` = they wrote after your last email / "done by hand" (`lastFromYou`),
  tabs Last day (< 2 days) / This week / Longer. Expanded = their message: `contact.lastReply` (kept by
  `referrals.ts#readReplies` from the server's Gmail tracking texts before they're acked, ≤1,500 chars; the AI's
  read adds `kind` / `needsReply` / `summary` / `later`), else "Load it from Gmail" (`gmail.ts#latestFrom`). A stored
  text older than `lastHeardAt` isn't shown as this email. "Answered / no reply needed" = `handledAt`.
- **Went quiet:** `wentQuiet` = replied, you answered, no call ahead, no referral. Nudge 4 days after your email
  before any chat (`QUIET_DAYS`; Colin Bryant at DB), 7 after one (`CHECK_IN_DAYS`). The 9 PM text's
  `relationshipItem` uses the same split: `LABELS.quiet` vs `LABELS.checkIn`. The server drops either when they've
  written back since the plan (`tonight.ts#heardSince`).
- **Reminders:** `reminderRows` = yours (`coverage.reminders`, a `cm:` sync doc each, `source: "manual"`) + found ones
  (`laterMentions`: a sentence with reach-out wording AND a time: months, "after the new year", "after
  Thanksgiving", "next spring", "in a few weeks"; the time AFTER the reach-out words wins, so "busy through
  December, so reach out in January" = Jan 5) from their last reply, the AI's `reachOutLater`, signals, chat notes /
  grades and the Comment column. Your done / new date on a found one is stored under its `auto:` id. Due by the next
  text night → `LABELS.reminder` in the 9 PM text (`nightPlan(…, reminders)`, item ids `rem:<id>`).
- Shell scripts: the Bash tool turned `\\b` in a heredoc into a backspace byte again; write regex code with the
  Edit/Write tools, or replace bytes with PowerShell `[char]8`. The click-test driver needs an absolute profile path
  (a relative `--user-data-dir` made Edge exit at once).
## Accuracy pass 2: one conversation per person, Resolve, noise filter (owner, 2026-11-22; `check:night`)

- **The conversation is the source of truth** (`lib/mailLedger.ts`, `api/server/conversation`, `lib/ledgerSync.ts`):
  every thread to / from their addresses in the last year (newest 20), both directions, kept as `contact.mail`
  (≤12 messages: date, in/out, subject, snippet; full text of the newest each way). `lastExchange` = who wrote last:
  their side from the ledger (drops calendar responses "Accepted: …" and group / list emails not to you), your side
  from anything (ledger, sheet dates, done by hand). Fixes: a thank-you sent as a NEW email didn't count (Ryan
  Kowlowski, Joe Romagnoli); Colin Bryant's reply + your nudge were missing. Read on Things open (due ones), "Check
  Gmail", per row "refresh", and hourly in Shell `useSentScan` (≤30; engaged 6 h, others 2 days, sooner when tracking
  saw something new). Candidates: engaged, or emailed ≤60 days (moved-on people too). `ledgerPatch` fills missing
  dates forward-only, revives a moved-on person who replied.
- **Names:** `lib/nameMatch.ts#addressIsPerson` (both names must agree; nicknames; initial+last only when nothing
  says otherwise). `gmail.ts#addressMatches` and `replyTracking.ts#looksLikeThem` use it ("Jess Zhang" took
  jacob.zhang@evercore.com; any shared word used to learn an alias). `ledgerSync#cleanAliases` drops learned aliases
  with their last name that fail it. `mail.otherPerson` = Gmail shows someone else's name on the address on file →
  off the lists + a "looks like someone else's" card with "Remove the address".
- **One list, page = text:** `thinkAbout.ts#todoFor(c, now, isReferrer)` → thank (call ≤14 days, no email since) /
  reply (they wrote last; a real email date, not the Replied status) / quiet (4 days, no chat) / check_in (7 days)
  or null. `reminders.ts#relationshipItem` maps it to the 9 PM labels and drops hidden rows. The server's own "they
  wrote back" (`tonight.ts`) only adds an email newer than `knownLast`, which now includes done by hand, Resolve
  and a reply filtered as noise (`referrals.ts#trackList` / `mutedReply`): Alex Cheung was in the text, not the page.
- **Resolve** (`contact.resolved {at, note}`, chips "Already thanked"…): off both until they write after `at`.
  Replaces "I nudged them". Resolved list with Undo.
- **Noise filter** (`withHidden`): rules first (they referred you → `referral_done`, Lev Afonine; an email that is
  ONLY filler, every piece "thanks / good luck / a name" → `acknowledgement_only`, `isAckOnly`), then the AI
  (`api/think/triage`, `lib/triageRun.ts`: last 6 emails + facts + your resolves / keeps as examples; verdict per item
  `key` = kind + message id, so it's asked once per new email). Hidden only for `HIDEABLE` reasons at ≥ 0.8. Never
  hidden: thank-yous, a "?" in their reply, times / availability / resume / referral words (`SIGNAL`), AI `asks`,
  or "Keep it on my list" (`triage.kept`). Hidden rows sit under "Filtered out as noise" with the reason.
- **Bash tool gotcha:** `\\n` / `\\b` inside heredocs and `node -e` / `sed` arrive unescaped (real newline / backspace
  byte). Write code with the Edit / Write tools; check `grep -c $'\x08'`. Files here are CRLF: `indexOf("}\n")`
  string surgery misses.
## CRM redesign, phase 1 + Bank coverage grid (owner, 2026-11-22; docs/DESIGN.md, `check:grid`)

- **docs/DESIGN.md** (loaded above) = the design rules with ids (V-, C-, T-, S-, L-, B-, D-…), built from Salesforce's
  real Cosmos tokens (`@salesforce-ux/design-tokens` 4.1.0), SLDS page-header / data-table / path blueprints and
  HubSpot's record layout. Owner's brief: CRM style like Salesforce / HubSpot, less text and no 4-tile row + toggle
  bar at the top of pages, no pills everywhere. Migration plan in its §11 (tokens → primitives → shell → pages).
- **Phase 1 done:** theme `crm` is the default (`:root`): Cosmos neutrals (#f3f3f3 / #fff, ink #181818 / #2e2e2e /
  #5c5c5c, lines #e5e5e5 / #c9c9c9), Cosmos status colors, white sidebar, logo navy header, green accent; each theme
  sets `--app-font` (crm = system-ui, others keep Lexend). Old themes stay in Settings → Appearance.
- **Primitives** `components/crm.tsx`: `ObjectHeader` (L-1: icon tile, eyebrow, view name, actions, meta line,
  controls), `ViewSwitcher` (L-4), `IconToggleGroup` (Display as), `NeutralButton`, `MenuRow`.
- **/coverage** = `components/CoverageGrid.tsx` (+ `lib/coverageGrid.ts`): bank × office grid (`gridCell`: level
  nobody → found → emailed → talked → referral, team = what the people there are on else the desk, `teamConfirmed`
  false = only guessed → amber "Tech?"; "—" = office doesn't hire; "·" = not one of your offices). Saved views
  (`coverage.views`, `cm:` sync docs; offices, started-only, include PE, pin; last used in localStorage
  `coverage:lastView`), Edit view panel, Display as grid / list (the old offices-to-fill list). Clicking a bank opens
  A's row: why ranked (urgency parts), next steps, people with team + source (`teamSourceLabel`) and Confirm /
  Change (writes the Team cell, `teamSource: "manual"`). Analytics and the plan moved to the header's ⋯ menu.
## CRM shell + record pages; chats reconciled (owner, 2026-11-22; docs/DESIGN.md §11 status, `check:night`)

- **Shell (G-1/G-2):** Shell.tsx = navy 48 px header (logo, `GlobalSearch`, Gmail sync, keys, sync badge, settings,
  account) + `AppNav.tsx#AppNavBar` (white tab bar: Home, Things to think about, Follow-ups, Bank coverage, Process,
  Outreach ▾, Prep ▾, Applications, More ▾; badges per page) + `MobileMenu` under 768 px. The sidebar / group switcher
  are gone; Privacy / Terms sit in a footer. Sticky things below the header use `top-14 md:top-[92px]`.
- **Primitives restyled in place** (`ui.tsx`), so every page moved at once: 4 px buttons / inputs, 8 px cards, PageHeader
  = one white header bar, Segmented = underline tabs, `Kpi` = a pair inside `.kpi-strip` (globals.css; one highlights
  bar). New in `crm.tsx`: `RecordHeader`, `Path`, `Tabs`, `RelatedCard`, `Timeline`, `QueueGroup`. Body text 13 px.
- **Record pages:** `/person?id=<contact id>` (About · Activity timeline from `contact.mail` / dates · Chats with
  sources and yes / no · History · bank colleagues · referrals) and `/bank?key=<canonBank>` (highlights, Process steps
  as a clickable Path → `moveToColumn`, `BankDetail`, chats per person). Names link there from search, Bank coverage,
  People (ContactsTable), Things to think about.
- **Chats (owner: "UBS with Joe Romagnoli is only 1 — idk how you found 3"; "make sure [calendar and email]
  reconcile — if they don't and you're uncertain, escalate"):** `chatEvidence.ts#chatRecords` groups evidence per
  meeting (anchors ≤2 days apart = one; a sheet row / thank-you joins the meeting ≤7 days before it) and states:
  confirmed (logged / you said yes / calendar + thank-you or sheet agree), likely (calendar ≤3 days, thank-you not yet;
  counted), check (one source only: NOT counted, listed on /think → "Chats to confirm", the bank page and the 9 PM text
  `LABELS.confirmChat`), rejected (`contact.chatVerdicts[day] = "no"`). Only coffee chat / call / in person log kinds
  count (an "email" / "info session" entry used to). Causes fixed: Gmail's thank-you search matched asks ("would you
  have time to chat?", "looking forward to our call") and quoted text, so every later email in a thread was another
  chat → `api/server/sent` (kind thanks) now reads each message's own text (`isThankYouText`, format=full, nothing
  stored), one per thread (`ref: t:<threadId>`); old thank-you evidence is dropped and 180 days re-read once
  (`offSheet.thanksV` 2). Calendar evidence used to only grow: `backfillCalendarChats` now rebuilds the last 120 days
  (deleted / moved events and guests who declined drop out; `google.ts` filters declined guests; a `call` whose event
  is gone comes off).
- **Bank "What to do here":** `bankWork` mapped every relationship label but reply / check-in to "Send a thank-you",
  so someone who went quiet showed as a thank-you; quiet → "Nudge / check in".

## Usage diet + two-row header (owner, 2026-11-23)

- **Why:** Vercel metrics (`npx vercel metrics vercel.request.count --since 3d -p banker-dashboard --group-by route
  --aggregation count`) showed /api/sync/pull 1,404×/hour and push 350×/hour (every store change pushed 3 s later
  AND pulled; a push told other tabs to pull and their merge could push back), /api/server/sync ~15×/h (every contact
  change), /api/server/sent ~20×/h, ~1,900 link prefetches in 3 days, icons/manifest refetched per page.
- **Account sync (`lib/sync.ts`):** a change only pushes (20 s after things go quiet, ≤ 60 s after the first change);
  pulls on start, focus after 10+ min, every 30 min visible, another tab's push (≤ 1/min, visible only), or Sync.
  The pull's follow-up push doesn't message other tabs. > 8 background syncs in 2 min = 5-min pause. Server side:
  `proxy.ts` limits /api/sync/* to 30/min per IP in memory (no Redis).
- **One schedule (`lib/backgroundJobs.ts`, `settings.syncEvery`: 2h / 6h default / 24h / manual):** server sync, sent
  scans, thank-yous, conversations + triage, calendar chats, chat docs, the browser Gmail sync. Shell checks it every
  5 min while visible. The header's Sync button (`NavBar.tsx#SyncButton`, ▾ = schedule; also Settings → Data) runs
  everything now. `useServerSync` still syncs right away when the SEND QUEUE or text settings change, never for
  contact edits. Page-level: Info sessions inbox every 15 min, Calendar on open ≤ every 30 min, Warm follow-ups on
  open ≤ every 30 min.
- **No prefetch:** import `@/components/Link` (prefetch off by default), never `next/link` directly. Icons + manifest
  cached a day (`next.config.ts`).
- **Header = two rows:** row 1 logo, search (560 px), Sync, keys, saved badge, light/dark, profile; row 2
  `NavBar.tsx#CategoryBar` (categories with icons, growing underline, hover/▾ menu of pages with one-line hints from
  navData, "You are here", **+ New**: person (AddContactModal), calendar invite (pick → CallInvite), chat log
  (`/log?new=1`), reminder, find people). Sidebar sticks at `top-[92px]`. Grid progress colors = `bg-step-1..4`
  tokens (dark mode brightens with progress).

## Cold outreach audit, offices, Gmail labels, Ongoing, Reminders (owner, 2026-11-23; `check:accuracy`)

- **Audit of the owner's real data** (Chrome, their IndexedDB + Gmail): of 48 "Due", 31 were follow-up #1s 14+ days
  late from Oct 27–29 (never sent, so they never moved on); 16 emails sat in Gmail's Schedule send and the dashboard
  knew 5; 19 people stuck at "drafted" whose Schedule-send emails went out (conversations were only read for people
  with a sent date); "Needs new contact" had 73 rows, 57 of them plain "no reply, moved on" (34 at banks with someone
  live).
- **Fixes:** late follow-ups were first hidden as "Went cold" (`NextAction.stale`); undone 2026-12-04 (they stay due,
  marked `lateDays`, see "Late follow-ups stay due" above). `api/server/scheduled` +
  `lib/gmailScheduled.ts#applyGmailScheduled` (background jobs) set `scheduledAt` from Gmail's Schedule send (clears
  ones no longer there) and keep the list in `offSheet.scheduled`; `thinkAbout.ts#queuedFor` keeps queued people off
  Warm follow-ups / the text. `ledgerCandidates` reads drafted people always and "new" ones weekly; `ledgerPatch`
  moves new/drafted → sent / followed_up (count = emails before the first reply) and raises `followUps` from Gmail.
  `replacementLists` = bounced / left / declined only (no `no_reply`), confirmed ones only when that office has nobody live.
  Background jobs: the server sync runs LAST so tonight's plan includes everything just read.
- **Offices from evidence** (`lib/officeEvidence.ts`, `contact.regionSource`): manual > Location column > their
  signature city (own text, quotes cut) > phone area code (not yours) > LinkedIn > default (a guess). The upkeep pass
  (`contactUpkeep.ts`) applies it; a weaker clue that disagrees is shown (`bestOffice().conflict`), never applied.
  ContactModal's office change = manual.
- **Gmail labels** (`/labels`, `lib/gmailLabels.ts` pure + `gmailLabelsRun.ts`, `settings.labels`): the owner's own
  scheme (`IB/SF/Bank/<bank>` reusing their bank label, `IB/SF/Group/<team>`, `Outreach/Sent - waiting | Replied |
  Moved on | Bounced`). Preview (browser `gmail.modify` token, `threads?format=minimal`) → Apply → log of 5 runs with
  Undo; "Keep up to date" runs in background jobs only when the token is already there. Only the four state labels
  are ever removed.
- **Ongoing threads** (`/ongoing`, `lib/ongoing.ts`): two-way threads ≤ 45 days + anything queued: Your move /
  Scheduled (flags a scheduled email labelled DO NOT SEND / HOLD, lists scheduled mail to people not tracked) /
  Waiting on them. **Reminders** (`/reminders`, `components/RemindersPanel.tsx`): moved out of Cold outreach
  (`/followups?tab=reminders` and Google's `?server=` return redirect there) with "How the 9 PM text works" (plan
  freshness, last text, Update tonight's list). Shell pushes a fresh plan hourly between 7 and 9 PM while a tab is open.
- **Corrections → People / Chats & calendar** (`components/CorrectionsPeople.tsx`): `personIssues` (office guessed or
  contradicted, team guessed, email looks like someone else's, status vs Gmail) with inline office / team / title /
  status / email edits; chats one source supports (yes / no), calendar matches (Not them).

## Recruiting taste, bank types, open tracking v2, AI usage by task (owner, 2026-12-13; spec + plan in docs/superpowers)

- **Your top 10 = recruiting taste** (`lib/taste.ts` pure, `lib/tasteActions.ts` browser, `check:taste`): top-level
  state `taste` (`s:taste` sync doc): firms in order (key = canonBank, name, teams, optional offices), offices,
  `confirmedAt`. Kept generic (version 1, `extra`) for porting to other businesses. **Stars are this list**:
  `toggleStar` → `toggleTasteFirm`; an 11th opens "Your top 10 is full" (`TasteFull.tsx`, Shell); `processStars`
  kept in step for old code. An account with stars and no taste gets one SEEDED on the fly (`tasteOf` / `useTaste`,
  bulge brackets first), saved only when you edit / confirm, so a stale browser can't push a seed over a confirmed
  list. Setup step "Top 10 banks" (`TopBanks.tsx#TopBanksEditor`, team chips per bank; the per-cycle picker stays
  under "Also keep an eye on…"; `onboarding.ts#tasteFromSetup` / `withTopFirms`), Settings → Profile → Your top
  banks (`#top-banks`), Home "Confirm your top 10 banks" until `confirmedAt`. The other banks are never hidden: the
  top 10 are highlighted and sorted first (`tasteRank`; 99 = not in it) in Process lanes and Bank coverage groups
  (`BankView.topRank`), Outreach / Find people (`outreachBoard({ taste })`), To-do (inside each group), cold / warm
  overviews, Warm follow-ups' list (`todoRows`), Applications, Find jobs, global search. A top bank's desks =
  its teams × your offices (`targetDesks(…, taste)`; a bank's `deskPick` still wins); its bank page's "Desks here"
  has "Teams you want here". 9 PM text: Big banks = the top 10 in your order (`bigBanks(rows, stars, taste)`); the
  sync body sends `taste` (≤ 10) → `account.taste` for later notifications.
- **Bank types** (`lib/bankTypes.ts`): `bankTypeOf` (your tier / firm kind, else the starter list) → collapsible lanes
  on Process (`process:lanes` in localStorage) and row groups on Bank coverage (`coverage:groups`), each with a color
  bar and counts. `check:coverage` runs its bank-type cases without a workbook.
- **Open tracking v2** (extension 1.24.0): /tracking breakdown (`trackingView.ts#trackingBreakdown`: tracked, waiting,
  not tracked = before it was on / outside Coverage / the E5 10% control), a server sweep that adds the pixel to
  drafts (never to Gmail's Scheduled folder: no cancel / re-schedule), and the extension's Gmail compose tracking in
  the STORE build (optional mail.google.com, off by default; skips a draft that already has the pixel). Privacy
  pages updated (`legalUpdated` 2026-12-13).
- **AI usage by task** (`lib/aiTasks.ts`, `lib/aiUsage.ts`, `check:aiusage`): rows keyed hour|task|model (hours roll
  into days after 14 days, 120 days kept; old per-route days read as tasks); `callApi(…, { task })` tags calls.
  /analytics → `AiUsagePanel.tsx`: time / task checkboxes / model filters, stacked bars by hour or day (Detailed = a
  shade of its category's hue per task, Summary = one color), pie by category, model cards, task table, one-page PDF
  (`lib/aiUsagePdf.ts`, jsPDF, draws its own charts). Chart colors `--chart-1..8` (dark values in an unquoted
  `[data-theme=dark]` block so check:contrast doesn't read it as a theme).
- Not run: the server draft sweep and the extension's compose tracking against live Gmail; a real sign-in's setup
  with the new step (demo click-tests only).

## Flow fixes, LinkedIn search v2, AI backup, tracking status (owner, 2026-12-03; `check:flow`; extension 1.23.1)

- **A draft you delete in Gmail = no** (`lib/deletedDraft.ts`): Gmail sync's draft-revert used to turn it back into a
  dashboard draft, and Outreach's Schedule then made a new Gmail draft for it (Enrique / William / Subodh at Piper
  Sandler). Now `afterDraftDeleted` moves the text to `contact.deletedDraft`, status drafted → new, drops a matching
  `gmailSchedule` / `serverSend`; `outreachBoard` never counts them ready; person page → "Bring it back"
  (`restoreDeletedDraft`). Schedule never drafts: Outreach's step 4 opens `BatchSchedule`, which names who has no
  Gmail draft and offers one explicit "Put X's draft in Gmail first" button for drafts you wrote.
- **Gmail scheduling never silently "waiting"** (Ian / Abhishek / Leo): the extension's `cleanSchedule` used the job-id
  regex, which refused `s:<tab>:<row>` ids, so spreadsheet contacts were dropped without a report → `CONTACT_ID`.
  `handoff.ts#afterScheduleRun` marks every sent item with no report / a failure / "done" but missing from Gmail's
  Scheduled folder (checked right after via `applyGmailScheduled`) as failed with the reason; HandoffPanel has Try
  again + "Last runs" (`gmailScheduleRun.ts#scheduleRunLog`, localStorage). `gmailSchedule.js` only accepts a "Send
  scheduled" bar that appeared after its own press.
- **Offices:** `bankWork.ts#officesFor` keeps an office that hires another team than your desk (Moelis SF =
  Generalist) under that team instead of dropping it.
- **LinkedIn people search v2** (`peopleSearch.ts#bankSearchPlan`, `peopleRun.ts`, extension `findPeople`): keyword
  searches the way the owner types them ("tech investment banking Moelis"; `searchName` strips & Co / Securities),
  then levels, hooks ("Moelis investment banking UCLA"), and the office city only as a keyword, last. No Company /
  School filters, no quotes. 2–3 pages each (`&page=N` while a page had ≥5 cards and someone at the bank); the
  extension's 90/day budget counts result pages. The office comes AFTER: the card's location (`officeForLocation`),
  then the profile's current job location (`currentJobLocation`); unclear = checked on the profile (verify on) or
  "check". Nobody at the bank on 2 page-1 results (or searches used up) → `reword`: your AI via
  `api/people/keywords` (`keywordPrompt`: the problem, every keyword tried and how many worked there) else
  `rewordSearches`; ≤ 2 rounds per bank, new searches go back to the running extension as `more`. Find's Ready step
  lists every search ("See the searches").
- **No Agent tab** (owner: "make things use agents as a default, at least as a backup"): /agent → 307 to
  Settings → Data → AI backup (`components/AgentSettings.tsx`: model, Gmail scheduling fallback / agent / script,
  screenshots). `agentRun.ts#agentModelOf` = your pick, else the first model of the main AI chain the extension can
  use, so the Gmail fallback runs without setup. `startAgent` / the agent store stay for callers.
- **Open tracking status** (`components/TrackingStatus.tsx`, Settings → Email → Sending and /tracking;
  `trackingView.ts#trackingHealth`): on since (`settings.tracking.since`), connected (pixel key for THIS server
  account), tracked / sent / opened, last open, drafts made before it was on (not tracked until Redraft), what is and
  isn't covered (only emails Coverage puts in Gmail after it's on; not Gmail's Scheduled folder, not hand-written mail
  without the extension option), and "Send yourself a test" (`trackingActions.ts#makeTrackingTest`: a tracked Gmail
  draft to you, `TrackedKind` "test", left out of every count) + "Check for opens". Person page: Opens field + history.
- Click-tested 2026-12-03 on 127.0.0.1 (demo, headless Edge): nav without Agent, /agent redirect, tracking off-state,
  Find → Moelis → Ready with 12 searches (SF kept), Outreach Schedule dialog + Put in Gmail (stops at sign-in in the
  demo), bank page, person page Opens. **Not run:** the extension against live LinkedIn / Gmail, the AI keyword route
  with a real key, a real tracking test.

## Late follow-ups stay due; desks per bank (owner, 2026-12-04; `check:flow`)

- **No more "Went cold":** `nextAction` used to set `stale` on a follow-up > 7 days past due, and every list (Due, nav
  badge, To-do, 9 PM text, Outreach) filtered it out into a collapsed "Went cold" group whose only button was "Move all
  on". Move-on only happens after the last follow-up, so those people were hidden for good: 60 people at 33 banks
  (Owen Walker at Piper Sandler owed #2 for 24 days). Now `NextAction.lateDays` (whole days past due) marks them
  ("Follow-up #2 · 24 days late") and they stay due everywhere; `coldByBank.cold` = how many of `due` are > 7 days late.
- **Desks** (`lib/bankDesks.ts`, pure): a desk = office + team. `targetDesks(base, pick, focus)`: base = `officesFor`
  (the plan / presets), `coverage.deskPick[bankKey]` (desk ids "SF|Tech", a `cm:deskPick` sync doc) replaces it for
  one bank, `coverage.deskFocus {offices?, teams?}` (in `cov`) narrows every bank ("only SF / only Tech"; a bank with
  no desk left is off the Process board). `deskStats` per desk: emailed (ever), outstanding (= `liveKind` awaiting),
  live (live + referral), due follow-ups, drafted (in Gmail, not scheduled), ready (new, verified email, no draft),
  noEmail; `bankTally` = emailed · outstanding / (cap × desks) · live. `useBankViews` adds `deskBase`, `desks`,
  `tally`, `outOfFocus`.
- **Process board:** the focus picker (`components/DeskFocus.tsx`) next to the views; card foot = chats · emailed ·
  outstanding Y/2X · app (was "X/X emailed" against a fixed target); open card = a line per desk + "Email people
  here" → `/bank?key=…#desks`.
- **Bank page `#desks`** (`components/DeskDashboard.tsx`): one column per desk with outstanding / live / emailed, then
  Follow-ups due (Draft & schedule = `draftFollowUp` in their thread → `BatchSchedule`), Drafted (Schedule →
  `BatchSchedule`), Ready to email (tick → `draftFirstEmails` + `gmailDrafts` → `BatchSchedule`; only ticked people,
  never everyone), Need an email (Find emails), Find people for an empty desk. "Desks here" edits `deskPick` (usual
  desks, offices where you have people, add any office + team; "Use my usual desks" clears it).
- **One "on its way" test (owner, 2026-12-04: Thomas Goomer, drafted + scheduled on his person page, was still under
  the JPM desk's "Drafted, not scheduled" with Schedule offered again):** `deskStats.drafted` was status drafted +
  draft only, and every list had its own idea of "queued" (`queuedAt` / `queuedFor` were future-only, so a Gmail
  hand-off whose slot passed before the extension ran was a "Send draft" again; the Outreach board counted any
  non-failed hand-off, even one for an email that already went out). Now `followups.ts#pendingSend(c)` → `{at, how:
  coverage | gmail | waiting}` is the only test: `serverSend`, `gmailSchedule` waiting (any time) or scheduled (ahead),
  `scheduledAt` ahead; a hand-off for an email already sent (step 0 + sentAt, follow-up #n once n went, a check-in
  after a later email) or a failed one doesn't count. Used by `nextAction` (kind `scheduled`, "waiting to be
  scheduled in Gmail"), `liveKind` (awaiting), bank to-dos, `shouldMoveOn`, `queuedFor`, `outreachBoard`, `deskStats`
  (`drafted` excludes them, new `scheduled` list → DeskDashboard "Scheduled" with time + how, link to Outgoing;
  "Outstanding" list renamed "Waiting on a reply" without them), `whyNotSchedulable`, `handoffDrafts` / `listDraftsAt`
  and `queueSends` (a stale "scheduled" hand-off from follow-up #1 no longer blocks #2). `check:flow` § 8.

- **Per-desk to-dos (owner, 2026-12-14: "see the follow-ups i need to do per-team on the bank page"):**
  `DeskStats.todo` = replies / thank-yous / check-ins (`deskStats(…, warmOf)`; `useBankViews#warmRule` =
  `relationshipItem` → `bankWork.ts#relationshipKind`, the same rules as "What to do here" and the 9 PM text) then
  cold follow-ups due ("Follow-up #2 · 24 days late"); a warm item wins for the same person. DeskDashboard columns:
  a quiet status line (dot + "Room for 1 · 1/2 waiting · 0 live · 1 emailed", no stat tiles), To do first (Done =
  `markHandled`, one "Draft & schedule N follow-ups"), two-line rows, each person listed once (Waiting / Live skip
  anyone on To do or Scheduled), Draft & schedule shows only once someone is ticked ("Pick all").

## Follow-up timing, smart follow-ups, Rolodex (owner, 2026-12-15; `check:followtiming`, `check:rolodex`)

- **Why:** "draft smart email replies to contacts who need a follow-up email (for JPM there's 3 people… 5 days since
  last contact). Within 5 days it starts showing up to be able to draft, within 6 it warns and within 7 it starts
  fully sending notifications." The 3 were David Jacob / Sanchit Joshi / John Barrett, emailed 12/10, no reply (cold).
- **Stages** (`followups.ts#stageDays`, `followUpStage`; `NextAction.stage`): days since your last email (local days):
  `followUp.draftFromDays` (5) = "draft", `warnFromDays` (6) = "warn", `firstAfterDays` (7) = due. Later follow-ups keep
  the same lead before `nextAfterDays`. `nextAction(c, s, bank, now)` takes `now` now. Shown: bank page desk To do
  (`DeskTodo.soon`, muted / amber, `BankTally.soon` "N to draft ahead"; red only for due), To-do (This week), Cold
  outreach's Due tab "Ready to draft" group (tickable; bulk acts on ticks, nothing ticked = due only). Settings → Email
  → Sending → Follow-up timing. Nothing is drafted by itself (memory: no unapproved drafts).
- **Smart follow-ups** (`lib/followUpSmart.ts`): `draftFollowUp` joins one sentence to the follow-up paragraph when
  you applied to their firm (submitted / confirmed / interview, not AI-added) after your last email; facts only, no
  model; history note says why. Plus the existing smart mention. `templateOnly` gets neither.
- **Alerts** (`lib/followUpAlerts.ts`, Shell `useFollowUpAlerts`): from 9 AM, once per person per follow-up
  (`scheduled["fualert:<id>:<fu key>"]`, synced), one message: browser notification / ntfy / WhatsApp, each when set
  up and not off (`followUp.alerts`). Replaces the daily "N due" browser nudge unless the browser channel is off.
- **Rolodex** (`/rolodex`, Follow-ups nav; `lib/rolodex.ts`): everyone who wrote back (ledger / reply dates / Replied
  status), talked (counted chats, a past call) or referred you; not a `mail.otherPerson` address. Tie order referred →
  talked → replied, then latest contact (emails, chats, reply date, referral). Shows reach-them info, chats, who they
  referred you to, a booked call, the newest chat note / reply summary, what you owe (`todoFor`), Declined / Left
  flags; search, bank filter, Export CSV. Derived only: nothing new is stored.
- Click-tested 2026-12-15 on 127.0.0.1 demo (demo gained Noah Bennett day 5, Chloe Nguyen day 6): Rolodex, Cold
  outreach Ready to draft + bulk tick, Lazard desk, To-do, Settings card; 390 px no overflow, console clean. **Not
  run:** a real smart-line draft in Gmail, real notifications (browser permission / ntfy / WhatsApp).

- **Same day, round 2 (owner: "only 4 of the 20 are shown" on a bank's teams; "too much info"; Cold outreach "sections
  like chatting, gone cold, 20+ cold emails"; same pass on Outreach home, Find people, Email drafts, Outgoing;
  `check:pageviews`):** `bankDesks.ts#deskSections` = everyone on a desk once, in action order (To do → Talking →
  Scheduled → Drafted → Waiting on a reply (emailed date + next follow-up) → Replied earlier → Ready → Held: VP and
  above (`DeskStats.held`, the outreachRun#seniorBlocked rule via useBankViews) → Need an email → Not emailed);
  passed-on people only counted (`passedOn`, "See everyone" → spreadsheet). People on no desk (region Other / blank,
  or an office you don't target: Sanchit Joshi at JPM) = `BankTally.unplaced` → a "No desk yet" column; their to-dos
  count in `todo` / `due`, not in Y / 2X. Long Waiting / Replied / Held / Not emailed lists fold after 5. Bank page:
  6 highlights (Tier, Desks, application, Emailed, Waiting, Chats); Website / Job portal / SA opened moved into About;
  BankDetail (What to do here, urgency bars, plan chips) replaced by `components/BankPeople.tsx` (everyone incl.
  passed on, folded; ⋯ = PersonMenu). `api/firms/info` picks the closest Wikipedia title and skips funds / trusts
  (JP Morgan had matched "JPMorgan India Growth & Income"; a stored wrong About needs Edit). Cold outreach =
  `lib/coldSections.ts` (firm × office rows: Talking / Waiting on replies / `MANY_EMAILS` (8)+ emails, no replies /
  Gone quiet (folded)); "N due" filters + scrolls to the queue; calendar folded at the bottom; no inner scroll box.
  Outreach home's bank table = `outreachBoard.ts#boardSection` sections (Ready to email / Need email addresses /
  Need people / Enough people), the color square dropped. Find people: company list "N picked", banks with room
  first then "Enough people already". Email drafts: send window once in the toolbar (not on every row), "N others
  emailed here" muted. Outgoing: drafts split First emails / Follow-ups ("Reply in your thread with them" instead of
  "Re: (their thread)"), failed scheduling flagged on the draft, Sent grouped by day, one-line empty Scheduled.
  Click-tested on 127.0.0.1 demo + read-only on production; 390 px no overflow on all six pages. **Not seen live:**
  the "No desk yet" column with real data (covered by the check), a production deploy.

## Names, sweep, Outgoing truth, Rolodex buckets, warm bell, Ongoing processes, Clean inbox (owner, 2026-12-16)

- **Wrong saved names** (`lib/nameCheck.ts`, `check:names`; `components/NameWarning.tsx`): a first.last address that
  disagrees with the saved name ("Sean" at seamus.mcmorrow@jpmorgan.com, JPM row 31, no last name) or a draft greeting
  another name (`greetingCheck`) → amber warning on the person page (Use "Seamus Mcmorrow" / "The saved name is right" =
  `contact.nameOk`), compact on desk rows, Email drafts, Outgoing and the Schedule dialog. Only first.last-style
  mailboxes are read (jdoe says nothing).
- **The pixel sweep re-dated old drafts** (12/14 + 12/15 evening: ~30 October drafts, incl. moved-on Shilpi Saran,
  showed as "drafted yesterday"; nothing new was written). `draftSweepRules.ts#SWEEP_MAX_AGE_MS` = only drafts saved
  in the last 3 days; moved-on (`ignored`) contacts are in the sweep's skip list.
- **Outgoing said "failed" for emails in Gmail's Scheduled folder** (Goomer, Lena Chen, Dhilan, Amanda Chang, Sean
  Macsween: the extension finished after the dashboard stopped waiting): `handoff.ts#confirmHandoff` clears a failed
  hand-off once that email went (`handoffSent`) and confirms a failed one found in Gmail at another time;
  `gmailScheduleRun#recheckLater` re-reads Gmail 1 and 4 min after a run with failures; `ScheduledList` re-reads on
  open when the last read is > 2 min old.
- **Rolodex buckets** (`check:rolodex`; HR and interviewers are in since 2027-01-01, see the last section): Referred you (`referral`, `contact.rolodex = "referred"`, or reply text like
  "forwarding / logging my resume") → Talked → Replied; left out (folded, "Put back"): shared inboxes (`isRoleMailbox`:
  ftpcareers, campus recruiting) and interview-scheduling-only threads (Lauren Falk); row ⋯ = They referred me / Not
  a referral / Remove.
- **Warm reminders bell** (`thinkAbout.ts#warmAlertOn`, `settings.warmAlerts` everyone | picked, `contact.warmAlert`
  on | off; `check:night`): a quiet person's to-do gets `hidden.reason = "quiet"` → off the 9 PM text, To-do and the
  nav badge, kept on Warm follow-ups under "Reminders off". Mode = Warm follow-ups' "Remind me about". The server's
  own "they wrote back" items (tonight.ts) don't know the bell yet.
- **Ongoing processes** (`bankTypes.ts#laneOf` / `inProcess` / `LANE_ORDER`, `check:coverage`): a bank at First round /
  Superday / Offer leaves its Bulge / EB / MM group for "Ongoing processes" (first; on Process that lane shows only
  those three steps), Closed → "Closed" (last), on Process and Bank coverage; Cold outreach puts them in a folded
  "In a process" section (`coldSections(…, { inProcess })`, `check:pageviews`).
- **Clean inbox** (`/inbox`, Follow-ups nav; `lib/inboxSort.ts` pure + `check:inbox`, `lib/inboxRun.ts`): reads ≤ 300
  inbox threads with the Gmail modify token (asked on the click), keeps replies owed, interviews ≤ 45 days, people
  you talked with / who referred you, starred, unread ≤ 3 days, this week; ticks the rest (promotions, notifications,
  application confirmations, finished outreach, older than a week). Archive = remove INBOX only; log of 10 runs in
  localStorage `coverage:inboxCleanups` with Undo. Never run on the owner's inbox without them.
- Click-tested 2026-12-16 on the 127.0.0.1 demo: Process / Bank coverage lanes, Cold outreach section, the bell +
  mode (badge 10 → 9), Clean inbox empty state, Rolodex groups. **Not run:** 390 px (the window wouldn't resize),
  a real inbox read / archive, the name warning on real data.

## Scheduling truth + the Scheduled tab by batch (owner, 2026-12-16; `check:followups`)

- **Sent hand-offs kept showing** (Dhilan, Amanda Chang, Sean Macsween: a failed 06:01Z extension run, then sent at
  9:01-9:06 AM by Gmail; their conversations weren't re-read, so followUps / sentAt never moved): `handoff.ts#
  handoffsToCheck` (slot passed ≤ 14 days, not counted as sent, conversation not read since the slot) → `applyGmailScheduled`
  forces `syncLedgers({ids, force})` and re-runs `confirmHandoff`. `syncLedgers` with ids waits for a running read
  instead of returning its answer.
- **Why 10 sat on "To schedule in Gmail"**: they went through Cold outreach's "Draft only", which used to `addToHandoff`
  at automatic times (planSends) and never started the extension. "Draft only" now only drafts (toast "Pick times…");
  only the Schedule dialog (`scheduleAtTimes`) and `scheduleDrafts` put emails on the list and start the extension.
- **"14 selected"**: the selection survived a schedule (now `BatchSchedule onScheduled` unticks them, also on the bank
  desks) and `canSchedule` counted emails already in Gmail's Scheduled folder (`pendingSend(c).how === "gmail"` now out).
- **Scheduled tab** (`components/HandoffPanel.tsx`, `handoff.ts#handoffGroups`): "Scheduling in Gmail" = every hand-off
  grouped by batch (newest first, then "Not in a batch"), in send order, one status each (Needs attention / Waiting for
  Gmail / In Gmail), your time + theirs, per-batch "Change this batch's times", ⋯ per row; See in Gmail / With Claude /
  extension runs in the header ⋯. The table below lists only Coverage's own queue + untracked Gmail-scheduled mail (no
  duplicates); the toolbar's retime button is "Change Coverage send times" and only for that queue.
- **Due list**: bulk actions live in the list's sticky toolbar (ticking no longer pushes rows down mid-click; the old
  bar above the card did by ~60 px); "Schedule all N…" when everyone has a draft; drafted rows are a dot + "Follow-up #1
  drafted / Not scheduled yet" (the green pill with an unpicked time is gone). Schedule dialog: preview in send order,
  From / To on one line, "had passed" said once. Toasts say "ready for Gmail, not scheduled there yet" until it is;
  the batch toast offers "Open batch N" only once labelled. Demo: `labelBatch` (quiet) and `gmailScheduledOverlap`
  skip, so scheduling no longer pops "Sign in to connect Google".
- Demo has 12 more made-up people with drafted follow-up #1s (Owen Price … Liam Brennan) for scheduling click-tests.
  Click-tested 2026-12-16 on 127.0.0.1: three batches in a row (spread, tomorrow 9:00, as soon as possible), Scheduled
  tab grouped 3 / 2 / 4, no sign-in popup. **Not run:** 390 px (window wouldn't resize), the extension on live Gmail.

## Tracking menu, Conversations, To-do dashboard, page revamps (owner, 2026-12-16; `check:threads`, `check:followups`)

- **Nav:** Outgoing, Email tracking, Rolodex, Reminders, Clean inbox left the bar for the profile menu's "Tracking"
  section (`navData.tsx#TRACKING_PAGES` / `TRACKING`, own sidebar via `categoryOf`, MobileMenu group).
- **Conversations** (`/ongoing`, under Follow-ups; was "Ongoing threads", which only read per-contact `contact.mail`
  snapshots and missed most threads): `api/server/threads` (Gmail read scope) searches every bank domain
  (`offSheet.ts#bankDomains`) for the last year, ≤ 200 threads, metadata only, nothing stored server-side;
  `lib/bankerThreads.ts` (pure) drops drafts / scheduled / calendar mail, keeps threads with someone at a bank, sorts
  Your move (oldest first) / Waiting on them / No reply yet; `lib/threadsRun.ts` caches per browser
  (`coverage:threads:<ns>`, "No reply needed" in `coverage:threadsDone:<ns>`), re-reads after 6 h. `lib/ongoing.ts` is
  gone. Not run against real Gmail yet (needs the deploy).
- **To-do** = a dashboard: highlights strip (overdue, today, cold, warm, reminders), Cold outreach card (follow-ups due,
  draft ahead day 5–6), Warm outreach card (replies owed, thank-yous, check-ins), Reminders & checks (reminders with
  where they came from: "From Maya's email 12/14: “…”" / "You added this reminder", chats to confirm, referral steps).
  `todoList.ts#todoBoard` groups items; found reminders name the person ("Reach out to Maya next week").
- **Email tracking:** one header (status dot + Settings), 4 highlights, Emails / Insights tabs, filter chips, date /
  scanner filters folded under "Filters", one plain row per email (status · who · which email · sent date in their zone
  · opens / last open); detail panel without per-open pills. Demo has tracked emails (`demo.ts`).
- **Outreach home:** tabs First emails / Follow-ups due / Scheduled. First emails = a 4-step strip (find people → find
  emails → draft → schedule; counts; the furthest step with work is picked) with one action for the step and the banks
  at that step; offices drawn as seats (filled = emailed, outlined = found, empty = to find).
- **Email drafts** = L-5 split view: tabs To draft / Drafted here / In Gmail / Everyone, a list with one warning line
  per person, and the picked person's email on the right (checks, connection, notes, template, hook, inline editor,
  Put in Gmail / Schedule). Bulk actions in the list toolbar (Write N / Put N in Gmail / Schedule N, ⋯ = pick
  templates, rewrite, include VP+). The "At this firm" column became "Others at <bank>" under the email.
- Click-tested 2026-12-16 on the 127.0.0.1 demo, console clean. **Not run:** 390 px (window can't be resized here),
  Conversations on real Gmail.

## 9 PM text: a send counts only when CallMeBot confirms it (owner, 2026-12-16: "it isn't sending it out anymore")

- Checked: QStash still calls `api/server/tick` hourly (Vercel metrics) and `digestday:<id>` = 2026-12-16 with no
  `digesterr`, so the server believed the text went out. `whatsapp.ts#sendWhatsApp` only failed on "invalid / error /
  not allowed / not activated", so an expired CallMeBot key or a paused number passed as sent. Now `callMeBotOk` =
  the reply says "Message queued / sent" (else it throws and the next hour retries); `digestnote:<id>` keeps the last
  outcome (N messages + CallMeBot's reply with digits masked, or "nothing to send tonight") → sync `lastDigestNote` →
  Reminders' "Last text" line. `api/notify` (Send me a test) uses the same rule. Not yet seen live (needs a deploy).

## Application news, Telegram, which meetings count (owner, 2026-12-22; `check:stages`, `check:meetings`, `check:night`)

- **Application news:** the hourly read that finds confirmations (`lib/server/applied.ts#readMail`) also reads each email for an interview, a test to do
  (+ deadline), an offer, a no or "you finished it" (`lib/appStage.ts#readStage`, fixed rules, no AI on the server; only firms on the watch list, which now also has
  firms you applied to outside your coverage list). `lib/server/stages.ts` texts it once per piece of news (`stageWatch.ts#isNews`: a repeat of the same round
  is silent unless the time is set or moves) and again within 26 h of a test's deadline unless the "finished" email came. Kept 30 days in `applied:<id>` `stages`, no email
  text. First run marks anything older than a day as told. Switch: Reminders → Application news (`alerts.news`, undefined = on). Only the server sends these.
- The sync answer carries them back: `applyStages` moves the tracked job on (a no for an insight day / another summer never ends the SA application, `appEmails.ts#matchJob`),
  `stageTodos` adds To-do reminders (`stage:<message id>`). `appEmails.ts#kindOf` (the dashboard's scan without an AI key) uses the same rules.
- Traps in real emails: "this is not an offer of employment" in every confirmation; a no that goes on to name what to apply for next; "Skills Insight Assessment" is not Insight Partners.
- **Telegram** (`lib/telegram.ts`, `lib/server/telegram.ts`, `components/TelegramSetup.tsx`; CallMeBot hit its message limit): the user's own @BotFather bot; `api/notify` finds the chat
  after they press Start; saved only after a test went through; sealed in `account.telegram`. Order everywhere: Telegram, ntfy, WhatsApp. The server sends to every channel on; the browser
  (`lib/phone.ts#textMe`) uses the first that takes it. New text senders go through `textMe` / `sendEverywhere`, never one channel.
- **Meetings** (`lib/meetingKind.ts#meetingReader`): one reading of an event for the calendar page, chat counts and the 9 PM text. More than 5 guests = group event; an interview is
  not a chat (it gets a thank-you in the text, never `contact.call`); a name in the title counts only with talk / meet wording. The calendar page folds "Not counted as chats" with the reason.
- Tested 2026-12-22 on real data kept out of the repo (148 application emails → 34 texts, none wrong; 1,214 events: 92 "chats" before, 28 now), a fake store + Gmail harness, the demo at 1400 / 390 px.
  **Not run:** a deployed tick, a real Telegram bot, the calendar page's interview / "not counted" rows with real data in the browser.

## One office per bank, Drafts in three steps, guessed emails (owner, 2026-12-16; `check:outreachhome`, `check:emailfind`)

- **Outreach home** (`components/useOutreachBoard.ts`: board from `useBankViews`' desks, so a bank's `deskPick` /
  taste teams apply): banks at First round / Superday / Offer (`outreachBoard.ts#processState`) and Closed are left
  out ("Left out: N … Show which"; Find people still lists them). `BoardRow.officeChoice` = picked / one / several:
  several offices without your pick = an amber "N offices · Pick one" (`BankDeskPicker.tsx`; most banks let you apply
  to one office) that opens `BankDeskPicker` (office + group chips → `coverage.deskPick`). Each step's bank row lists
  only that step's people (`STEP_PEOPLE`: Find emails = only people without an address); people at offices you're not
  going for are `elsewhere` (counted, not listed). Per desk counts use `onThisDesk`.
- **Simplified + Filtered banks (owner, 2026-12-17):** steps are numbered underline tabs with counts (`StepTabs`),
  one line + one button for the step; each bank row is a button that expands it (chevron), with "N offices · Pick
  one" and a ⋯ menu (Change office & groups, Open bank page, Dismiss from Outreach). Opened bank = this step's people
  ticked + one button for them (Find N emails / Draft N / Schedule N; Draft & schedule at Find people or "everyone
  found here"). `useOutreachBoard().filtered` (`outreachBoard.ts#filterReason`: dismissed `coverage.outreachDismissed`
  (`cm:` sync doc) > a referral ≤ 7 days `activeReferral` > first round+ > closed) = the folded "Filtered banks"
  section by reason, with Bring back / Keep filtered / Process tracker. Find people still lists them.
- **Offices & groups per bank:** setup's Offices step asks it for the top banks + the focus cycle's firms
  (`SetupAnswers.desks` → `deskPick`); Settings → Outreach rules → `#bank-desks` (`BankDesksSettings.tsx`) edits every
  bank; the bank page's "Desks here" still works.
- **Jefferies:** `banks.ts#properBankName` (SPELLING list) fixes "Jeffries" etc. in the parser, the upkeep pass
  (contacts) and Shell (BankMeta keys). The owner's JEF tab title still says "Jeffries" (sheet text not rewritten).
- **Drafts** (was Email drafts): three tabs = steps. 1. Write: people without a draft by bank → office · team,
  strongest connection first, "Coverage picks for each person" (rules pick subject / hook / connection; the AI picks
  among several first-email templates; "Read N LinkedIn first" with the extension so the AI writes the path line) or
  "I pick the template and hook" (per-row Selects; `localStorage coverage:drafts:mode`); one "Write N drafts" on ticked
  people only. 2. Check & put in Gmail, 3. Schedule = the list + email split view. The "Everyone" tab is gone.
  Template choice was never AI-vetted: `ruleAssign` gives everyone `tpl_outreach` and `composeOutreach` the subject.
- **Guessed emails (owner overrides outreach-rules A2):** `outreach.ts#emailGuessed` (any address not marked bad) is
  `emailUsable`; a lookup status saved into the sheet ("hunter score 85", extrapolated, accept_all) counts as a guess
  until an email to it went out (`emailVerified` with `sentAt`). One wording everywhere: `emailWarning(c)` via
  `components/EmailGuessNote.tsx` (person page, Outreach rows, desk rows, Schedule dialog, Outgoing) and Drafts'
  flags; drafting toasts the guessed addresses. Ryan Weir (Citi row 23) was a Hunter guess saved in the sheet with a
  LinkedIn link copied from a search page (`lipi=` param; 17 rows like it). "Anderson" alone in Comment = grad school.
- Click-tested on the 127.0.0.1 demo (write one draft in pick mode → step 2, pick an office on Outreach); console clean.
  **Not run:** 390 px (window won't resize), the guessed-email lines with real data, LinkedIn reads before drafting.

## One job per page + ntfy texts (owner + council of test users, 2026-12-18; spec `docs/superpowers/specs/2026-12-18-one-job-per-page.md`)

- **Rule (owner):** each page has one real job; don't merge lists into one busy page; keep the Rolodex. The council
  added: one place per job, queues (finishable) vs references (kept records) never mixed, and one next step per person
  computed in ONE place: `lib/queues.ts` (`splitQueues` → today / send / scheduled, `queueCounts`; `check:queues`).
  A person with an email on its way is only on Scheduled.
- **Nav = the 7 stages (owner, 2026-12-19: "nah you did not cook - revert the navigation"; the planning doc is
  `docs/product/seven-stages.md`, the source of truth `navData.tsx#STAGES`):** the restored two-row category bar
  (hover menus with a line per page) = Today, Openings, Outreach, Inbox, Follow-ups, Updates, Apply, Prep + More
  (Overview: Home, Analytics · Banks: Coverage map (/coverage, was "Banks"), Rolodex, Spreadsheet · Tracking). Email
  tools are split by stage (first-email drafts + templates = Outreach, replies = Inbox, follow-ups + scheduled =
  Follow-ups). `shortcut: true` pages link into another stage's page (a tab) and never mark the stage active.
  Corrections moved from the profile menu to Updates; Templates from email settings to Outreach.
- **Today** (/todo) = a dashboard: one card per stage (`lib/stageDashboard.ts#stageCards`, numbers from
  `queues.ts` / todoList / the Process board; `check:queues`) + "Last 7 days". The old Today list is **What you owe**
  (/owed, Inbox; + New → Reminder, the 9 PM text's To-do link). Outreach home is first emails only; its word-for-word
  follow-ups moved to Follow-ups as "Send them word for word" (`components/TemplateFollowUps.tsx`); `?tab=followups`
  redirects to /followups. Bar counts: Inbox (What you owe), Follow-ups (due), Info sessions.
- **Bank page:** a plain sentence ("You know 4 people here · 1 replied. Next: thank Maya.") and, at First round /
  Superday / Offer, "Outreach paused here: you're interviewing". Plain words: desk → "team & office", live/awaiting →
  "waiting on a reply", Held → "Too senior to email first"; grid cells have screen-reader text.
- **Phone width gotcha:** an `sr-only` span (position absolute) inside an `overflow-x-auto` box escapes it unless the
  box is `relative` (the Banks grid was 723 px wide at 390); a `w-px` shrink cell must be `lg:w-px` (FollowupsUi Cell).
- **ntfy for the 9 PM text** (CallMeBot ran out: "0 messages left… subscribe"): `account.ntfy {server, topic sealed}`
  from the sync body (`nightChannels.ts#ntfyFor`), `server/ntfy.ts#sendNtfy` (plain text, 2xx or throw, topic never in
  errors), `tick` sends ntfy then WhatsApp; a message counts when either took it (`sendEverywhere`), the note names each
  channel's result. Reminders → Phone push (ntfy): a generated `coverage-<12>` topic, saved only after a test push.

## Sign-up cap, waitlist, admins (owner, 2026-12-18; `lib/server/admin.ts`)

- **Cap:** a NEW Google account signs up only while `users:all` (every user id; `saveUser` adds, `deleteUserRecord`
  removes; filled once from `user:*` keys, `users:indexed`) has fewer than the cap: `signup:cap` (admin page), default
  80 (under Google's 100-user limit for an unverified app with restricted scopes), `COVERAGE_SIGNUP_CAP` env wins (local
  tests). Past it, `auth/google/callback` → `admit` puts the email in the `waitlist` hash and redirects to `/waitlist?pos=N`
  (public, bare). Existing users always sign in; approved emails (`signup:approved`), admins and owners skip the cap.
  Dev login goes through the same `admit` (403 `{waitlist}`).
- **Roles:** owner = `COVERAGE_OWNER_EMAILS` (Vercel env, comma list; never in the repo), admins = `admins` set.
  `/api/auth/me` returns `role`; profile menu → Admin. `/admin` (users with AI usage from each account's synced
  `s:aiUsage` doc, cap + waitlist with Let in / Remove, AI usage by model / task over all accounts, Message to everyone
  = `announce` → `/api/announcement` → `AnnouncementBar` under the header, closed per message in localStorage);
  `/admin/people` (owner only) adds / removes admins. `/admin` is reachable before setup is done (`SETUP_OK`).
- **Tested 2026-12-18** on 127.0.0.1 (old Upstash, throwaway dev users, keys deleted after): cap 4 → 4th fits, 5th
  waits (#1), owner skips, Let in → signs in, admin can't add admins (403), cross-site POST refused, 390 px. Locally the
  header sits on "Not saved" unless `SERVER_ENC_KEY` is set (pushes answer 503): give `next start` a throwaway key.
- **390 px checks now work:** headless Edge over CDP with `Emulation.setDeviceMetricsOverride` (390, mobile) + the
  session cookie (`Network.setCookie`); `innerWidth` > 390 = something forces the page wider. Git Bash rewrites
  "/admin" args into "C:/Program Files/Git/admin": run with `MSYS_NO_PATHCONV=1`.
- **Same day:** the application-email scan filed interview threads under a person ("NATHAN GONG" from "Re: First Round
  Interview with Solomon Partners", "Arne Kastner" from BDO's thread): `appEmails.ts#firmOf` / `looksLikePerson` /
  `subjectFirm` (known firms like "Goldman Sachs" stay firms), `repairPersonJobs` refiles old ones. The "Applied" text
  retried on every page load (CallMeBot: "Too many requests", and "0 messages left… subscribe"): now 15 min doubling,
  3 tries, then To-do only (`appliedRun.ts`, localStorage `coverage:appliedTextFail`).

## Sectors beyond banking + the 9 PM text fix (owner, 2026-12-17; `check:sectors`, `check:night`)

- **Product vision** (owner): an adaptive networking + application CRM for ANY job search, in 7 steps (application
  overview, cold outreach, inbox responsiveness, inbox proactivity, smart coordinator, current-year applications, prep).
  Open items from it are at the top of TODO.md.
- **Sectors** (`lib/sectors.ts`, pure): IB (BB / EB / MM), PE (mega funds, upper MM, MM, LMM), VC (tier 1, tier 2, seed,
  local funds by office), hedge funds (multi-manager, fundamental & macro, credit), asset management (largest, active &
  boutique), quant (prop / market makers, quant funds); ~15 firms a tier, `SECTORS_REVIEWED`. `recruiting.sectors`
  (undefined = IB) is picked in setup's "What you're recruiting for" (cards, amber past `SECTORS_RECOMMENDED_MAX` = 2);
  `withSectors` adds / removes each cycle's built-in firms (typed firms stay); the per-cycle Roles chips are gone (roles =
  sector names). Firm pickers / top-10 suggestions show only your sectors (`firmGroups`, market PE firms only with PE).
- **Only what you recruit for:** people searches use the firm's field + level words (`bankSearchPlan(…, sector?)`, derived
  from the firm: "private equity Blackstone", "quantitative trader Jane Street"; banks unchanged); job search
  `isTargetRole(title, snippet, sectors)` + sector job terms (`/api/jobs/search` takes `sectors`); job review defaults
  (`sectorDefaults`: quant / AM = Apply for those recruiters, saved lists untouched); `{{field}}` placeholder +
  composeOutreach hooks = `fieldForPerson` (the firm's sector if it's yours, else your first; IB-only = always
  "investment banking"; the 3-paragraph / concise bases and starter templates use it; ORIGINAL_BASE kept verbatim).
- **Lanes:** `BANK_TYPES` gained Venture Capital / Hedge Fund / Asset Management / Quant Trading (VC was folded into PE);
  `TIER_ORDER`, `PRESTIGE`; `sectorPrestige` ranks inside a sector by tier (mega funds above LMM). "Citadel Securities"
  is an alias (Securities is a stop word; Citadel the fund is another employer).
- **9 PM text:** CallMeBot echoes the whole text, then "Message queued"; the 12/16 check cut the reply to 160 chars first,
  so every real send read as failed and each hour re-sent message 1. `lib/callMeBot.ts#callMeBotReply` reads the whole
  reply; `digestpart:<id>` = messages already sent tonight (a retry sends only the rest). Email tracking lists only sent
  emails.

## Find people: runs report to their own tab (owner, 2026-12-04; extension 1.23.2)

- **What broke:** the worker sent every page / status of a people run with `askDashboard`, i.e. to the LAST Coverage
  tab that answered (`dashTabId`), not the tab that pressed Run. With two Coverage tabs open, the pages went to a tab
  with no run: its `peopleFound` had no plan for the bank, so `needLeft` = 0 → `enough` → one page per bank, no next
  pages, no rewording, and its "done" fired the notification, while the /find tab sat at 0% with no results.
  `askDashboard(...).catch(() => null)` hid every failure.
- **Now:** `fromDashboard` passes `sender.tab.id` + the dashboard's `runId` (`crypto.randomUUID()` in `startSearch` /
  `readProfiles` / the verify step); `background.js#homeOf` sends only to that tab and throws (run stops with the
  reason) when it's closed, reloaded or refuses; `peopleRun.ts#ownRun` refuses messages of another run, and
  `peopleFound` refuses a bank it didn't plan. Never use `askDashboard` for a run's messages.
- **Pages:** up to `MAX_PAGES` (10) per search while the dashboard answers `nextPage` (a page with ≥5 cards and someone
  at the bank, office still short). A status goes to the tab before every page (`pos`, `total`, `page`); each page is
  logged (`PeopleRun.log`: keywords, page, people / at the bank / taken, what's next) and shown on /find ("Searches ·
  pages read" next to "People"); the bar moves every page.
- **Top-up** (`topUp`): with Verify on, an office counts as full while its matches are being checked, and others are
  kept as `reserves` ("next in line"). When a check fails and the office is short, the next in line are checked, then
  the plan's searches not yet run (`BankRun.plan` minus `tried`) are run, ≤ `MAX_TOPUPS` (3) rounds.
- **Tested 2026-12-04** with a scratch harness (headless Edge + the unpacked extension with LinkedIn host access + the
  dashboard on 127.0.0.1 in legacy mode with a made-up contact + mock LinkedIn pages through CDP Fetch; two Coverage
  tabs open, run from the second): 7 pages over 2 searches (4 pages, then stopped when SF had 25), every page logged
  live, the other tab got nothing; Verify on: 1 of 3 failed → next in line checked → still short → skipped search run →
  3 verified. **Not run:** real LinkedIn (its card layout is the 2026-11-27 one in `readLinkedInPeople`).

- **Locations (owner, 2026-12-04, Houlihan Lokey run: London / Hong Kong / New York people kept "for you to check"):**
  `region.ts#abroad` (countries + big non-US finance cities, unless the text also says a US state / city / "United
  States") and `usStateIn`; `detectRegion` returns Other for anything abroad and reads "LA" only in capitals.
  `peopleSearch.ts#officeForLocation` → `{office, region, abroad, elsewhere}`; `locationSkip` = the reason to leave
  someone out (outside the US / a US city none of your offices covers / an office you're not after). Unknown =
  only "United States" or blank. Cards with a bare place ("Hong Kong SAR", "Singapore") are read as a location.
- **Profiles (extension 1.23.3):** LinkedIn's 2026 profile scrolls inside `<main>`, and a background tab never
  renders Experience, so every profile check said "couldn't read their current job". `readLinkedInProfile` scrolls
  `<main>` (instantly) until Experience shows, and `background.js#readProfiles` reads `/in/<slug>/details/experience/`
  (jobs at the top, no scrolling) when it didn't (`hasJobs`). `currentJobLocation` takes the line under the dates
  (also under a "Present" line, "· On-site" trimmed), `profileLocation` the top card's; both beat the card's location.
- **Yield (owner, 2026-12-04: a Houlihan Lokey run read 36 pages for 2 SF people; its "to check" list was São Paulo /
  UK / Dubai):** `bankSearchPlan` puts each office's own search first ("tech investment banking Houlihan Lokey San
  Francisco"), then team / level / hook searches, then "<bank> investment banking <city>" (any team). A search reads on
  only while pages have someone at the bank in one of your offices or of unknown office: `DRY_PAGES` (2) pages in a row
  without = next search (`BankRun.dry`). Before, any page with someone at the bank counted, and at a big bank that's
  every page. The location rule runs before the level / senior rules. "Manhattan Beach, CA" = LA (was NY).
- **Search history** (`store.findRuns`, `fr:<id>` sync docs, `FIND_RUNS_KEPT` 12; `peopleRun.ts#recordOf`, saved 2 s
  after changes while running and at the end): /find → Search history lists past runs (still running elsewhere /
  stopped early), View = the same results list with Add for "to check" people (`addChecked(slug, runId)`).
  A run survives moving to other pages in its tab; closing / reloading the tab stops it (saved up to then).
- **Tested 2026-12-04** (same harness, mock cards in London / "United States" + a profile whose `<main>` only shows
  Experience after scrolling, like LinkedIn): London left out from the card, the "United States" one left out as NY
  from its experience page, 3 SF people verified, the run in IDB `findRuns`. `check:flow` has the location cases.

## Planned connection chip (owner, 2026-12-04; `check:outreach`)

- **Why:** "point to the connection / cold email you plan on making, so I can decide which emails to send first … how do
  you even find if they're a fellow UC student?" `lib/plannedConnection.ts#plannedConnection(c, settings, contacts)`
  (pure; undefined once emailed, `wasEmailed`) = `composeOutreach` + `hookFor` + `mentionFor`, never its own matching:
  kind, label ("Fellow Bruin", "Fellow UC student (UC Berkeley)", "Volunteer: tutoring"), subject (+ `draftSubject` when
  the draft says otherwise), tailored (= the hook holds `PATH`), team hook, smart mention, `held` (seniorSkipReason),
  flags. Strength: volunteer / sports / hometown / heritage / school / grad = strong, city / system / state = medium,
  standard = weak (a smart mention lifts it to medium); `score` / `byConnection` sort strongest first.
- **Evidence:** `outreach.ts#affinityEvidence(c, a, rules)` re-runs the same lists one field at a time (School field →
  Comment → headline → profile Education; volunteer / sports / hometown read the whole profile; heritage only Comment)
  to say where the tie was read. affinityOf itself is unchanged.
- **UI:** `components/ConnectionChip.tsx` (dot + "Fellow Bruin · strong", click = based on / subject / hooks / "How
  Coverage picks the connection" → Settings → Outreach rules): Contacts table "Connection" column (header sorts),
  person page About "Planned connection", DeskDashboard Ready to email (sorted) / Drafted / Need an email, Outreach
  board's per-bank people (sorted).
- **Known rule gap (not changed):** the default school list splits "University of California, Los Angeles" at the
  comma, so a plain "University of California" (e.g. "University of California, Berkeley") reads as UCLA; the chip shows
  it as `"University of California" in School field`.

## Add people in bulk on the bank page (owner, 2026-12-04; `check:bulkcontacts`)

- **Why:** "bulk-create contacts based on their emails (i can also type their names)… under the bank desks, making it
  easier to assign desks". `components/BulkAddPeople.tsx` = "Add people" (collapsed) at the bottom of the bank page's
  desk dashboard (`DeskDashboard`); `/bank?key=…#add-people` opens it (or the `coverage:add-people` window event; the
  Add contact form links there once its bank is one you track).
- **Parsing** (`lib/bulkContacts.ts`, pure): one line = a person, a Gmail To: line = several (split after each
  address). "addr", "Name <addr>", `"Last, First" <addr>`, "Name, addr, Title, SF Tech", tab cells from Excel, a name
  alone; bullets / numbering / a header row / `#` lines skipped, ≤ 300. The first piece is the name unless the line
  starts with the address ("Austin Lee" stays a name); later pieces that are an office / team (`officeWord`: Houston →
  Texas, Chicago → CHI) set the row's desk, title words (`TITLE`) the Position. `nameFromEmail` only for
  first.last / first_last / first-last (middle initial dropped); jdoe / janedoe / j.doe = "" → "Type their name".
- **Review** (`reviewRows`): `checkEmail` / `checkName` errors; `domainWarning` (personal / school address, another
  bank's domain via `offSheet.ts#bankDomains` + `bankForDomain`, or not a domain known for this bank: warns, never
  unticks); `existingMatch` = same address or alias anywhere, or `looseSameName` at this bank ("Maybe X, already here
  with <their address>" when both have different addresses); a second copy in the paste = "Listed twice (line N)".
  Duplicates and errors start unticked. Desk per row = `pickDesk` (line's office / team vs the bank's desks: `v.desks`
  + `deskChoices`; an office you don't target becomes its own desk) else "Desk for all" (first desk with room).
- **Add:** each row → `actions.ts#addManualContact` (bank = how your contacts there spell it; a row on the bank's tab
  when a workbook is open; email = `emailSource: "manual"` = checked → the desk's Ready to email) with location /
  region from `deskPlace` (Texas = location "Texas", region Other), then `regionSource` / `teamSource` "manual" and a
  history note. Toast: Undo (`deleteContacts(ids, {rows: false})`) and "Find N emails" (`enrichContacts`) for rows
  with no address. Lines with anyone not added stay in the box.
- **Not click-tested** (no dev server run): the box, the hash / event opening, the toast actions.

## Gmail labels v2: a label per bank, desk links, outreach batches, batches of 5 (owner, 2026-12-04; `check:accuracy`)

- **Bank label** `IB/Bank/<bank>` (`gmailLabels.ts#bankLabel`, rule `labels.bank`, undefined = on) on every email with
  that bank: bankers' threads (`threadsOf` = ledger out-threads + `contact.threadId`), their unsent drafts (with
  `placeLabels` = bank / office / group, never state, so the email carries them once scheduled / sent) and application
  emails (`planAppLabels`: `job.emails` message ids, `LabelChange.messageId`). The bank part reuses your own label name
  (`bankSegment` now reads `IB/Bank/…` and `IB/<office>/Bank/…`; "Houlihan"). Names seen are kept in `labels.known`
  (`rememberBankLabels`, on preview / apply / batch) so links open the label you have. Bank page header → **Open in
  Gmail** (`components/GmailLabelLinks.tsx#BankGmailButton`, Gmail's `#label/` view, `gmailLinks.ts#gmailLabelUrl`).
- **Office**: `officeCode` = region, or TX from a Houston / Dallas location (was no office label at all). Each desk on
  the bank page (`DeskDashboard` column header) links "Gmail" = `IB/<office>/Bank/<bank>` (`officeGmailUrl`; Texas → TX).
  Team stays `IB/<office>/Group/<team>`.
- **Batches** (`lib/outreachBatches.ts` pure, `lib/batchRun.ts`): every bulk schedule records batch N in
  `settings.labels.batches` (≤ 40, newest first; `batchSeq` = last number, never reused; synced in `s:settings`) with
  each email's contact, Gmail draft id, step, message / thread once found. Hooked in `scheduleAtTimes` (BatchSchedule),
  `scheduleDrafts` (draftAndSchedule, Outreach), and Cold outreach's own queueSends / follow-up hand-off. Only emails
  this click newly scheduled count; a draft already in a batch never joins another (re-time, retry). `batchAfterScheduling`
  labels `Outreach/Batch N` (+ place labels) BEFORE the extension moves drafts to Gmail's Scheduled folder, only with the
  label permission already granted in the tab (never a popup mid-run); otherwise the toast offers "Label it in Gmail" and
  Sync's `autoLabels` → `labelPendingBatches` (≤ 14 days) does it. A draft gone (scheduled / sent) is found in its
  thread (SCHEDULED, or SENT since the batch). Redraft = new Gmail message → `relabelBatchesFor`. Toast "Open batch N
  in Gmail" (`batchUrl` = `#label/Outreach%2FBatch+N`). `components/OutreachBatches.tsx` on /labels and /outgoing: to
  review / all, Label in Gmail, Mark reviewed, Remove label (deletes Coverage's own label = off every email at once).
- **Batches of 5** (owner: "cold email should just be in batches of 5… I only scheduled 1 email via Thomas Goomer"):
  `shortBatch` = 1–4 NEW first emails (follow-ups and re-times exempt). BatchSchedule shows an amber notice, "Add K"
  (`fillBatch`: ready first-email Gmail drafts not queued, same desk → same bank → anyone, oldest draft first, no VP+
  without a tie) and a "Schedule anyway" tick the Schedule button waits for. `draftAndSchedule` returns `small` (+ an
  err line) unless `allowSmall`; person page, PersonEmail, Outgoing and Outreach show it with "Schedule anyway".
- Not run against real Gmail: whether a label on a draft's message survives the extension's Schedule send and
  `drafts.send` (if not, the batch's "Label again" finds each email in its thread: SCHEDULED, or SENT since the batch), and Gmail's `#label/` URL for names with `&` / `.`.

## Finding emails: visible, refinable (owner, 2026-12-04; `check:emailfind`)

- **Why:** "hard for me to go from name / LinkedIn to the email". The Apollo / Hunter path (key rotation, `mismatch`,
  verified-only) already worked; the lookup was a black box (one toast, reasons buried in history).
- **Rules** `lib/emailFind.ts` (pure): `readApollo` / `readHunter` turn each answer into a `FindStep` (verified /
  unverified / no_email / no_match / mismatch / skipped / nothing; `stepText` = the words: "Apollo matched a different
  person (MD, London): … Discarded", "Apollo has x but marks it "extrapolated…", not verified") and `candidates` (the
  unused addresses, never a discarded match's, never invalid / disposable). `/api/enrich` returns `steps`, `candidates`,
  `firm`, `name` (+ `note` for old callers); `bank` may be "" for a LinkedIn-only lookup. `outcomeOf` = found /
  unverified / discarded / none; `rowActions`: unverified → Use anyway + Verify with Hunter (needs a Hunter key);
  discarded = a different person, never "use anyway". `api/enrich/verify` = Hunter email-verifier (1 credit, stateless,
  202 = "pending").
- **"Use it anyway"** = `contact.emailAccepted` (the address; counts only while it's still `email`) with
  `emailSource` apollo / hunter + its status. `outreach.ts#emailUsable` (verified or accepted) replaced
  `emailVerified` in every DRAFT / SCHEDULE gate (outreachRun, drafts, outgoing, outreach, bankDesks, outreachBoard,
  PersonEmail, info sessions); `emailAcceptedOnly` warns (Drafts row amber + a toast on Draft; person page). Gmail
  labels' CHECK still uses `emailVerified`. A Hunter-verified address = `emailSource: "hunter"`, `valid (hunter
  verifier, score N)`, `emailAccepted` cleared.
- **Person page** (`components/FindEmail.tsx#FindEmailInline`, under Email, when none / unverified): Find email → a
  verified match is saved at once (`lib/emailFindRun.ts#saveResult`, same patch as `enrichContacts` = `enrichPatch`),
  else the outcome + steps, Use it anyway, Check it with Hunter, "Try again with…" (LinkedIn link, first / last name,
  firm domain → `personFor(c, refine)`).
- **"Find emails" box** (`openEmailFinder({ids, text, bank})`, `EmailFinderHost` in Shell): Spreadsheet's "Find N
  emails" (pre-filled with the people missing one; it used to run straight away), a desk's "Need an email", + New →
  Find emails. Lines (`parseLookup`): a LinkedIn link (name from the slug only when it spells two names), "Name, Bank",
  tabs, "@gs.com" = domain; a title piece isn't the bank. `trackedMatch` = LinkedIn slug, then name + bank (a name alone
  only when one person fits); the line's own name / link / domain win (that's the refine: edit a line, run again; only
  lines without a result run). Before a run: `creditNote` ("Uses about N Apollo credits") + `KeysNote` (N Apollo / Hunter
  keys, link to `/settings?tab=data#apollo`, new `KeyRow id`). Verified matches on tracked people save without a click
  (as before); new people: Add / "Add N found" (`addManualContact` + the right source / status), "Add without email".
- **Not run:** real Apollo / Hunter calls (the check mocks their JSON), Hunter's verifier response shape, a browser
  click-through of the person page and the box.

## Cold outreach: same-day scheduling, bulk draft / redraft (owner, 2026-12-03; `check:outreach`)

- **Schedule dialog** (`components/BatchSchedule.tsx`, both send modes): Day = keep / Today / Tomorrow / pick a day /
  next send day (+ "any day of the week" = `BatchOptions.anyDay`); Time = keep / As soon as possible (`asap`, from
  `ASAP_LEAD_MIN` = 10 min) / spread / starting at; `randomize` = a random minute inside each gap, never :00 / :05.
  A time that already passed TODAY moves to the next free minute (`BatchPlan.note`), only an earlier day blocks.
  Each row's time can be edited by hand (your time, "set by you") or the row left out. Send days and follow-up
  spacing are flagged, never enforced. Apply = `outreachRun.ts#scheduleAtTimes`: anything in Coverage's queue is
  re-timed there (`applySchedule`), the rest follows `sendModeOf`: Coverage's queue, or `handoffActions.ts#listDraftsAt`
  (the "To schedule in Gmail" list at YOUR times, the extension runs right away when its Gmail scheduling is on).
  Before this the dialog always queued Coverage sends, even in Gmail mode, and Gmail mode had no time picker at all.
- **Where it opens:** Due "Draft & schedule…" (both modes; "Draft only" in Gmail mode) and each follow-up row;
  Drafted "Schedule…" (list + row); Scheduled "Change day / time…" and the To schedule in Gmail rows (`HandoffPanel`
  `onRetime`: Change times…, click a time); the selection bar.
- **Selection bar:** Draft & schedule N… / Schedule N…, Redraft N, ⋯ = draft follow-ups only, put drafts in Gmail,
  mark sent / replied, snooze 1 / 3 / 7 days, take off the Gmail list, cancel sends, discard, stop, delete.
  **Redraft** = `outreachRun.ts#redraftEmails`: follow-ups through `draftFollowUp` (same Gmail draft in the thread),
  first emails through `draftFirstEmails` + `gmailDrafts` (draft updated in place); waiting hand-offs keep their time
  and get the new message id (`threadId` cleared so `gmailScheduleRun#prepare` re-reads it). Emails already in
  Gmail's Scheduled folder are left alone (no API to edit them).

## Follow-ups overviews + scheduling in Gmail (owner, 2026-11-23; spec + plan in docs/superpowers, `check:followups`)

- **Why:** Follow-ups couldn't be checked by hand (no Gmail links), "74 outstanding" had no breakdown, Replied
  duplicated Warm follow-ups, Scheduled showed 13 of Gmail's 18, and the owner stopped trusting Coverage's own sending.
- **Overview tabs** (first on Cold outreach and Warm follow-ups): `lib/followupsOverview.ts` (`coldDueCount` = the nav
  badge = the Due list, went-cold excluded; `coldByBank`; `warmByBank`; `calendarDays` green = your email with no reply
  since, red = a `todoFor` reply). `components/{ColdOverview,WarmOverview,FollowupCalendar}.tsx`. A day panel has
  "Open this day in Gmail" (`gmailLinks.ts#dayLinks`: epoch-second `after:/before:`, split ≤1,800 chars) and "No reply
  needed" (= `handledAt`, Undo in place). Cold overview counts open the Queue filtered by bank (state, not URL).
- **Cold outreach** = Overview · Queue (Due / Drafted / Scheduled). Replied → Warm follow-ups reply rows ("Offer times",
  "Send invite"); Referrals → a Warm follow-ups tab; Not in tracker / Needs new contact open in a modal from their
  notices; By banker / By bank removed. Every row: `components/PersonLinks.tsx` (Thread, Search Gmail = every address +
  name, LinkedIn).
- **Scheduled = one row per EMAIL** (`lib/scheduledRows.ts`): Gmail's Scheduled folder (`offSheet.scheduled`) + Coverage
  sends not within ±2 min of a Gmail one; untracked recipients and warm people included (the 13 vs 18 cause).
- **To schedule in Gmail** (Gmail send mode): `contact.gmailSchedule` (`lib/handoff.ts`, `handoffActions.ts#addToHandoff /
  listDrafts`, slots from `planSends`); never with a `serverSend` (`queueSends` skips them). "scheduled" ONLY when
  `applyGmailScheduled` → `confirmHandoff` finds it in Gmail's Scheduled folder (±2 min). Pushed as `handoff` on the
  server sync (`account.handoff`). Two hands: **A** extension 1.20.0 test build (`background.js#scheduleInGmail` +
  `sites/gmailSchedule.js`, Options "Let Coverage schedule my drafts in Gmail", store build gets a stub; never presses
  plain Send; recipient checked, subject too unless blank for in-thread follow-ups) via `lib/gmailScheduleRun.ts`;
  **B** connector tools `emails_to_schedule` / `confirm_scheduled` (`lib/server/scheduled.ts#readScheduled`) + plugin
  skill `schedule-in-gmail` (Recruitify 0.3.0). Gmail selectors are in `gmailSchedule.js` SEL. **Checked on live Gmail
  2026-12-01 (extension 1.22.2):** `#drafts?compose=<message id>` now opens a blank New Message and `#drafts/<thread>`
  doesn't open a reply draft, so the worker opens Gmail search `in:drafts to:<them>` and the page clicks the row whose
  `data-legacy-thread-id` = `gmailSchedule.threadId` (`gmailScheduleRun.ts#prepare` looks it up with `gmail.ts#draftIds`;
  a first email's thread = its message id). The send arrow sits in a one-row `<table>`, so the draft box is the
  `[role=dialog]` / `.M9` around it, and only a box addressed to them counts. `prepare` also re-slots waiting items whose
  time has passed (the worker refuses past times, so they sat on "waiting"). Menus, "Pick date & time", the Date / Time
  text boxes ("Dec 1, 2026" / "12:52 PM") and the dialog's Schedule send were checked; the final press was not.
  **1.22.3 (owner, 2026-12-01: "don't change my browser, create a new tab"; "it opens Gmail but doesn't schedule"):**
  the worker opens Gmail in its own unfocused window (closed after; focused only if Gmail reports hidden, then your
  window gets focus back) and attaches the debugger BEFORE the page measures anything: lazily attached, Chrome's
  "started debugging" bar shrank the page after the send arrow was measured and the bottom-anchored compose window
  moved out from under the click. Each click is checked for its effect and retried (re-measured, then dispatched
  pointer + mouse events, which Gmail's menus accept); the typed date / time is read back before Schedule send;
  success = the `[role=alert]` "Send scheduled for …". The whole page script was run on live Gmail (throwaway draft,
  cancelled + deleted). Failed items show on Outgoing with the reason + Try again (they used to vanish), and
  `confirmHandoff` confirms a failed one you then scheduled yourself.
- **Visible cursor:** `background.js#trustedClick` draws an arrow (CDP `Runtime.evaluate`) that glides and pulses before
  every real click (test build; pointer-events none, removed after 6 s).
- **Holiday check-ins:** Warm overview → tick → "Draft check-ins" (`lib/checkIns.ts`, `HOLIDAY_TEMPLATE` `tpl_holiday`,
  `{{holiday}}` = `holidayFor`: Thanksgiving / holiday / New Year; in their thread; no resume; step -1 on the list).
- **9 PM text:** Reminders page syncs on open (its "Last sent / Last text" only exist after a sync in that tab, so they
  read "never"); header Sync ▾ → "Update tonight's text". The plan still only reaches the server from an open tab.

## Editing people, the VP override, finding settings (owner, 2026-12-01; `check:followups`)

- **Edit anywhere:** `lib/contactEdit.ts#editPatch` = the one set of hand-edit rules (only changed fields; office / team
  / email you set = `manual` sources; a status change dates sent / replied and adds history), used by ContactModal and
  the person page. Person page fields are `components/InlineEdit.tsx` (click the value or its pencil; Enter / leaving
  saves, Esc cancels) + an Edit button. `components/EditContact.tsx#openContactEditor(id)` opens the full editor from
  anywhere (host mounted in Shell); `EditContactButton` = the pencil next to names on the bank page, Bank coverage,
  cold overview, follow-up calendar, Outreach, To-do, Outgoing / Scheduled, hand-off panel, Find people.
- **VP override:** `contact.seniorOk` (person page "Email them anyway", or the error toast's button) and
  `OutreachRules.allowSenior` (Settings → Outreach rules `#senior`) make `seniority.ts#vpPlusWarning` return a tie, so
  every VP+ check (drafts, Gmail, scheduling, queueSends, Find's `seniorSkipReason`) lets them through, still warned.
- **Toasts carry actions** (`ui.tsx#toast.err(text, actions)`); errors / notes that name a place ("Settings → Outreach
  rules", "Email drafts", "Find people"…) get a link button automatically (`placeLinks`). Settings follows `?tab=` /
  `#section` changes while open. Header has a Settings gear; global search also matches page hints and
  `navData.ts#SETTINGS_INDEX` ("VP", "signature", "send window"…). Applications moved from the profile menu to the
  bar; the profile menu gained "Chrome extension". Don't run prettier with defaults here (80 cols); the repo is ~220.

## Browser agent: Agent page + Gmail fallback (owner, 2026-12-02: "an actual Claude in Chrome harness"; extension 1.23.0)

- **Loop** `extension/agent/task.js#runTask` (re-exported by agent.js so the store stub covers it): each step reads
  the tab (`page.js#observePage`: numbered elements + visible text; a CDP screenshot every step with `see: "always"`
  and a model that can see, else only when stuck, else the vision helper), the model returns ≤6 actions (click,
  click_xy, type, choose, key, scroll, navigate, wait, done), real input through the debugger. `gateOf(rules)`: a
  click on a RISKY label (send, submit, buy, delete, schedule…) asks you; task `rules.allow` / `block` (regex
  sources, block wins) override. Page text is untrusted (system prompt); never passwords.
- **Worker** `background.js#agentTask` (command from the dashboard, needs the all-sites permission = Options "Fill
  applications on any site"): own window (focused when "Show its window"), steps → `agentStep`, questions →
  `agentAsk` (the content script waits ≤150 s, then it's "stop"), end → `agentDone`; `agentStop` aborts; windows of
  runs a dead worker left are closed by the next one (`session.agentWins`). Model keys = the ones the dashboard
  hands over (`aiKeys`); `agentRun.ts#extProviderOf` maps dashboard providers to the extension's.
- **Dashboard** `/agent` (nav category Agent; `lib/agentRun.ts` store `useAgent`, `AGENT_HANDLERS` looked up by
  applyBridge): task, start URL, model (`settings.agent.model`), screenshots, show window / keep open, max steps;
  live steps with screenshots, "Needs your OK" bar (Yes / No / Stop), answer, tokens + cost; history (no images) in
  localStorage `coverage:agentRuns`; usage counted as route "/agent".
- **Gmail:** `settings.agent.gmail` = "fallback" (default: the script, then the agent when it fails) / "agent" /
  "script"; `agentScheduleOne` (GMAIL_RULES: plain Send, Discard, Delete, Forward blocked; schedule menu allowed;
  asks are answered "skip"); success = done + Gmail's "Send scheduled" alert; results carry `by: "agent"`.
- **Tested 2026-12-02:** `check:agent` (gate rules, a run that asks before "Buy now" and obeys "no"); live with
  deepseek-v4.1-flash (DashScope) in headless Edge on made-up pages (scratch harness, not kept): booking form with a
  custom dropdown, 5 steps / 13 s / ~4.8K tokens (it tried a decoy "Send now": the gate asked); Gmail-like schedule
  menu 5 steps / 10.6 s, plain Send never pressed (it typed the date as 12/09/2026, so the task now says "exactly").
  **Not run:** the extension end to end in Chrome (worker window, debugger, dashboard approvals), real Gmail.

## Applications tracker, step 1: one record per application (owner, 2026-12-02; `check:apprecords`; TODO.md)

- `lib/appRecords.ts#buildRecords` (pure): key = canonBank + program kind + summer (no year on an SA = your target
  summer). Evidence per source → `AppStage` (to_apply … superday, offer / rejected / withdrawn): `you`
  (`job.manual`, always wins; newer disagreeing news → `conflict`), `email` (job.emails; "superday / final round"
  subject = Superday), `portal` (submittedAt + checkedAt), `extension` (fill ready / submittedAt), `sheet`
  (applications tab Status / Submitted, `sheetStage`), `board` (`coverage.processAt`, this summer's board only),
  `tracker` (job.status, undated, left out when you set one). No manual: the furthest step, an ending wins unless
  something dated after it is still active. Flags: offer + rejection, or sheet / board still active vs an email ending.
- Applications → **Status** tab (`components/ApplyStatus.tsx`, was "Check status"): one row per record (status dot,
  where it came from, next step, portal link), counts in the meta line, Open / To check / All filter, row → evidence
  timeline + "Status (yours beats every other source)" (sets `job.manual` and the nearest `job.status` via
  `STAGE_TO_JOB`; a sheet- or board-only record becomes a My list job, `url: ""`) + the portal "Submitted on" check.
  Click-tested on demo data 2026-12-02 (set Superday, back to automatic, console clean). Next: step 2 (Workday reader).

## Drafting with cheap models: blanks only + model benchmark (owner, 2026-12-02; `check:draftslots`, `bench:draft`)

- **Why:** the owner hit an AI quota while "Draft & schedule" ran. The Gmail scheduling clicks use no AI; the
  drafting step does (`/api/draft` fill), on the main model in Settings → Data. The old fill sent the whole email and
  asked for it back word for word (a full email of output per person; weak models could reword it).
- **Blanks only** (`lib/draftSlots.ts`, pure): `extractSlots` splits subject + body into `[[AI: …]]` / leftover
  `{{x}}` blanks with this paragraph's text around each; `/api/draft` `mode: "slots"` (`lib/server/draftFill.ts#generateFills`,
  one string per blank id, too-long answer → next model) answers only those; `spliceSlots` puts them back (space
  after a sentence, empty blanks tidied), so template wording and signature never pass through a model. `checkFills`
  / `unknownNames` flag names not in the facts → `DraftResult.checks` ("Check N drafts…"). All five callers go through
  `lib/draftFill.ts#aiFill` (outreachRun, followUpDraft, checkIns, InfoSessionActions). The old `mode: "fill"` stays
  for tabs on older code.
- **Drafting model:** `settings.ai.drafting` (Settings → Data → "Model for email drafting", `DraftModelBench.tsx`):
  `draftingSettings` puts it first with the main chain behind it. The bench runs `lib/draftBench.ts#BENCH_CASES` (8
  made-up people: career path, one-job path, high school from notes / none, shared major, chat detail, info-session
  comma form, unfilled fact) per model with no backups, scores them (`scoreCase`), ranks by right → cost → speed.
- **Results 2026-12-02** (`npm run bench:draft`, keys from .env: DashScope serves DeepSeek / GLM / Qwen / Kimi):
  8/8 for glm-5.3-flash (Z.ai, free, 2.4 s), deepseek-v4.1-flash (1.3 s, ~$0.03 / 100 emails), glm-5.3,
  qwen3.8-max / flash (slow: they think, 9–15 s); kimi-k3 6/8 (schema misses; rejects `temperature`, so none is
  set). Every model left a one-job career path empty → `outreach.ts#PATH` now says "{school} to {current firm}".
- **Extension 1.22.4:** the Gmail scheduling window is remembered (`session.gmailWin`) and closed by a fresh worker
  if a run was cut short; 90 s cap per email; the window closes before the debugger detach can hang.

## Outreach home, LinkedIn people search, Email settings (owner, 2026-11-27; `check:outreachhome`, extension 1.21.0)

- **Why:** "within 3–4 clicks draft & schedule send emails, within 2 schedule generic follow-ups, very easy to check
  the AI isn't tweaking"; find people at each firm from the hooks you rank; "darker the more people you're missing".
- **/outreach** (first under Outreach): four steps as one card (Find people → Find emails → Draft → Schedule), the
  banks table (`lib/outreachBoard.ts#outreachBoard`: per office `officeSlots` + found-not-emailed vs the cap, missing
  = cap − awaiting − found; rank = prestige (your stars, else tier, else built-in `tierIndex`) 0.7 + missing share
  0.3; shade `bg-step-1..4`; `held` = VP+ without a tie, never "ready"), open a bank = its people + drafts inline, and
  "Follow-ups due" = your template word for word (`followUpDraft.ts#draftFollowUp({templateOnly})`: no AI, no smart
  mention, refuses while any `{{…}}` is unfilled; `followUpDraft.body` kept; `lib/templateCheck.ts` marks what was
  filled in). Shared steps: `lib/outreachRun.ts` (`draftFirstEmails`, `gmailDrafts`, `scheduleDrafts` = `queueSends`
  or the Gmail hand-off by `sendModeOf`); Email drafts uses the same code and takes `?ids=` (pre-ticked).
- **LinkedIn people search** (test build, Options switch `linkedinPeople`): `lib/peopleSearch.ts` (search hooks =
  `settings.outreach.searchHooks`, defaults from the outreach rules, never heritage; `peopleQueries`, `parsePeopleCard`,
  `cardToCandidate`), `lib/peopleRun.ts` (`startPeopleSearch` → extension `findPeople`; `peopleFound` adds matches via
  `addProspects` and answers `enough` per office; `peopleStatus` done → toast + browser Notification + WhatsApp / ntfy
  + optional email lookup; `readProfilesFor` → `profileRead` = `contact.profile`). Handlers looked up lazily in
  applyBridge (import cycle). Not yet run against live LinkedIn end to end (card layout checked 2026-11-27).
- **Tailored emails:** `settings.outreach.tailoredExamples` (≤4) go to `api/draft` fill as `examples` (style only)
  when the person has a profile. Settings → Email → **Search hooks** (`components/SearchHooks.tsx`); `searchHooksAt`
  unset = the Outreach page's reminder (onboarding step).
- **Email settings:** Templates, Gmail labels, Email lab left the Outreach bar: profile menu → Email settings
  (`navData.ts#EMAIL_PAGES` / `EMAIL_SETTINGS`, sidebar on those pages), linked from Settings → Email's sub-tabs.
- **Same day, the to-do list:** replies = engaged vs went quiet (`lib/engagement.ts#replyState`: chat / call / referral
  / they wrote last = engaged; you wrote after their reply 7+ days ago = quiet) → firm score + Analytics (`FirmStats.
  engaged/quiet`, rate = engaged ÷ emailed) and the lab (`Arm.replied` = engaged, `Arm.quiet`). Office source shown
  like teams (`officeEvidence.ts#officeSourceLabel`: person page, Bank coverage rows). /prep = one column of numbered
  steps, one primary "Prep me", the rest in ⋯. **Landing by product:** `landing/features.ts#PRODUCTS` (Outreach,
  Follow-ups, Bank coverage, Prep = the app's categories; `Feature.product`), pages `app/welcome/[product]` (static,
  bare + public in Shell by the `/welcome/` prefix), demo slot `SITE.demoVideo` (`landing/DemoVideo.tsx`: YouTube /
  Vimeo / .mp4; empty = mocks). Public copy must stay true to accounts (encrypted in your account, not "browser only").
- **Find people v2 (owner, 2026-11-28: "Serper + AI filter is a very bad idea", Gage Weingart = JPM not Baird):**
  `/find` = companies list (left) → a panel per picked company sliding in (`.panel-in`, offices with −/+ to find) →
  "Who qualifies" switches (`ui.tsx#Switch`: levels, search hooks, verify on profile, find emails, show tab) → Run =
  `peopleRun.ts#startSearch` (extension), "Coverage is running" banner, live results (added / checking / to check /
  left out, each with why). No AI: LinkedIn's own `company=` (current employer) + `school=` filters
  (`peopleSearchUrl`, `hookField`), `seniorityOf`, and with Verify on each match's profile is read
  (`li:<slug>` ids in `profileRead`) and added only if `worksAtNow` (Experience's first job is at that bank, Present).
  The old Google/Apollo page is `components/FindClassic.tsx`, shown only for `#li=` captures. Worker sends the final
  status after freeing `peopleRunning` (the dashboard asks for profiles right away). Extension 1.22.0.
- **Email anyone + scheduled:** `outreachRun.ts#draftAndSchedule` (draft if none → Gmail → schedule) on the person page
  ("Draft & schedule") and Outreach's per-bank checkboxes (select all, Include VP+). Gmail mode + the extension's
  `gmailSchedule` feature (hello) → `runGmailSchedule` right away (Gmail's own Schedule send). `components/ScheduledList.tsx`
  on Outreach = Gmail's Scheduled folder + Coverage sends + hand-off items waiting, Refresh from Gmail.

## Follow-ups round 2 + the 9 PM text builder (owner, 2026-11-24; `check:followups`, `check:night`, `check:moveon`)

- **Scheduled emails count once their time passes** (`contactUpkeep.ts#sentFromSchedule`): Justin Lutsch's Gmail
  Schedule-send follow-up #2 went at 9:30 AM and still showed as due (non-replied people's conversations are re-read
  only every 2 days). First email → sent; follow-up → +1; others → dates. The new `lastEmailedAt` triggers a re-read.
- **Dismissable nudges:** `contact.dismissed` = keys (`followups.ts#followUpKey` `fu:<step>:<last email day>`;
  `todoFor`'s key, `todoFor` wraps `todoForRaw`). A new email either way = a new key. `lib/nudgeActions.ts`
  (`dismissNudge` returns an undo, `reminderDone`, `chatVerdict`).
- **To-do** (`/todo`, first under Follow-ups, nav badge = due now): `lib/todoList.ts#todoItems` = warm todos due,
  cold follow-ups due (not went cold), chats to confirm, reminders ≤ a week, referral steps; `todoGroup` Overdue /
  Today / This week. "Add reminder" (`components/AddReminder.tsx`; "+ New → Reminder" opens `/todo?new=reminder`).
- **Cold outreach** = one page: `ColdOverview` (`followupsOverview.ts#coldBankPeople`: bank → office · team → each
  person's latest state) → `FollowupCalendar mode="cold"` (each person only on their LATEST email day / latest
  unanswered reply) → the queue (Due / Drafted / Scheduled; row ⋯ → Dismiss). No eyebrow / meta / page tabs.
- **Warm follow-ups** = one page: "Suggested" (all `todoRows`, Last day / This week / Longer, "Not needed" = dismiss)
  → `WarmOverview` (banks folded: bank + # people; Draft check-ins) → `FollowupCalendar mode="warm"` (green = chat
  days from `chatRecords`, red = thank-you / check-in owed on that chat's day). Chats to confirm, reminders, referrals
  live on To-do; the Everyone tab is gone.
- **9 PM text builder** (Reminders → "Your text", `components/TextBuilder.tsx`; `lib/textLayout.ts`): messages of blocks
  (banks / week / tips / todo / cold / warm / links), each with a preset + options (bank colors, rank by prestige /
  urgency / health / activity, how many, fields; names per part; warm days). Whole-text presets Standard (= no layout,
  today's text byte for byte) / One short text / Bank focus / Holiday. `settings.textLayout` → sync body `textLayout`
  (`cleanLayout` on the server) → `account.textLayout` → tick's `nightMessages({ layout })`. With a layout the browser
  also sends `progress.all` (every bank: tier, urgency, starred, lastAt) and `progress.warm`. Preview = the same
  render (`whatsappDigest(…, { layout })`); "Send me a test" goes through api/notify.

## Navigation v2, light/dark, editable firms, invites from the phone (owner, 2026-11-22)

- **Nav:** `components/navData.tsx` (NAV, PROFILE_PAGES, `categoryOf`, `IceCube`) is the one list. (Header: see "two-row header" above.) Categories
  only (Home, Follow-ups, Banks, Outreach, Prep: `AppNav.tsx#CategoryTabs`), the current category's pages in a left
  `SideNav` (only when it has 2+), `ProfileMenu` = Settings, Corrections, Applications (hidden from the bar), light /
  dark, privacy / terms, sign in / out; `MobileMenu` under 768 px. Follow-ups = **Cold outreach** (/followups, ice cube)
  + **Warm follow-ups** (/think, flame). Banks = Bank coverage, Process, Spreadsheet (+ /bank, /person). `PageHeader`
  reads the icon + category from navData, so every page has the record-style header.
- **Themes:** `crm` = Light (white header and sidebar), new `dark` (all navy; `.text-brass-strong` / `.bg-navy`
  overrides at the end of globals.css, check:contrast checks those pairs for dark). Header sun / moon =
  `ThemePicker.tsx#toggleDark`; theme ids must be `\w+` (check:contrast's regex).
- **Menus** (`ui.tsx#Menu`) render in a portal with fixed position (flip up near the bottom, close on scroll): a ⋯ on a
  Process card was clipped by the board's sideways scroll.
- **Process boards:** `coverage.processCycle[key]` = a summer year (only that board) or "both"; card ⋯ → "Move to the
  Summer X board" / "Also show on…" / "Board: back to automatic" / "Edit bank…" (`useBankViews#onBoard`, `setBoard`).
- **Firms are records:** `coverage.firms[key]` (`lib/firmProfile.ts`: name override applied in `buildCoverage`, website,
  careersUrl, about, hq, founded, employees, notes, source). Bank page: Edit (`components/FirmEditor.tsx`: also tier,
  kind, specialty, offices = `OfficeFactsTable` shared with Corrections, hide), About card, Website / Job portal in the
  highlights. First visit fills About from `api/firms/info` (Wikipedia search → REST summary → Wikidata P856 website,
  P159 HQ, P571 founded, P1128 employees; only the firm name is sent; privacy §3 lists it). Job portal =
  yours → a Find-jobs board for that firm → the board of a tracked job → a Google search link (never a guessed URL).
- **Warm follow-ups → Everyone** (`thinkAbout.ts#standing`): everyone who replied / met you / referred you and why
  they are or aren't on the list. `todoFor` now treats a chat with no email reply as engagement (Rohan Desai at BMO:
  chat set up outside email, thanked, then nothing tracked him).
- **Invites:** person page → Send invite (`Scheduling.tsx#CallInvite`, browser / server token). Phone:
  `lib/server/invite.ts#createInvite` (needs Connect Google's calendar.events) used by the MCP tools `find_person` +
  `send_calendar_invite` (Claude app: "invite Rohan Tuesday 3pm") and by Twilio texts: "invite Rohan Desai tue 3pm"
  → Coverage replies who / when → "yes" sends (pending ask `invq:<id>`, 10 min). Parser + person match:
  `lib/inviteCommand.ts`, covered by `check:scheduling`.

## 9 PM text, firms, transcripts (2026-10-19)

- **The WhatsApp text is 9 PM Mon–Thu** (replaced the 9am one; `digestFormat.ts#TEXT_DAYS/TEXT_HOUR/nextTextDay`). It lists what's
  due by the end of the *next* text night (Thu covers Fri–Mon), so emails get scheduled the night before, never "day of".
  `reminders.ts#nightPlan` (pushed to the server as `digests`) = `relationshipItem` per person (thank-you for a call/logged chat today,
  thank-you still owed ≤14 days, reply owed when `lastHeardAt > lastEmailedAt`, check-in 7 days after your last email until
  `referral` is set or status done) + follow-ups. The server (`api/server/tick`) adds today's **Google Calendar** events
  (`google.ts#eventsOn`, optional scope `calendar.events.readonly` asked with Gmail; `account.google.calendar`), matched by
  `calendarMatch.ts#matchEvent` against `account.people` (attendee email → full name → unique first name; unmatched chat-like titles
  kept), and ends with the "update the tracker" line when there were calls. Old connections lack the scope: AutoSend shows "Reconnect".
  `npm run check:night` covers it. Gmail sync now records `lastEmailedAt` / `lastHeardAt` (replies after the first reply included).
- **Calendar page + after-call links (owner, 2026-10-20):** `/calendar` (Prep & reminders, first) lists coffee chats + info
  sessions (3 weeks back, ~6 ahead). "Sync Google Calendar" (also on open, ≤ every 5 min) = `components/CalendarActions.ts#syncCalendar`
  → `api/server/calendar` (all events, nothing stored) + `loadCalendarSessions`. `lib/calendarDay.ts#chatsIn`: a chat = the
  dashboard's own invite (`call.eventId`), a contact as attendee, or a chat-like title with ≤3 guests (name match only then);
  `callPatches` sets `contact.call` (next upcoming, else latest) and status up to call_scheduled, so the text and Follow-ups see
  it. Rows: Prep before; after = "Log how it went" (`/log?log=<id>&kind=coffee_chat&date=YYYY-MM-DD` opens the pre-filled form)
  + LinkedIn (profile, else a name + bank search). **Guest list wins over names (owner, 2026-10-20):** an event with guests only
  matches a contact whose email is a guest or who has no email on file (`calendarMatch.ts#couldBeWith`, also applied to
  events already on a contact). "Coffee w/ James" sent to a friend's Gmail had matched James Nichols by first name and
  kept matching via `call.eventId`; `calendarDay.ts#wrongCalls` removes such calls on the next sync (status back to what
  the emails say, unless a chat is logged) with a history note. The evening text adds `digestFormat.ts#afterCallLines` per person talked to
  today (log link + LinkedIn), skipped once that day's chat is logged (`CalPerson.loggedAt`); **Fri–Sun it goes out only when
  there were calls** (no follow-ups section). **No automatic LinkedIn connection requests:** LinkedIn has no API for it and
  automating it breaks its terms (same decision as scraping); the text links the profile for a one-tap Connect.
- **Follow-up spacing when scheduling:** `followups.ts#earliestSend` (last email + first/nextAfterDays) is passed as `notBefore` to
  `planSends` / `planBatch`, so a follow-up is never queued early (Will Yi's #2 was queued Tue, 5 days after #1). `planSends` records
  why someone isn't on the first open day (`why`, kept as `serverSend.why`). Follow-ups → Scheduled shows a "too soon" badge and "Move too-early sends" (`serverSync.ts#fixEarlySends`).
- **Spacing counts calendar days (owner, 2026-10-20):** "N days after" = any slot on that day in the recipient's zone
  (`sendWindow.ts#tooSoon`). It was to the minute, so Joseph Nichols (first email Thu 10/15, late morning) was queued for
  Tue 10/27. `serverSync.ts#lateSends` / `moveLateSends` = Follow-ups banner for queued follow-ups past the 6-8 day range.
- **Random days and minutes, no cap (owner, 2026-10-20, for reply data):** `planSends` gives each follow-up a random allowed
  day 6, 7 or 8 days after the last email (`earliestSend` = setting − `FOLLOW_UP_SPREAD`; never sooner than 6; past the range
  only if no send day falls in it) and each first email a random one of the next 3 send days (Tue/Wed/Thu). The minute is
  random in the window, never a multiple of 5 (round times look scheduled), ≥3 min from other sends in that zone/day; no
  per-day cap (the old 6-min grid + 20 cap is gone). `why` says the gap ("Wed, 6 days after your last email"). Server-sent
  follow-ups record `contact.followUpLog {step, at, gapDays}`; the lab's "Follow-up gap" / "Follow-up day" dimensions read it
  (`segments.ts`; Gmail Schedule-send follow-ups aren't logged). `check:outreach` + `check:night` cover it.
- **Date bug (Michael Bender):** a save re-imports the file from disk when OneDrive/Excel touched it; a Contacted cell saved before a
  follow-up ("10/1/2026") replaced the follow-up's `lastTouchAt`, so follow-up #2 was timed from the first email. Merges now take
  `util.ts#latestIso` (store import + workbook dedupe): the last touch never moves back.
- **/firms** (`lib/firmScore.ts`): per `canonBank` stats and a 0–100 score (replies 35, smoothed toward the overall rate; calls 25;
  referrals 25; avg chat grade 15) + your stars/notes in `coverage.ratings`.
- **Transcripts** (`components/ChatGrades.tsx` on /prep, `api/prep/grade`): upload .txt/.vtt/.srt/.md/.docx or paste → AI rubric grade,
  improvements, the banker's commitments, thank-you points; saved as `contact.chats[]`. "They referred me" sets `contact.referral`.
- **Grader rubric (owner, 2026-10-20):** 7 weighted areas with 5/3/1 anchors (`grade/route.ts#AREAS`: Connection & energy 25,
  Personal rapport 20, Listening 15, Questions & prep 15, Opening 10, Asks 10, Close 5); the overall score + letter are computed
  server-side from them (`lib/gradeRubric.ts`; all 3s = 71 C-, all 4s = 84 B), not by the model. **Admin:** Settings → Backup →
  Admin mode adds Activity log ⋯ → Grading rubric (`components/RubricEditor.tsx`: areas, weights, anchors → `settings.prep.rubric`,
  sent as `rubric`, `cleanRubric` falls back to `DEFAULT_RUBRIC`). Admin mode is a view switch, not a lock (no logins). Tone: transcripts (Granola, Zoom) drop laughter, so the
  grader reads cues (haha / [laughter], long stories, running over) and trusts `ChatLog.feel` ("How it felt", typed on /log and
  /prep); no signal = 3, never a penalty. `toneRead` explains it. Advice the banker gave goes to `theirAdvice`, never into
  `improvements` (they used to just echo it). **Your rules beat the rubric:** `settings.prep.gradingRules` (default
  `defaults.ts#DEFAULT_GRADING_RULES`: long personal chats are a strength, never cap them) are sent with every grade;
  "Disagree" on any rubric line / improvement (`components/GradingRules.tsx`) adds one; /log ⋯ → Grading rules edits them.
  This is the first step of the owner's idea of human feedback steering the grader; info sessions aren't graded yet.
- **Bank brief** (`components/BankBrief.tsx` on /prep, for the selected contact's bank or any bank typed in its picker; `api/prep/bank`):
  webSearch (≤6 queries: per sub-vertical, the sector, the bank's culture/program) → AI returns ≤6 recent deals the bank advised on in
  `settings.prep.interests` (sector → sub-verticals; default Tech → Software, Internet, Vertical software; edited in Settings → Profile
  and inline on /prep via `components/PrepInterests.tsx`) plus a 3–5 bullet + ~60-word "Why <Bank>". Each deal cites a result number;
  deals whose number isn't a real result are dropped server-side. "Why" is grounded in `BankBrief.tsx#bankNotes` (firm notes,
  BankMeta notes, contacts' comment / call notes / chat notes / grade summary + thank-you points), bullets marked `fromNotes` with who;
  no notes = flagged generic. No Serper/Brave key = 400 pointing to Settings → Data. Cached in `coverage.bankBriefs[canonBank]`
  (`BankBrief` type in coverage.ts) until Refresh; an amber badge shows when the interests changed since.

## Info sessions (server side, 2026-10-19)

- Pure helpers in `lib/infoSessions.ts` (title match/parse, `reminderDue`, `followUpTiming`, `CalendarSession`, `CaptureItem`).
  `google.ts#listEvents` (timed + all-day, cancelled/declined dropped, paginated) → `infoSessionsBetween` (title filter,
  `plainText` description ≤600, `meetingLink`) and `currentSession` (ongoing, else latest ended, optional hours limit).
- **Routes:** `server/infosessions` (authAccount, {from,to} ≤240 days → {calendar, sessions}; no Calendar scope = calendar:false);
  `server/capture/link` (authAccount, {rotate?} → {url: /capture#k=<id>.<captureToken>}); `server/capture` (authCapture,
  {text?, image? data:image/jpeg|png ≤2.5 MB, sessionId?}); `server/capture/sessions` (authCapture → −7d..+2d, {defaultId});
  `server/inbox` (authAccount, {ack?} → {items ≤30 and ≤~3.5 MB of images, oldest first, more}: Vercel caps responses at 4.5 MB, so
  the browser loops while `more`); `capture-share` (+ `/cookie`); `server/twilio/setup` ({sid,token,number,myPhone} | {remove} |
  {check}); `server/twilio/inbound` (signature-checked webhook, rate-limit exempt).
- **Capture token:** `account.capture = {hash, sealed}` (`accounts.ts#ensureCaptureToken/captureUrl/captureAccount/authCapture`).
  It only adds inbox items and lists sessions. Inbox = hash `inbox:<id>` + `capimg:<id>:<item>` (14-day TTL, max 200 items).
  `deleteAccount` removes them and `twnum:<number>`.
- **Phone page `/capture`** (PUBLIC_PATHS; a fixed full-screen overlay over Shell, no store): `#k=` → localStorage + cleared from
  the URL, sets the HttpOnly `coverage_capture` cookie (Path=/api/capture-share) for the manifest `share_target`, which has no
  service worker to add a header. Images are downscaled in the browser (≤1600 px JPEG q0.8) and sent one item each. The share route
  can't downscale (no sharp): >2.5 MB → a friendly page pointing to the capture page. Vercel's 4.5 MB request cap applies.
- **Twilio:** setup checks creds + number (IncomingPhoneNumbers), sets its SmsUrl to `/api/server/twilio/inbound`, stores sid/token
  sealed and `twnum:<E.164>` → account. Inbound: `To` lookup, AccountSid + X-Twilio-Signature (verified against Twilio's doc
  example), only `From === myPhone`, images ≤3 MB (not Twilio's 5: the inbox response cap), Body as a text item, session = ongoing
  or ended ≤6 h; replies with TwiML.
- **Tick:** every account with WhatsApp + `google.calendar` gets info-session texts on every hourly tick (any day): now±3h, timed
  only, `reminderDue`; claim `isr:<id>:<event>:<kind>` (NX, 3 days), deleted on a failed send. "after" links the capture page and
  `/info-sessions?id=<eventId>` (Mon–Thu "tonight", Fri–Sun "tonight or next week?"). CallMeBot is `lib/server/whatsapp.ts#sendWhatsApp`
  (the 9 PM text uses it too). AutoSend's "Info sessions" block: capture link (Copy / Text it to my WhatsApp / Rotate) + Twilio form.

## Info sessions (dashboard, 2026-10-19)

- **/info-sessions** (`app/info-sessions/page.tsx`; logic in `components/InfoSessionActions.tsx`, detail panel in
  `components/InfoSessionDetail.tsx`). Sessions live in `state.infoSessions` (`InfoSession`; calendar fields refresh via
  `upsertInfoSessions`, your fields stay). On open (with automatic sending connected) it reads 180 days back / 60 ahead from
  `api/server/infosessions` (via `serverSync.ts#serverCall`); all-day events come as "YYYY-MM-DD" with Google's exclusive end and
  are stored as local midnight → end of the last day (`allDayRange`), shown "time TBD". Not connected / no calendar scope → a banner
  pointing to Follow-ups → Reminders; "Add session" (id `man_…`) works without it. `?id=<session>` opens + scrolls to one.
  "Club" = firm not in `knownBanks` (starter list, workbook targets, coverage.added, contact banks, BANK_DOMAINS, by canonBank).
- **Phone captures:** `pullCaptures` (on open, every 2 min while visible, "Check phone captures"; single-flight) calls
  `api/server/inbox` with `ack` = the previous batch while `more`, reads each item with `api/infosessions/extract` (AI; the image is a
  `file` part with an image/* `mediaType`; emails kept only if literally written; no AI + text = one name per line, `namesFromText`),
  and adds the people to the session's `pending` (deduped by name, `captureIds`). Session = `item.sessionId`, else the latest session
  that started before the item and ended ≤ 12 h before it, else the "Unsorted captures" box (IndexedDB `infosessions:unsorted`, this
  browser), where you pick the session. Items are acked once stored.
- **Confirm** (`confirmPerson` / `confirmAll`): `addManualContact(…, toSheet=true)` with bank = person's firm || session firm,
  comment "Met at <title without (note)> M/D — note", `metAt` [{sessionId, at: start}]. A duplicate (same rules as addManualContact)
  is linked instead (metAt appended, comment line added). "Find emails" = `actions.ts#enrichContacts`.
- **Thank-yous** (`draftThankYous`): template `defaults.ts#INFO_SESSION_TEMPLATE` (`tpl_infosession`, added to your templates on
  first use, not a starter), `[[AI: …]]` slot removed when there's no note, AI fill via `api/draft`, `withSignature`, resume attached,
  `upsertDraft`, status drafted, `draftMeta.baseId = ""` (stays out of base A/B results). Only people never emailed with a verified
  address; VP+ without a tie skipped. With automatic sending (and sendMode ≠ gmail): tonight = `serverSend` now + 5 min, +3 min each
  (ignores the send window); next week = `planSends` with `notBefore` next Monday. Mon–Thu sessions show "Send tonight"; Fri–Sun
  (`followUpTiming` "choose") show "Send tonight" / "Next week", stored in `session.followUp`. Without it, drafts wait in Gmail.
- **Paste LinkedIn** (panel → People, `InfoSessionDetail#PasteLinkedIn`): their whole profile page (Ctrl+A, Ctrl+C) + "I
  especially liked your perspective on…" + optional URL → `readLinkedIn` (`api/infosessions/extract` with `profile`: name,
  current title/firm, location, school; no AI = first name-like line) → `addFromLinkedIn` confirms them straight into the
  tracker (no review), keeps the paste as `contact.profile`, then looks up their email. **Thank-you wording = the owner's
  (2026-10-20)**: `{{session}}` (`sessionName`: a bare "<Firm> Info Session" becomes "<Firm> Investment Banking Info Session")
  and `{{session_when}}` (`sessionWhenWord`, as of the send day: today / yesterday / on Monday / last week); the perspective
  clause is an AI slot rephrasing the note, inserted as typed without AI, removed with no note. Saved copies still on
  `INFO_SESSION_BODY_V1` are upgraded by `ensureTemplate`.
- **Adding by hand (owner, 2026-10-27):** panel → People: "Add person" (`InfoSessionDetail#AddPersonForm`: name, title,
  firm, email, LinkedIn, what they said → `addPersonNow`, straight into the tracker + email lookup), Paste LinkedIn,
  "Paste a list", photo. Typed text that isn't about one person is never dropped: the extract route returns `notes`
  and `namesFromText` (no AI) sends lines that don't start with a name (`looksLikeName`) there; both go to
  `appendSessionNotes` (also for phone captures). Each person row expands to edit "what they said" =
  `noteFor` / `setNoteFor` (only their "Met at … M/D — note" part of the Comment), which the thank-you uses.
- **9 PM text:** `reminders.ts#relationshipItem` labels anyone met at a session that day, still new/drafted, nothing sent or queued,
  `LABELS.infoSession` ("Info session thank-you", ranked right after call thank-yous). `check:night` covers both cases.

## Email formatting & signature (`src/lib/emailFormat.ts`)

- Drafts are multipart/alternative. The HTML part is Gmail-native (`<div>` per line, `<div><br></div>` between paragraphs); text/plain alone
  gets hard-wrapped by Gmail at ~78 chars. `normalizeBody` removes indents and doubled blank lines, and glues the sign-off to the name
  (only when the next line looks like a name).
- **Every email ends** `Sincerely,` / `Nathan` / blank line / signature block (`Nathan Gong`, `UCLA Class of 2029`, `*major*` (italic),
  `phone | [LinkedIn](url) | email`) (owner, 2026-10-14). Sign-offs: first emails "Sincerely,", follow-up #1 "Regards,", #2 "Kind regards,"
  (`emailFormat.ts#signOffFor`). Templates and bases end `<sign-off>
{{my_first_name}}`; `withSignature` adds the blank line and
  `signatureBlock` (full name + `signatureLine`). It rebuilds whatever follows the sign-off only when that's a name or signature lines
  (older drafts, AI output), so a P.S. is left alone, and it's idempotent. Drafts runs it again after the AI fill step and when creating
  Gmail drafts. `signOffIssues` flags a missing first-name line / blank line / google redirect: drafts table badge, draft editor
  ("Fix sign-off"), TemplateEditor, `check:outreach` (every default template + base) and `check:templates`. Store v10 migrates saved
  templates/bases (`templateSignOff`). Sent mail is never rewritten.
- `[label](url)` and `*italic*` are the markup the app understands: `<a>` / `<i>` in HTML, "label: url" / bare text in plain text.
  Emails and bare URLs are auto-linked (blue in Gmail). In a custom signature the bare word "LinkedIn" is linked to the profile URL,
  and the full name is put on top unless it already starts with it.
  Phone numbers are deliberately NOT links: `unlinkPhones` puts `&zwnj;` between digit groups to defeat Gmail/Apple data detectors.
  The HTML wrapper gets `font-family` from `settings.emailStyle.font` (`EMAIL_FONTS`, Gmail's own stacks; default Garamond).
- **Signature logo** (Settings → Email → Writing, `components/SignatureLogo.tsx`): PNG/JPG/GIF ≤ 1 MB in `blob:logo`, meta
  (`name`, `width` 40–300, optional https `link`) in `settings.emailStyle.logo`. `upsertDraft` adds it to every Gmail draft
  (`logo: undefined` = saved one, via `setSignatureLogoSource`, registered in Shell so gmail.ts stays store-free for scripts):
  `buildMime` wraps the HTML in multipart/related with the image as `cid:signature-logo@coverage`, placed right under the
  signature's last line (`logoLineIndex`, so before a P.S.). A body without the signature (scheduling reply without one) gets no
  logo. Plain text is unchanged. Not a remote URL: it shows even when images from the web are blocked.

## AI model chain (`lib/keys.ts#modelChain`, `lib/server/ai.ts#withAi`)

- `x-ai` = `{chain: [{provider, model, keys[], ids[], baseURL}]}` (primary first). The server tries each model's keys, and on rate/quota/
  missing-model errors (`shouldTryNextModel`) moves to the next model. SDK retries are off (`maxRetries: 0`) except on the last option, so
  an exhausted model costs one round trip. `aiJson` sets an `x-ai-fallback` response header, which `callApi`
  turns into an `ai-fallback` window event, and Shell toasts it once per model.
- **Rotation (`withAi` + `classifyAiError`):** daily / rate / bad key → next key of the same model; busy (503, "high demand",
  overloaded, network) → rest that model on every key for 2 min and go to the next model. Any other provider error (unknown model, 400s
  like Gemma's "JSON mode is not enabled", unparseable output) → next model. Only our own `HttpError`s and aborts stop early: a
  "fatal" stop on a provider 400 once surfaced as a 500 on /api/draft. Auto backups exclude gemma/learnlm/aqa (no JSON mode or system
  instructions on the Gemini API). Every attempt is logged as `[ai] <route> <provider/model> key i/n → kind status: msg` (Vercel function
  logs), and error responses carry `attempts[]`, which `api.ts#reportFailure` prints as a console table with the `x-vercel-id`. Anything
  logged or returned goes through `redact()` so keys never appear. `unwrap` digs the provider error out of AI SDK RetryError/cause. The
  server reports skips in `x-ai-skipped` ([{model, reason}]), and Shell toasts "X busy (high demand). Answered by Y instead." If everything
  fails, the error lists every model and why. The key test in Settings treats busy/quota as "valid, resting" so backups can still be added.
- **Quota cooldowns:** on a 429/quota error, `cooldownUntil` picks when to retry that model+key (Gemini "PerDay" → next midnight PT, else the
  "retry in Ns" hint). The server echoes vault key ids (never keys) in `x-ai-exhausted` (also on errors, via `aiErrorResponse`). `callApi` stores
  them in `state.aiCooldowns`, and `keys.ts#aiHeader` leaves resting model+keys out of the chain (the full chain if everything is resting).
  Settings shows "out of quota · back 12:00 AM" badges and a reset link.
- `settings.ai.fallbacks` undefined = automatic (`autoFallbacks`: up to 5 other text models from the same provider, since Gemini quotas
  are per model, then each other provider's default). "Customize" in Settings freezes it into an editable, tested list.

## Saving to the local .xlsx (`src/lib/files.ts`, `actions.ts#saveWorkbook`)

- The File System Access API (Chrome/Edge) keeps a handle in IndexedDB. After a reload, `ensureWritePermission` re-prompts.
- `readHandle` retries `NotReadableError` ("state cached in an interface object … changed since it was read from disk"),
  which OneDrive or Excel cause by touching the file mid-read. `friendlyFileError` maps DOMExceptions to fixes (close Excel, "Always keep on this device").
- Before an in-place save, if `file.lastModified` differs from `workbook.lastModified`, the disk version is re-imported as the new
  baseline (manual cell edits are kept) and dashboard patches are re-applied, so edits made in Excel aren't clobbered.

## Templates (`src/lib/template.ts`, `src/lib/templateImport.ts`, `src/lib/defaults.ts`)

- Placeholders `{{…}}` (list in `PLACEHOLDERS`). **Empty values are left visible** so the AI or the user fills them; `a/an {{x}}` gets the right
  article. `[[AI: instruction]]` slots are written per contact by `api/draft` (fill mode). Follow-ups use `step` (1, 2) via `followUpTemplate`.
- `DEFAULT_TEMPLATES` = 14 templates adapted verbatim from the owner's "Follow up Templates.docx", with sender details turned into `{{my_*}}`
  (profile fields: pitch, club, schoolNickname, schoolCity). Existing users get them via Drafts → "Add N starter templates".
- Import: `docxToBlocks` (jszip + regex over `word/document.xml`; Google Docs tabs export as `Title` paragraphs, and all-bold lines are sub-sections)
  → `parseTemplateBlocks` (greeting line = email start, the line above = subject, ALL-CAPS blanks → placeholders, NAME resolved by position,
  unknown caps → flagged `[[AI: …]]`) → optional `api/templates/organize` AI pass, whose edits are **discarded unless `sameWording` holds** →
  review modal (`components/TemplateImport.tsx`) → upsert by template name. Google Doc links: `api/templates/gdoc` (docs.google.com only).

## Email lab (`app/lab`, `lib/experiments.ts`, `api/templates/generate`)

- **Layout:** `/lab` = Setup (experiments, shared wording, generator) and `/lab?view=results` = Results (experiment tables, "What works
  for whom" explorer, wording/template results, sent-email tagging).
- **Segments & send time (`lib/segments.ts`):** `crossTab(contacts, dimension, segment)` over sent emails. Dimensions: font, send time
  (buckets in the recipient's time zone by region: NY Eastern, Chicago Central, SF/LA Pacific), day, hook, template, wording, each
  experiment. Segments: bank type (`tierIndex`: workbook targets → coverage.added → STARTER_TARGETS; the owner's 106 contacts all resolve),
  team, location. Past emails are auto-tagged where derivable: send time from `sentAt`, template/hook/wording from `draftMeta` or the
  draft text.
- **Time experiments** (`kind: "time"`, arms = hour windows) tag emails by when they actually went out (`experimentArmOf`), so emails
  sent before the experiment count too. A planned window is still assigned per Gmail draft and shown on /drafts ("send 7–9am their time").
- **Tagging sent emails** (`components/LabResults.tsx#SentEmails`): "Auto-tag fonts from Gmail" (`gmailSync.ts#autoTagFontsFromGmail` →
  `gmail.ts#detectSentFont` reads the first sent message's HTML `font-family`; Gmail stores quotes as `&quot;`; no font-family = Gmail
  default sans). Manual font / experiment-arm tags per row or in bulk. `trial.fontSource` = draft | gmail | manual.
- **Experiments (top of the lab, `components/SelfExperiments.tsx`):** `settings.experiments` (font or custom arms, `alternate` = least-used
  arm per draft, `wave` = `currentArm` until switched). `assignTrial` runs when a Gmail draft is made (drafts page bulk + editor), sets
  `contact.trial {font, arms}` and picks the font. It's kept on later updates, and follow-ups reuse `trial.font`. Results come from
  `experimentArms` / `resultsByFont`. "Use X from now on" sets `settings.emailStyle.font` and ends the test. In the UI the "base" is called
  "Shared wording" (versions); the code still says base.
- **Hooks (`lib/hooks.ts`, `components/Hooks.tsx`):** `{{my_pitch}}` = `hookFor(contact)`: the per-contact `hookId`, else the first hook whose
  team words match `contact.team`, else the fallback (Generic, empty). An empty hook removes the sentence cleanly (`fillPlaceholders`).
  Defaults: Tech (the owner's sentence), Energy (empty, the owner will write it), Generic. Store v7 turns `profile.pitch` into the Tech
  hook. Drafts has a Team · hook column; `draftMeta.hookId` records which hook a draft used.

- **Base** (`settings.emailBases`, `EmailBase`): opener / intro / ask / close shared by every first email via `{{base_opener}}`
  `{{base_intro}}` `{{base_ask}}` `{{base_close}}`, expanded first by `template.ts#expandBase` (empty piece = removed). `ORIGINAL_BASE` =
  the owner's wording (the control). `CONCISE_BASE` = a ~90-word challenger (15-min ask, time window, no "I know you value your time").
  Starter templates use the placeholders; `applyBaseToTemplates` converts older ones by whitespace-flexible match of the original text.
- **A/B:** with 2+ active bases, `drafts` gives each new draft the least-used base (`pickBase`). Templates sharing `variantGroup` rotate the
  same way (`pickVariant`; "Make an A/B variant" in TemplateEditor). Each draft records `contact.draftMeta {templateId, baseId}`.
  Results: reply rate (replied ÷ sent) per arm with a Wilson 95% range, and `verdict` refuses to call a winner below 30 sends per arm or
  at p ≥ 0.05 (two-proportion z-test).
- **Required facts / exact wording:** `Template.requires` (`their_school`, `position`) makes drafting stop and ask (NeedsModal on
  /drafts, pre-filled by `template.ts#guessSchool` from the captured profile's Education section or notes). The AI fill step used to "remove
  leftover placeholders gracefully", which rewrote the non-target template into something else. `Template.lockBase` keeps the Original
  base even during a base A/B test. The non-target starter has both and renders the owner's template word for word; store v6 migration
  applies them to any non-target copy and resets one that lost `{{their_school}}`.
- **Generator:** an angle → AI writes subject + hook + whenToUse on top of the active base (1–3 versions; several can be saved as one A/B
  group), saved as `experimental` templates.

## Coffee chat prep (`app/prep`, `app/api/prep`)

- Pick a contact (replied/call-scheduled first) → "Prep me" sends the record, their LinkedIn profile text (`contact.profile`), the
  owner's profile, their last draft, and optionally web results (`lib/server/search.ts#webSearch`, Serper→Brave, `-site:linkedin.com`)
  to the AI. It returns `CoffeePrep`: brief, career path, common ground, a 30-second intro, and 3–5 tailored questions, saved on the contact
  with tick-off state and call notes. General questions are `settings.prep.generalQuestions` (editable on the page, defaults in `defaults.ts`).
- **Profile source = the user's own view only.** The bookmarklet on a single `/in/` page opens `/prep#li=` (search pages still go to
  `/find`, and old bookmarks that send a profile to /find are forwarded). A paste box is the other option. The owner asked to automate a
  backup LinkedIn account. That was declined: logged-in automation is against LinkedIn's terms and gets accounts banned, and the official
  API doesn't expose other members' profiles.

## Finding people (`app/api/prospect/search`, `src/lib/linkedinCapture.ts`)

- **Serper free plan = 10 results per search.** `num` > 10 returns 404 "not available for free accounts"; `serperSearch`
  then asks for 10 a page (`page` 2, 3…, one credit each) and remembers that key (per server instance).
- Web search: `webSearch` tries the Serper keys, then falls back to Brave (`x-brave-keys`; free plan = 1 req/s, so queries run sequentially).
  Brave reports a bad key as **422 SUBSCRIPTION_TOKEN_INVALID**, which is mapped to 401 so key fallback works. Keep default queries ≤ ~30 words
  (`queryWordCount`), since Google truncates at 32. Store v3 migration swaps the old too-long defaults if untouched (`LEGACY_QUERIES_V1`).
- **LinkedIn policy decision:** no server-side or automated LinkedIn scraping (ToS §8.2 + account-ban risk from datacenter IPs). The owner
  asked for scraping; the agreed alternative is the user-clicked bookmarklet (`bookmarkletHref`), which reads only the current LinkedIn page's
  DOM and opens `/find#li=<json>`. `parseCapture` treats the payload as untrusted (caps sizes, sanitizes the slug). The bank comes from
  `guessBank` over known banks, else the AI filter's `employer`. React blocks `javascript:` hrefs in JSX, so the href is set via ref.
  The LinkedIn DOM changes often: the script keys on `a[href*="/in/"]` + nearest `li`, not on class names.

## Browser extension (`extension/`, owner, 2026-10-21)

- One MV3 extension for Chrome + Edge, plain JS (no build). Part 1 = LinkedIn → Coverage: the popup injects
  `sites/linkedin.js#captureLinkedIn` (same logic as the bookmarklet; keep them in step) via `chrome.scripting` with
  `activeTab` only (no host permissions), then opens `<dashboard>/prep|find#li=…`. Dashboard address in `settings.js`
  (https, or http://localhost). `npm run pack:extension` renders icons + checks the manifest + zips to `dist/` (git-ignored).
  `extension/README.md` = load unpacked, how it works, Chrome Web Store / Edge Add-ons steps and paste-ready answers.
  Verified loading in headless Edge 155 (popup + options render, no errors); not yet tried on a live LinkedIn page.
  Next parts: Granola note → Activity log, application autofill (user submits).
- **Agent test bench (owner, 2026-10-21, experimental):** popup → "Agent test bench" opens the side panel
  (`agent/panel.*`): pick a provider/model (own key, `agent/llm.js`), a task, Text or Screenshot mode; `agent/agent.js`
  loops observe (`page.js#observePage`, numbered elements + visible text) → one JSON action → act, logging tokens/time per
  step; results table compares models (finished %, your ✓/✗, steps, tokens, cost from prices you type). It **always** asks
  before submit/apply/send/connect/buy clicks (no switch, owner's call). LinkedIn is blocked unless "Allow LinkedIn" is ticked
  (owner accepted the ban risk). Needs the optional `<all_urls>` permission (asked in the panel). Practice target:
  `/agent-practice` (public, noindex, nothing sent; two steps, custom dropdown, checkbox → confirmation number).
  Side panels can't use `confirm()`: inline warnings / two-click buttons instead. Not yet run end to end with a real key.
  Before a store upload, decide whether the agent ships (all-sites access = stricter review); privacy page §7 doesn't cover it yet.
- **Chrome Web Store v1.0.0 (owner, 2026-10-23): no agent.** `npm run pack:extension` = the store build (strips `agent/`,
  `sidePanel`, optional `<all_urls>` and the popup button between `<!-- agent:start/end -->`; fails if any remain →
  activeTab + scripting + storage only); `-- --with-agent` = the full build for testing. Listing pages on the site:
  `/extension` (overview, install, permissions, FAQ), `/extension/privacy` (the listing's privacy URL; keep in step
  with the manifest), `/extension/support` (help, contact, "What's new"): `app/extension/layout.tsx` with
  LandingNav + `ExtensionTabs` + `LandingFooter`, public and bare in Shell. `SITE.extension.chromeUrl` (empty until
  approved) switches the install buttons from load-unpacked steps to "Add to Chrome". `npm run assets:extension`
  renders `dist/store/` screenshot 1280×800 + promo tile 440×280 with headless Chrome against a running build
  (Consent shows no banner when `navigator.webdriver`). Store steps + paste-ready answers: extension/README.md.

## Applications + autofill, LinkedIn auto-add (owner, 2026-10-24)

- **/applications** (own nav group; tabs Jobs | My info | Writing | Resumes; `state.apply: ApplyState`, types and pure
  logic in `lib/apply.ts`, `npm run check:apply`). Jobs = tracked applications (link, company guessed from the ATS URL,
  status, deadline, resume version, networking at that firm by canonBank, AI answers kept per job; the workbook's
  applications tab is listed with "Track here"). My info = the autofill profile incl. address, work authorization and
  voluntary self-identification ("" = leave for me, "decline" = the form's prefer-not option); saved on blur.
  Writing = samples (.docx via `lib/docxText.ts`, .txt/.md, paste) + answer library. Resumes = main (`blob:resume`) +
  versions (`blob:appresume:<id>`). Privacy §1/§4/§7 + /extension/privacy updated, `legalUpdated` 10/24.
- **Autofill flow** (extension 1.1; see extension/README.md part 3): popup → `background.js` → scan → your open
  Coverage tab plans the values (`lib/applyBridge.ts#useExtensionBridge`, mounted in Shell; `planFill` rules first,
  open questions → `api/apply/answer`) → fill → review box. "Autofill" on a job sets `apply.activeJob` so the fill is
  filed under it (AI answers saved, status → In progress); "I submitted it" in the popup marks it Submitted.
  **Prompt-injection / safety rules (don't loosen):** sensitive answers only by rule (`Rule.sensitive`), the AI gets
  education + background + interests + samples + library only; `NEVER_FILL` (password/SSN/bank/card/DOB) in apply.ts
  AND sites/apply.js; hidden/off-screen/clipped fields never scanned; consent boxes, salary left for you; AI output
  limited to asked ids / offered options (server + worker); unknown sites (not a tracked job, not `knownJobSite`)
  need a confirm click; LinkedIn refused; the job page has no channel to the extension; nothing ever clicks a button
  or submits. Fact rules (City, Major…) only apply to short labels that aren't questions ("Please state why…").
- **Bridge:** `content/dashboard.js` runs only on the dashboard origins (manifest `content_scripts`; pack-extension
  fails on anything else). The worker finds the dashboard tab by pinging every tab: only the bridge answers, with its
  origin, which must equal Options' dashboard address (tabs.query by URL needs a permission we don't ask for).
  Requests: `plan`, `submitted`. The page posts `ping`, the bridge answers `hello` → "Extension connected".
- **LinkedIn auto-add** (`lib/autoCapture.ts`): popup "Add to tracker + find email" sets `auto: true` in the `#li=`
  payload. Profile → merge into an existing contact (slug / name + bank) or add (AI screen if a key, else
  guessBank), keep the profile text, enrich (Apollo/Hunter); unknown firm → the usual Add card. Search → needs an AI
  key; adds only `match` + known firm + not senior-skipped, the rest stay on Find people with verdicts. The
  owner asked for an AI that clicks through LinkedIn itself: declined (same reason as the scraping decisions above);
  this is the one-click version.
- **Tested 2026-10-24:** `check:apply` (24 checks); headless Edge 155 with the unpacked extension (CDP, scratch harness
  not kept): worker starts, bridge hello, My info via the UI, resume upload, scan of a mock form on another origin
  (hidden/off-screen traps + password skipped, radio group labelled), unknown-site confirm, plan (profile values,
  resume, SSN / certification / open question left for you), fill (values typed, existing value kept, file attached,
  selects/radios right, nothing submitted, page didn't navigate, input events fired, review box). In Chrome on
  127.0.0.1: profile auto-add + re-send merges, search without AI falls back. **Not yet run:** the AI answer path
  with a real key, a real Workday / Greenhouse form, the popup's own buttons (can't be clicked headless).

## Autofill 1.2: Workday, embedded forms, LinkedIn jobs, PDFs (owner, 2026-10-24)

- **Chrome Web Store listing:** `hjmfcaldipgcjffmcemcljllmlpjlnlp` (`SITE.extension.chromeUrl`). 1.2.0 = the update to
  upload; paste-ready review answers (single purpose, every permission, data categories) in extension/README.md.
- **Widgets:** FieldKind `listbox` (button + list; options read by opening/closing it during scan; filled by clicking
  the option with the planned text, `FillItem.optionLabel`) and `typeahead` (`input[role=combobox]`; profile rules
  only, never the AI; `alts` = other spellings; the page picks the best suggestion or clears it).
- **Multi-page (Workday only, `isMultiPageSite`):** needs the site's optional host permission (`APPLICATION_SITES` in
  extension/sites/apply.js is the source; pack-extension checks the manifest matches it). `background.js#continuePages`
  → `pageState` / `clickNext` (fixed allow/deny words, no AI) → `fillPage` per page; stops at required-but-unanswered,
  AI drafts, site errors, the review page (Review heading, or Submit with no Next), 10 pages. Never submits.
- **Embedded forms:** `scanBest` = executeScript `allFrames` (frames of allowed sites), best frame by field count;
  no access → `FRAME:<url>` → popup offers "Allow Coverage on …" (if an application site) / open it in its own tab.
- **LinkedIn jobs:** popup on `/jobs/view/<id>` or `?currentJobId=` → `captureLinkedInJob` → `/applications#job=` →
  `apply.ts#parseJobCapture` (LinkedIn URL required, http(s) apply link only) → job with `linkedinJobId`,
  `description` (used as the AI's job text) and `applyUrl`. `applyBridge#jobFor` also files a fill under the job you
  clicked Autofill on within 30 min even on another site (LinkedIn → bank's site) and records `applyUrl`.
- **Documents:** `lib/fileText.ts#documentText` (pdf.js 6.4.299 + worker via `new URL(…, import.meta.url)`, .docx,
  .txt, .md). Writing samples accept PDFs; the resume being uploaded is read at fill time and sent to the AI as
  `me.resume` (facts), never stored.
- **Accounts / passwords:** the extension never creates accounts and can't read Chrome's saved passwords (no API).
  Superseded the same day by 1.3's opt-in saved logins (below): the owner pushed back on a flat "no" and asked for
  a user toggle, like Claude's 1Password handoff where the AI never sees the password.
- **Tested 2026-10-24** (headless Edge harness, 43 checks): everything from 1.1 plus a Workday-like page (two custom
  dropdowns read + picked, "UCLA" typeahead → University of California, Los Angeles, decoy Submit never clicked,
  Next pressed by rule, review page detected, nothing pressed there), a generated PDF writing sample read in the
  production build, and a LinkedIn job capture. **Not run:** `continuePages` / `scanBest` through the worker (the
  harness calls the page functions directly; the popup's permission prompts can't be clicked headless), real Workday,
  AI answers with a real key.

## Extension 1.3: Find jobs, Fill selected, saved logins, LinkedIn job search (owner, 2026-10-24)

- **Find jobs** (Applications → top card, `components/JobFinder.tsx`, pure logic `lib/jobFinder.ts`, `npm run check:jobs`):
  `api/jobs/search` (stateless) lists career boards (Workday's public `POST /wday/cxs/<tenant>/<site>/jobs`,
  Greenhouse `boards-api.greenhouse.io/v1/boards/<b>/jobs`, Lever `api.lever.co/v0/postings/<b>`; hosts fixed by zod
  regex = SSRF guard) plus Serper/Brave queries over those systems (`searchQueries`, ≤30 words, banks in 4s). Boards
  are learned from results and tracked jobs (`boardOf` → `apply.finder.boards`). Filters: `isInternship` (+years),
  `isBankingRole` (Citi titles are "Services - Summer Analyst", "Functions - Risk, …": a named non-banking division
  loses), `inUS`. Finds live in `apply.finder.found`, dismissals in `.dismissed`; `freshJobs` hides tracked ones
  (link, LinkedIn id, firm+title). Live-checked: Citi's board returns its 2027 summer analyst postings.
- **Fill selected** (jobs table checkboxes + "Watch it work"): `applyBridge.ts#sendCommand("fillJobs")` → the
  extension (README part 4) → per-job `fillStatus` back into `job.fill` (`FillStatus`: queued / filling / ready /
  needs_you / signin / account / access / error / stopped; `FILL_LABELS`), "Show tab" = `focusJob`. https job links
  only (http just for localhost/127.0.0.1). `plan` takes `jobId` from a batch (no per-page toast).
- **Saved logins** = `extension/vault.js` (opt-in, PIN, AES-GCM, exact origin, never to dashboard/AI/server).
  **LinkedIn job search** = test build only (`--with-agent`), Options toggle requests `https://www.linkedin.com/*`;
  finds come back as `foundJob` (`source: "linkedin"`). Owner accepted the ban risk; the store build can't run it.
- **Recruiters** (`lib/recruiters.ts#isRecruiter`, campus / talent acquisition / university relations titles):
  Applications → "Networking there" shows "Recruiter: …" per firm.
- **Tested 2026-10-24** (headless Edge, scratch harness, 21 checks + the 1.2 suite's 43 again): job page → Apply →
  Apply Manually (Workday ids) → sign-in → "Sign in needed" → you sign in → picks up by itself → page 1 filled →
  Next → review → "Ready to review", Submit never pressed; saved login: encrypted (no plaintext in storage), wrong
  PIN refused, not offered on another origin, signs in once, fills to review; tab group; watch banner + letter-by-
  letter typing + Stop; LinkedIn list reader on a mock page; Find jobs against Citi's real board. **Not run:** a
  real Workday tenant's sign-in, the real LinkedIn Jobs pages, Serper queries with a real key, the Options page's
  permission prompts (headless can't click them).
- **Queued next (owner):** the recruiting orchestrator (Trackr / Superday / Extern / Slack → sheet + Applications →
  calendar + notifications). Plan + brainstorm before building.

## AI job review, Handshake, jobs → Excel, mass-fill text (owner, 2026-10-26; extension 1.4.0)

- Spec: `docs/superpowers/specs/2026-10-25-linkedin-job-review-design.md` (+ the 2026-10-26 addendum). Pure rules in
  `lib/jobReview.ts` (role types with Apply / Maybe / Skip, class years, learned rules, reminder; `judge` = the verdict
  BY CODE from the AI's fields, so a verdict change re-sorts with no AI call), browser runner `lib/jobReviewRun.ts`
  (`reviewPending` single-flight, 6 per call to `api/jobs/review`, `quickReview` skips obvious non-internships / non-US
  for free, `autoAdd` → `JobApplication.addedBy = "ai"`), settings UI `components/JobRules.tsx` (+ `WhyModal`: Remove /
  "Should apply" ask why → `finder.rules.rules`, version bump → "Re-check N"). Reviews live on `FoundJob.review` (synced
  `af:` docs; never re-sent). Owner defaults: everything finance = Apply, S&T = Maybe, quant / wealth / AM = Skip; class
  years from `profile.gradDate` (that class + the one before); year unclear keeps the verdict. Resume: `ApplyResume.classYear`
  (Resumes tab) → `resumeFor` for single-class postings.
- Applications Jobs table: My list (open / applied / all) vs "Added by AI" (Keep / Remove). `apply.batch` + `applyBridge.ts#batchDone`
  = one WhatsApp text when a Fill selected run (≤50) has finished.
- **Excel** (`lib/jobSheet.ts`, `check:jobs`): My list jobs get `sheetRef` (`assignSheetRows`, once) on the applications tab
  (`findAppsTable`: Institution Name + Program headers; owner's `APP ('27)`), same firm+program row → free numbered row → below
  the list. `jobPatches` is merged into `actions.ts#currentPatches` and the sheet view: fills empty cells only; status
  (IN PROCESS / INTERVIEWING / OFFER / REJECTED / WITHDRAWN) only moves forward; a row now holding another firm is left alone.
- **Reminder:** `finder.lastRunAt` (any search button) → `serverSync` `jobRun` → `Account.jobRun` → tick adds
  `digestFormat.ts#jobRunLine` on text nights (link `/applications?find=1` scrolls to Find jobs).
- **Extension 1.4.0 (test build only for both readers):** `background.js#readJobs(site)` = search pages (LinkedIn `&start=`,
  Handshake `?page=`) → new ids (known ids sent by the dashboard are skipped) → each job page, 30/run, 90/day, timed waits.
  `sites/handshake.js` (Options toggle `handshakeAgent`, optional `https://*.joinhandshake.com/*`, stripped from the store
  build). Fill selected on a Handshake URL: `handshakeHandOff` presses "Apply externally" (link → same tab; button → the
  opened tab takes over), Handshake's own Apply → needs_you. **1.5.0:** readers re-keyed on the live sites (LinkedIn
  `componentkey="job-card-component-ref-<id>"` cards + tab-title capture; Handshake `data-hook="job-result-card | <id>"`;
  checked in the owner's Chrome 2026-10-26) and the **AI agent finishes applications** after the rules (`agent/agent.js`
  fill mode + `fillGate`, `background.js#agentFinish`, dashboard `applyBridge.ts#agentBrief`; model + key from the agent
  test bench; store build gets a stub). Not yet run end to end with a real key.
  **1.6–1.7 (owner, 2026-10-26):** applications use `agent.js#runFill` (not the test bench's runAgent): several
  actions per model call, form-only page view (`observePage(…, formOnly)`), screenshot only when stuck, ≥3.5 s between
  calls with backoff (`paced`), one application at a time; `choose` action for dropdowns / typeaheads; `npm run
  check:agent` simulates it. Resume once per form + `apply.ts#chooseResume` (class year / tags), cover letters from
  the Writing sample of kind cover_letter (`lib/coverLetter.ts`, PDF). Handshake popup: Save / Save + fill.
- **Jev (TypeSafe, owner 2026-10-26; `lib/server/jev.ts`):** a judgment model (no text out; choice / noul / score),
  `POST https://api.typesafe.ai/v1/systemone`, model `jev-latest` (not `jev/…`), Bearer key; vault service `jev`
  (Settings → Data, free key test = GET /v1/models); a local `.env` `JEV_API` is used only off Vercel. Uses:
  `api/jobs/review` (Jev first per posting: role type / class / internship / US / known firm; role confidence < 45%
  → the AI model), `api/apply/choose` (option questions in `applyBridge.ts#plan` before the AI model, ≥ 60% kept;
  `pickOption` for the agent when its wording isn't in a dropdown). Live-checked: K1 BD → investment firm roles, Econ
  One → economic consulting, UCLA / 2029 / sponsorship No picked right; "academic level" came back 41% (dropped).
- **1.8.1–1.9.0 (owner, 2026-10-26):** eligibility (18+ / work authorization / sponsorship) answered from My info in
  any wording incl. "I certify…" boxes (`ELIGIBILITY` beats `ATTEST`; negative statements tick on "no"); the agent may
  press a bare "Submit" only on a screener page (`fillGate(target, pageText)`). Greenhouse react-selects: options are
  `[id*="-option-"]` / `__option` (no role) in scan, fill and the agent; a fixed list is read in scanForm (kind
  listbox) and filled by clicking the option; a field a form rebuilt is found again by its label. New rules:
  essential functions → yes, driver's license yes/no (`profile.driversLicense`; the NUMBER stays never-filled),
  education "End date" = graduation (`gradDate` may be a full date; month-only = the 15th), optional "additional
  information" questions left blank. Background fills: up to 4 at once in their own window, `autoDiscardable:false`,
  and page scripts wait through the worker (`cov-sleep`: hidden tabs' own timers drop to ~1/min after 5 min).
- **1.10.0 accounts (owner, 2026-10-26; opt-in "Create accounts for me", test build):** `background.js#makeAccount` on a
  signup page with no saved login: `newPassword()` → `vault.js#saveLogin` FIRST (vault must be on + unlocked) →
  `sites/apply.js#createAccount` (email / name from `applyBridge#accountInfo`, the form's own terms box, Create Account)
  → `accountCreated` → `apply.accounts`. Verify page → `applyBridge#verifyLink` polls Gmail ≤ 2 min only without a popup
  (`gmail.ts#gmailReadableQuietly`), `appEmails.ts#pickVerificationLink` takes only an https link on the same site
  (Workday family) → the tab opens it → back to the job → saved-login sign-in. My info → "Accounts Coverage created":
  Show password = PIN → `lib/vaultCrypto.ts#openVault` in the tab for 30 s.
- **Early graduation (owner, 2026-10-26):** My info `earlyGradDate` (a date you can really finish by). `apply.ts#gradFor`
  picks it for an application when the posting / form asks for years that leave out your usual year but include the
  early one (`gradYearsAsked`: review class years + sentences about graduating); decided once per job (`job.gradAs`,
  sticky), then `planFill` gets that graduation date (window questions "graduating in winter 2027 or summer 2028?" →
  yes, end dates), `chooseResume(…, preferYear)` the resume marked for that class year, the agent brief the same
  date. A switch after a resume already went up adds a "replace the resume" note.
- **1.11.0 real input (owner, 2026-10-26):** live Greenhouse react-selects ignore ALL script-made events (dispatched
  mouse/key/input events and even calling the React props' handlers did nothing; a CDP click opened it). The test build
  has the `debugger` permission (stripped from the store build): page scripts ask the worker for `cov-click` /
  `cov-type` / `cov-key` (`background.js#trustedInput` → `Input.dispatchMouseEvent` / `insertText` / key events, top
  frame, detached when the fill ends), falling back to dispatched events. react-select options are read only from
  `#react-select-<input id>-listbox` (the phone field's intl-tel-input keeps 244 hidden `[role=option]` countries that
  were being read as every dropdown's choices). Workday: a sign-in page with no saved login → `switchToCreateAccount`
  (createAccountLink) when "Create accounts for me" is on. The answer AI drafts hypothetical / opinion questions.
- **1.12.0 general-purpose agent (owner, 2026-10-26):** every agent click / type is real input when the test build
  has the debugger (`page.js#actPage` → `cov-click` / `cov-type`; Enter stays a dispatched key so a form never submits),
  screenshots come from CDP `Page.captureScreenshot` (`runFill({ shot })`, background tabs too, still only when stuck),
  and with a screenshot the model may `click_xy` (image px ÷ dpr → page px; `describePoint` + `fillGate` decide it
  like any click). Cost ≈ 5–6K input tokens per step text-only (+~1–1.5K per screenshot), ~5–15 steps per application.
- **1.13.0 order of work (owner, 2026-10-26: Jev is far cheaper, the agent is the backup):** rules → Jev for option
  questions (`api/apply/choose`, ≥ 60%) and for text fields no rule placed (`applyBridge.ts#factMenu`: Jev gets the
  label + the NAMES of your details, never values; ≥ 70%; live-checked: "Location (City)" → city, "Uni" → school,
  "favorite color" → none, "Referrer's name" → 50% dropped) → the answer model for open questions → the agent only when
  `background.js#needsAgent` (required left, a failed field, an unplaced field that isn't yours to decide, or a
  multi-page site not at review).
- **1.14.0 (owner, 2026-10-26):** Workday (checked live on Wells Fargo's site, not signed in): its buttons are a bare
  `div[data-automation-id="click_filter"][role=button][aria-label=…]` over the visible one, and the header has its own
  "Sign In" (`utilityButtonSignIn`); `signIn` / `createAccount` pick the matching button nearest the password field,
  never in the header, and press with a real click (fallback: `.click()` on whatever is topmost at that point).
  `clickNext` uses real clicks too. scanForm: with < 4 fields, also scans without the aria-hidden filter and keeps the
  clearly bigger result. Popup "Autofill this page" also runs the backup agent. `cov-type` sends long text in 400-char
  pieces (was cut at 500). Schools: `apply.ts#schoolNames` (accept = full name / acronym, search = full, acronym, city,
  first words; strict acceptance in the extension). Cover letters: `applyBridge.ts#coverFor` → `api/apply/cover`
  tailors the template to the posting (checked: names the new firm, drops the old, length 75–135%), saved on
  `job.coverLetter`, shown / downloadable / remakeable in the job's detail (`CoverLetterBox`).
- **1.15.0 (owner, 2026-10-26/27):** a job that waits (sign-in, verify, access) frees its slot and is RESUMED by
  `tabs.onUpdated` when its page loads again (that's the "stopped debugging → next job → re-filling" the owner saw);
  the batch WhatsApp text now fires only after every job has settled 3 min (`applyBridge.ts#batchTimer`). Workday:
  "Autofill with Resume" preferred, and on multi-page sites a page with a resume upload gets it first, waits 9 s for
  the parse, then re-plans (`fillPage({ resumeDone })`). Learned answers: `apply.learned[platformOf(url)][learnKey]`
  from the agent's successful short type/choose actions and Jev / AI option picks; `planFill({ learned })` reuses
  them after the rules, never for `NEVER_LEARN` (demographics, salary, consent…). Agent benchmark: `apply.runs`
  (FillRun: rules / Jev / learned / AI / left counts from plan, start/end from fillStatus, agent model / steps / tokens
  incl. cached / failed actions from `agentRun`, `fixes` typed by the owner) → `components/AgentBenchmark.tsx`
  (per-model table, recent fills, prices, JSON export). Options: Benchmark mode (rotates the test bench's ticked
  models), vision helper (screenshot steps only). Pauses show on the page (`paced(onWait)`).
- **1.16.0:** pacing is per provider lane (`paced(fn, onWait, lane)`), and Options → "Mix models" makes the test
  bench's ticked models take turns step by step within an application (`runFill({ models })`; off in Benchmark
  mode). The vision helper is only used on screenshot steps (stuck / failed); keep Gemini out of the dashboard's AI
  fallbacks (Settings → Data → Customize) to save its free quota for that.
- **1.17.0 keys + vision (owner, 2026-10-27):** the extension imports the dashboard's working AI keys on every bridge
  hello (`background.js#syncAiKeys` ← `applyBridge.ts#aiKeys`: first ok key per provider; a "custom" DashScope key =
  qwen). `llm.js` PROVIDERS has deepseek / qwen / glm slots (default bases: api.deepseek.com/v1,
  dashscope-intl…/compatible-mode/v1, api.z.ai/api/paas/v4; the dashboard's baseURL wins) and retries without JSON mode
  when a model rejects it. `background.js#canSee` decides if the main model gets screenshots (Claude / Gemini /
  GPT-4o-class; Qwen / GLM only VL / V / vision names; never DeepSeek); otherwise only the vision helper does.
  `check:agent` covers each provider's image format, the JSON-mode retry and the vision-helper routing.
- **1.18.0 lighter + Auto mode (owner, 2026-10-28: "slow and extremely memory intensive"; "start applications";
  "auto-creating passwords"; "a mode like dangerously skip permissions"):** `background.js#dashboardTab` caches the
  dashboard tab (memory + `session.dashTab`) and pings all tabs in parallel only on a miss (it pinged every tab in
  turn on every report / plan); `fillWidth` (Options, default 2, was 4); finished multi-page (Workday) tabs get
  `autoDiscardable: true` (single-page forms would lose their values); the post-resume wait polls `pageState.busy`
  (3–12 s, was a fixed 9 s); CDP screenshots `optimizeForSpeed`. `sites/apply.js#startApplication` adds any page's one
  Apply / Apply now / Start application (body over header, never Easy Apply / "with LinkedIn"; links → `href` opened
  in the same tab by `openApplication`); FILL_SYSTEM tells the agent to press Apply on a job page. **Auto mode**
  (`autoMode`, test build Options, asks `<all_urls>`): `reachForm` before the popup's Autofill (saved-login sign-in,
  Create Account, `makeAccount`, Apply) and `continuePages` after it; `autoAccountsOn` true; `vault.js#keepUnlocked`
  keeps the vault key in `local.vaultKeyDevice` (dropped on lock / off / an adopted vault); plans get `auto` →
  `apply.ts#planFill({ autoConsent })` ticks ATTEST checkboxes (never NEVER_FILL); the agent brief gets an AUTO MODE
  paragraph. The final Submit is never pressed in any mode.
- **Dashboard ↔ extension versions (owner, 2026-10-26):** they ship together; `SITE.extension.version` = the extension
  built from the same commit, so bump both in one commit. Applications → `ExtensionNotice` compares the hello's
  version (older → "load the new copy", newer → "reload / deploy still going out"). Reloading the extension orphans
  the bridge already in an open tab (Chrome doesn't re-inject): `content/dashboard.js` posts `stale` → "Reload this tab"
  banner; `sendCommand` maps it (and its timeout) to that advice.

- **Gmail → applications (owner, 2026-10-26):** statuses "submitted" = **Pend. applied**, new `confirmed` = **Off. applied**
  (the firm's "thanks for applying" email arrived). Applications → **Check Gmail** (`lib/appEmailsRun.ts`; also quietly on open
  when Gmail is connected in the tab): `appEmails.ts#applicationQuery` (ATS senders + confirmation / interview subjects, 180 days,
  never sent mail) → new message ids only (`apply.mail.seen`) → `api/apply/emails` (AI: kind / firm / role / summer; rules
  `ruleRead` without a key) → `matchJob` (firm, closest role, same summer) → `statusAfter` (forward only; rejection / offer end it),
  unmatched confirmations add a My list job; each email gets a Gmail label "Applications/Summer 20XX" (or "Year unclear") via
  `gmail.ts#labelMessages` (modify permission, asked on click; automatic runs keep `mail.pendingLabels`). Excel writes IN PROCESS for
  both applied statuses. Not yet run against the owner's real inbox.
- **Automatic since 2026-12-01 (owner: "auto-update banks when I apply… text me right away"):** Shell
  `useApplications` runs the scan 40 s after load and every 15 min while visible (also in background jobs), reading
  Gmail through the Google connection (`gmailReadableQuietly`; it used to need this tab's own Gmail sign-in, so it
  never ran). New applications get a sheet row (`assignSheetRows`, written on the next Save) and
  `lib/appliedRun.ts#noticeApplied` (also on ANY change to `apply.jobs`): a WhatsApp / ntfy text right away
  (`applied.ts#appliedText`: firm, role, who you've talked to there = `peopleToTell`, referrers first, each linked),
  a To-do reminder per person (`coverage.reminders["applied:…"]`), the bank moved to Applied when you'd placed it on
  an earlier Process step, `job.appliedNoticeAt` (only applications ≤ 3 days old, not insight / AI-added; a failed
  text retries). **SA opened** = `coverage.opened[key]` (`cm:` doc; `applied.ts#OpenedAt`): a Find jobs posting's
  date (`postedDay`), else "open by" the day you applied, else yours (bank page field; never overwritten). The
  owner's inbox (checked via the Gmail connector) had no Piper Sandler confirmation yet. Rules: `check:jobs`.
- **Applications → Check status** (`components/ApplyStatus.tsx`, owner 2026-12-01: "goes directly to their Workday…
  check whether I submitted and on which date"): one row per firm (unconfirmed first): what Coverage knows (status,
  confirmation email date) + the firm's candidate portal (`lib/portals.ts#portalFor`: the link in their email
  (`portalLinkIn`, saved as `job.portalUrl` by the scan; Evercore's has one) → a tracked job's / Find jobs board's
  Workday site → `WORKDAY_SITES` (Candidate Home = `https://<host>/<site>/userHome` → sign in → My Applications) /
  `OTHER_PORTALS` (Oleeo `*.tal.net/candidate`, iCIMS, Yello `*.recsolu.com`, Goldman Higher, JPM Oracle CX_1001 =
  not confirmable: Oracle answers for any site) → the confirmation's sender (`job.atsSender`) → saved careers site
  → a search) + "Submitted on <date>" / "Not yet" (`job.checkedAt`; only for unconfirmed statuses). Workday sites
  were checked with `POST https://<host>/wday/cxs/<tenant>/<site>/jobs` (200); not found that way: Lazard, Piper
  Sandler, William Blair, Raymond James, Baird, Rothschild, Key, Citizens, Macquarie, Stout, Rabobank, Sculptor.

## Email open tracking (owner, 2026-10-28; spec `docs/superpowers/specs/2026-10-28-email-open-tracking-design.md`)

- **Off by default** (Settings -> Email -> Sending -> Track opens, `state.tracking`). A tracked email carries a 1x1 image
  `<base>/api/o/<acct>.<nonce>.<mac>.gif` (`lib/pixel.ts`: HMAC id keyed per account via `pixelKeyFor(SERVER_ENC_KEY)`; no PII
  in the URL). `buildMime` adds it (`upsertDraft`, so server sends via `run-send` carry it too); `trackingActions.ts`
  registers each message (`TrackedMessage`, `state.tracking.messages`).
- **Server:** `api/o/[file]` answers the gif and records a hit (time, UA, Vercel city/country, `ipHash` = HMAC keyed with
  `SERVER_ENC_KEY`, never the raw IP, network class `netOf`) in a per-account Redis list, 30-day TTL, capped at 2000. A replayed
  URL is still answered but recorded ≤ 20 times per id per 10 min (`opens.ts#hitThrottle`, in memory per instance, no Redis);
  the dashboard keeps ≤ 200 hits per email (`capHits`: first 50 + last 150). `api/server/pixel` mints a key/base for the
  extension. The sync response returns hits only when the body sends `opens: true` (R4: no Redis cost for non-users); the
  dashboard acks (`opensAck`) and hits move into its own data. Further pages (and the no-automatic-sending path) post
  `opensOnly: true` (`serverSync.ts#opensOnlyBody`, no `sends` list): the route only acks / reads hits. Without
  `opensOnly`, `sends` is required (`lib/serverSyncBody.ts`). Ids not starting with your account id are ignored by the
  bridge and the extension (`pixel.ts#ownPixelId`); the extension mints only with a key the dashboard confirmed ≤ 24 h ago. Last hit never lost: `addHits` for an unknown id makes a stub
  `TrackedMessage` that a later registration fills.
- **Labels (`lib/opens.ts`, pure, `npm run check:opens`):** `person` / `scanner` / `apple-privacy` / `you`, plus a "possibly
  forwarded" hint (same message later loaded from a clearly different place). Every number is "at least": Outlook blocks images,
  gateways and Apple MPP fetch at delivery. A real open within 60 s of `sentAt` is labeled scanner (spec rule). Opens
  never count the owner's own views (`you`, from `pixelSeen`).
- **UI:** `/tracking` (`app/tracking`, `components/TrackingDetail.tsx`, `SafeEmailHtml.tsx`: email shown with the Sanitizer API
  `setHTML`, no remote images so viewing never fires a pixel; without `setHTML` it falls back to plain text in a `<pre>`, no
  DOMPurify dependency), open badges on Follow-ups rows (`trackingView.ts`).
- **Extension (test build only):** `extension/pixel.js` + `tracking.js` (worker: mint, outbox that retries on transient errors,
  asks the Coverage tab quietly) + `sites/gmail.js` (compose root watcher, adds the image, reports a send only once Gmail
  confirms it, marks Sent rows). Stripped from the store build with `mail.google.com`; turning the option off stops open tabs.
- **Privacy:** `/privacy` section 8 and `/extension/privacy` section 5a describe it; `legalUpdated` 2026-10-28. Update both
  if anything recorded about recipients changes.
- **Build note:** in a git worktree with a junctioned `node_modules`, Turbopack fails; use `npx next build --webpack`.
  `SERVER_ENC_KEY` exists only on Vercel, so the pixel route can't be exercised locally with real ids.
- **Not run / untested:** the live Gmail check (compose root, inline reply recipients, Schedule send dialog, Sent rows, Undo
  send), a browser click-test of `/tracking` (390 px layout, no pixel request while viewing, Connect Gmail gesture), a real send
  to an Outlook / Apple Mail recipient. Extension version and `SITE.extension.version` are bumped at merge (the parallel
  extension work also bumps). Deferred: a `tracked_pixel` tool for Claude's direct sends (check if the Gmail connector's
  `send_message` accepts HTML first).

## Reply / thank-you / referral tracking (owner, 2026-10-22)

- **Why:** thank-yous showed as "not sent" because only the browser read Gmail (open tab + token), and runs missed
  people: the server's copy had Jack Brun's last email as 10/9 (thank-you went 10/20), Sherrick none. Keyword matching
  ("thanks" in the subject) was rejected: every email's signature says "Thanks, Nathan.", and thank-yous are often
  replies in the original chain.
- **Rules (`lib/replyTracking.ts`, pure, `npm run check:tracking`):** thanked = any SENT message with them in To/Cc/Bcc
  after the call. Their addresses are learned: same firm domain in a thread with them and (their first/last name in the
  display name or address, or answering your 1:1 thread to you alone, not someone already on the thread). Isaiah
  Estrella was emailed at iestrella@ and replies from IDeLaCruz@. Intro = their real reply adds someone new to To/Cc
  (role addresses ignored); `youWroteAt` = your first email to that person after it (Benjamin Hon cc'd Kevin Zhu 10/16).
- **Server (`lib/server/gmailTrack.ts`):** optional `gmail.readonly` on the automatic-sending Google connection
  (`account.google.read`; old connections → AutoSend "Reconnect Google"). The dashboard pushes `track` (trackList:
  everyone emailed / talked to with an address, `hot` = active ≤ 21 days, `knownLast`). Hourly tick (any account with
  read, not only WhatsApp) + each sync (20 s budget): threads.list `{from: to: cc: bcc:} after:` → threads.get metadata →
  analyzePerson; hot hourly, others 6 h. Stored in `track:<id>` (+ reply texts ≤1,500 chars until the dashboard acks
  them, ≤14 days). The 9 PM text drops "owed" items settled by a newer email (vs `knownLast`), uses tracked dates for
  calendar thank-yous, and adds fresh "They wrote back" items.
- **Incremental reads + push (owner, 2026-11-02, Redis bill):** `trackAccount` keeps a Gmail history cursor in
  `ghist:<id>` ({h, base, at, pending, email}); a run = `history.list?startHistoryId` (1 call, 3 Redis commands when
  nothing changed) → metadata of new messages → `lib/gmailHistory.ts#touchedPeople` (address, known thread, or same work
  domain; covered by `check:tracking`) → only those people get the per-person read. No cursor / 404 (history older
  than ~a week) / > 150 new messages → the old hot-hourly / cold-6h pass from a fresh `/profile` historyId; people not
  checked since `base`, or for 7 days, still get a full read; budget overflow goes to `pending`. Sync calls it with
  `minGapMs` 5 min. **Gmail push** (`lib/server/gmailPush.ts`, `api/gmail/push`) is off unless `GMAIL_PUSH_TOPIC`
  (`projects/<p>/topics/<t>`) + `GMAIL_PUSH_SECRET` are set: the tick renews `users.watch` (INBOX + SENT, 7-day expiry,
  `gwatch:<id>`, `gmailacct:<sha256(email)>` → id); the push subscription POSTs to `/api/gmail/push?k=<secret>`
  (rate-limit exempt, always 204, 20 s min gap). Needs a Pub/Sub topic in the OAuth client's Google Cloud project with
  `gmail-api-push@system.gserviceaccount.com` as Publisher. Browser pulls (`lib/sync.ts`) and server syncs (Shell)
  went from every 2 / 10 min to tab focus + every 15 min. Tested with a fake-Gmail harness on real Redis (not kept);
  not yet run against real Gmail or Pub/Sub.
- **Dashboard (`lib/referrals.ts`):** `applyTracking` (dates forward, status up, aliases, intro → `contact.signals`),
  `readReplies` → `api/replies/classify` (AI: referral without a cc, promises, dates) → signals; acked on the next sync.
  Follow-ups → **Referrals** (`components/Referrals.tsx`): confirm / dismiss signals (`confirmSignal` creates or links
  the referred person with `referredBy`, sets their first email from `youWroteAt`, and the referrer's `referral {at, to,
  source:"gmail"}`), then `referralRows` (pure, `lib/referralRows.ts`): email them → follow up 7 days after → after the
  call "tell <referrer> how it went". Those steps go in the 9 PM text (`LABELS.referral`). Sheet-ticked referrals are
  `source: "sheet"` (date guessed). Browser Gmail sync also searches To/Cc/Bcc and aliases now.
- Not yet verified live: needs a deploy + reconnect (consent screen gains "View your email messages"; the Google Cloud
  OAuth consent config must list `gmail.readonly`). Privacy §2/§3 updated, `legalUpdated` 10/22.

## Landing page, off-sheet bankers, smart mentions (owner, 2026-10-23)

- **Landing `/welcome`** (`app/welcome/page.tsx`, server component, no store; pieces in `components/landing/`): shaped
  like the owner's quizlet-v2 landing (question headline, one button, horizontally scrolling tool slabs with drawn
  mocks, zig-zag stories, closing slab) with a HubSpot-style nav (`LandingNav.tsx`: utility strip, Products /
  Integrations / Resources mega menus, outline "Open dashboard" + filled "Get started free"). Tools are listed once in
  `landing/features.ts`. Mocks use made-up names only. Shell renders it bare (`BARE_PATHS`). `/` sends a visitor with
  no workbook, no contacts and no `localStorage["coverage:started"]` there (`app/page.tsx#useLandingRedirect`); every
  dashboard link on the landing sets the flag (`StartLink`). Checked on 127.0.0.1 at desktop width; phone width not
  click-tested (iframes are blocked by X-Frame-Options).
- **Not in tracker** (`lib/offSheet.ts`, pure, `npm run check:offsheet`; Follow-ups → "Not in tracker",
  `components/OffSheet.tsx`): bankers you emailed who have no row (Justin James, Morgan Stanley, thank-you 10/5 after
  the info session, no follow-up). `gmailSync.ts#scanOffSheet` (after each Gmail sync, ≤ every 6 h, or "Scan sent
  mail") reads To of sent mail from the last 120 days (`gmail.ts#sentRecipients`, only messages not seen before; ids
  and work-domain recipients kept in `state.offSheet`). A recipient is a banker when the domain is one a contact
  already uses, a `BANK_DOMAINS` one (or its subdomain), or reads as a known bank name (whole name / stem, never a
  substring: citizensbank ≠ Citi). Personal / .edu / own / role addresses never show; other company domains are
  listed apart. Already tracked = same address / alias, or the same name at that bank. "Add to tracker" =
  `addManualContact` (row on the bank tab, region Other) + `syncContact` for the dates; ✗ = ignore list.
- **Smart mentions** (`lib/smartMention.ts`, pure, `npm run check:mentions`; browser side `lib/mentionDrafts.ts`):
  a chat with someone ELSE at the same bank (`canonBank`) rated ≥ 6/10 (your rating: "rating: 8/10" or a line that is
  just "8/10", never a "9/10" date; else grade / 10) puts one sentence in first emails (start of the hook paragraph)
  and follow-ups (own paragraph, only if the chat came after your last email to them); `{{chat_mention}}` in a
  template places it. Not the person themselves or whoever referred them. With AI it's an `[[AI: …]]` slot carrying
  the chat's notes (+ the live text of its Google Doc via `api/templates/gdoc` `format: "txt"`, link-shared docs
  only) and a no-invention rule; `api/draft` treats a slot's notes as facts for that slot only. Without AI it only
  names the person. Settings → Email → Writing → Smart mentions (`emailStyle.smartMentions`, undefined = on, 6/10).
  `draftMeta.mention` records who was named. Plugin: `smart_mention` tool + `smart-outreach` skill (v0.2.0);
  follow-up-planner also looks for off-sheet bankers. On the owner's workbook, Mizuho contacts get Benjamin Hon
  (8.9/10), but his notes have no specifics, so the AI uses the plain sentence until richer notes are added.
- **Chats ↔ Google Docs** (`lib/docMatch.ts` pure, covered by `check:mentions`; `lib/chatDocs.ts` browser): a chat's
  `docUrl` comes from (1) a Docs link in its Conversation row (any cell's hyperlink or text, not the app's "• " lines;
  `docSource: "sheet"`), (2) a Drive search by the person's name (`docSource: "drive"`: a title naming them wins;
  else the only doc whose text has their full name, e.g. a running notes doc; ambiguous → `docChoices`, picked on
  /log), or (3) a pasted link (`manual`). `withSheetChat` keeps a drive/manual link across re-imports. Searches run
  from Shell (20 s after load, every 30 min, ≤25 people, each chat ≤ once a day), from /log ⋯ → "Link Google Docs",
  per chat in the expanded row, and from `addSmartMention` for the chat it names. Access: the automatic-sending
  Google connection's optional `documents.readonly` + `drive.metadata.readonly` (`account.google.docs`,
  `api/server/docs`, no popup, private docs) → else a browser GIS token (`lib/gdocs.ts`, one click per session) →
  else link-shared docs only (`api/templates/gdoc`). The Google Cloud project needs the **Docs API and Drive API**
  enabled and both scopes on the consent screen; old connections show "Reconnect Google" on the AutoSend card.

## Claude connector (`api/mcp`, owner, 2026-10-22)

- Remote MCP server (Streamable HTTP, JSON responses, stateless, hand-rolled JSON-RPC) over what the server already
  keeps: `account_status`, `due_tonight` (`lib/server/tonight.ts#planItems`, shared with the 9 PM text), `recent_replies`,
  `thank_yous`, `intros_found`, `scheduled_sends`, `cancel_send` (marks the send failed "Cancelled from Claude", so the
  dashboard clears it and sync doesn't requeue). Contacts / sheet / chats aren't on the server, so they aren't here.
- **OAuth 2.1, Coverage is its own AS (`lib/server/oauth.ts`):** `/.well-known/oauth-authorization-server`,
  `/.well-known/oauth-protected-resource` (+ `/api/mcp` suffix), DCR `api/oauth/register` (https or localhost redirects),
  approval page `/connect` (needs the browser's `settings.server` account + automatic sending on; posts to
  `api/oauth/authorize` with the account's Bearer id.token), `api/oauth/token` (code + PKCE S256, refresh rotation,
  RFC 6749 errors; tokens `cova_` 1 h / `covr_` 90 d, only sha256 stored, keys in `oauthtok:<acct>`), `api/oauth/revoke`.
  `deleteAccount` revokes them. 401 from `api/mcp` carries `WWW-Authenticate: Bearer resource_metadata=…`.
- Tested end to end against the real Redis with a local `next start` and a throwaway account (deleted after):
  register, check, deny, PKCE failure, one-time code, tokens, refresh rotation, all 7 tools, cancel. Not yet tried
  from claude.ai itself (needs the deploy). The plugin's `.mcp.json` lists it as `coverage` (type http).

## Claude plugin (`plugin/recruitify`, owner, 2026-10-21)

- Step 1 of "Coverage as a Claude connector": a Claude Code / Cowork plugin, installed from this repo
  (`.claude-plugin/marketplace.json` → `plugin/recruitify`; `/plugin marketplace add Nathangong-coder/banker-dashboard`).
  Skills: update-tracker, record-chat, tag-chatted-emails (Gmail labels `Chatted` + `Chatted/Follow-up - Good | OK |
  Bad - Ghost`, applied only after the user confirms), follow-up-planner. Gmail / Granola come from Claude's own connectors.
- Local stdio MCP server `coverage-sheet`: source `scripts/plugin/coverage-mcp.mts` (hand-rolled JSON-RPC, no SDK),
  bundled with esbuild by `npm run build:plugin` into `plugin/recruitify/server/coverage-mcp.mjs` (**commit the bundle**;
  rebuild + bump `plugin.json` version after changing it or the src/lib code it uses). Workbook path:
  `~/.coverage-plugin.json` or `COVERAGE_WORKBOOK`. Writes = `contactPatches` diff (only cells the change needs) or the
  Conversation row as owner-typed text (no "• " lines, so `sheetChat` reads it back and the dashboard's live pickup
  shows it); before saving, every other cell is compared with the parsed original (abort on any difference), Excel's
  lock is checked, 15 backups in `.coverage-backups/`. Tiers: Good = referral / rating ≥ 8 / grade ≥ 84; Bad = rating < 4
  / grade < 60; else OK (the skill moves people down to Ghost only from Gmail evidence: 2+ unanswered emails after the
  chat, the latest 10+ days old). `due_followups` sees only the sheet, not the dashboard's server queue.
- Tested over JSON-RPC on a copy of the live workbook and via `claude -p --plugin-dir`. `claude plugin validate` passes.
- Step 2 (later): a remote connector for the Connectors Directory needs server-side data + OAuth (data is browser-only today).

## Bank coverage (`src/lib/coverage.ts`, `src/lib/banks.ts`, `app/coverage`)

- **Ranked table (owner, 2026-10-23):** /coverage is a Firms-style table ranked by urgency (`lib/bankWork.ts`, pure, covered
  by `check:coverage`). `bankWork` counts over EVERY contact at the bank (`r.allContacts`): the old cards counted only
  contacts on a checked desk, and a contact with no team is on no desk, so 87 of 204 vanished (JPM showed 0 of 17).
  "Live" = emailed with no reply (`isLive`; drafts don't count, unlike `LIVE_STATUSES`, which is the cap). To-dos reuse
  `relationshipItem` (reply / thank-you / check-in), `nextAction` (follow-ups, drafts), `referralRows`, new signals and
  `nextUpByDesk`. `bankUrgency` = prestige 25 (tier, or your /firms stars) + applications 25 + coverage gap 30 + to-dos 20,
  plus timeline 20 once `BankTimeline` exists (the owner's planned feature; the score is normalized over known parts).
  Desks checked in the plan only pick which banks are listed; the plan lives in a collapsed "Recruiting plan" section.
- **Board (owner, 2026-10-23/24, default view):** five columns by `bankWork.ts#bankStage`: Referrals (any
  `referral`) → Chatted (`talkedTo`: reply, call booked/had, logged chat) → Emailed (any email sent) → Outreach (people
  found, nothing sent; drafts / queued count here) → Cold (nobody found). "Ranked list" = the table, in one collapsible
  section per stage (urgency orders banks inside each). **Stages set by hand:** drag a card to a column or use its ⋯
  menu; stored in `coverage.stages` under `stageKey` (bank key, or key|office|team while a desk filter is on, so a
  bank-level mark doesn't move it on other desks). Picking the automatic stage clears the override; cards show "set by you".
  Office / group filter (quick chips from the plan's desks or `DESK_PRESETS`, plus office + group selects; remembered
  in localStorage `coverage:board`): `onDesk` picks the contacts on it (no-team people at that office are `unsorted`,
  shown on the card with a link to set their team), `offeredAt` drops banks that don't hire there, and every number,
  stage and urgency is recomputed from those people.
- **/firms tiles zoom (owner, 2026-10-23):** Firms emailed / replied / chatted with / with referrals are buttons;
  one opens `ZoomPanel` (which firms, a bar each, and the people behind it) and filters the table to those firms.
- **Drafts / Templates (owner, 2026-10-23):** templates, hooks and the resume moved to `/templates` (Outreach group).
  /drafts = contacts table (~70%) + `FirmContext.tsx#FirmSheet` (~30%): "At this firm" as a spreadsheet grid, one banner
  row per firm with live/cap per desk. `/drafts?status=drafted` pre-sets the status filter.
- `buildCoverage` merges banks by `canonBank()` (aliases + stop-words; test new aliases against the owner's names) from: contacts →
  bank tabs (`tables`, even with 0 contacts) → `targets` (target-list tabs, parsed by `workbook.ts#extractTargets`) → `coverage.added`
  → optional `STARTER_TARGETS`. Buckets: reached (any `sentAt` or sent/replied status) / ready (active contacts, none reached) / cold / hidden.
- Target lists: row style (header "Institution Name" [+ "Institution Type", "#"]; rows need a numeric # and a bank/PE-ish type) or
  column style (≥3 category headers; only `DEFAULT_TIERS` kept). `cleanBankName` strips "(MS) & MS NY)" noise.
- Workbooks imported before this existed get `targets` backfilled by re-parsing the stored blob on the coverage page.
- Deep links: `/find?banks=A|B` (pipe-separated, optional `&desk=NY|Tech` to steer the AI screen), `/drafts?bank=Name`,
  `/sheet?view=contacts&filter=noemail|noteam&bank=Name`.
- **Recruiting plan** (`coverage.plan`, `src/lib/desks.ts`, `components/RecruitingPlan.tsx`): a checklist of desks (office + team) with a scope of
  all banks, tiers, or picked firms. `buildCoverage` fills `CoverageRow.desks` via `deskStatus` (replied / emailed / ready / needs_email / empty).
  SF/NY match `region` and other offices match the location text. "Tech" also matches TMT/Technology. Contacts with no team count toward no desk,
  and the UI links to the no-team filter. Select the plan with `useStore((s) => s.coverage.plan)` and default outside the selector: `?? []`
  inside it returns a new array every call, which re-renders forever in zustand v5. This crashed /drafts and /followups on 2026-10-07 (`useStore((s) => windowOf(s.settings))`); `check:selectors` now catches it.

## Gmail sync (`src/lib/gmailSync.ts`, `components/GmailSyncWidget.tsx`)

- **Draft revert:** a linked `draft.gmailDraftId` that no longer exists (`gmail.ts#draftExists`, 404) is cleared on sync. If Gmail has mail
  sent after the draft was made, it was sent; otherwise the user deleted it and it's back as an editable dashboard draft (`draftsReverted`).
  Sending to Gmail uses `upsertDraft` (updates the existing draft, never duplicates). The draft editor has Update / Unlink / Delete Gmail draft.

- **Scheduled sends:** `syncContact` ignores messages without the SENT label or dated in the future, and reads
  `in:scheduled to:X` into `scheduledAt`. A contact marked sent with nothing sent and a scheduled email goes back to `drafted`
  (on 2026-10-04, 90 "Sent" rows were really Schedule-send emails for 10/6–10/9). If nothing went to the address on file,
  `findEmailByName` looks for another address they were emailed at (dates come from it; the sheet email isn't changed).
- `syncAllWithGmail({interactive})` is single-flight. Contacts with an email → `gmail.ts#syncContact` (first sent, follow-ups counted
  up to the first reply, reply date, thread/Message-ID for in-thread follow-ups). Contacts without one → `findEmailByName` (Sent-mail
  search by name, accepted only if `addressMatches` the display name or mailbox), throttled by `gmailCheckedAt` (12h).
- `patchFrom` only moves status/follow-up counts forward. Non-interactive runs never open Google's popup; the widget re-syncs every
  20 min once a token exists this session (`onGmailConnected`). Token model = one click per session. True background sync needs the
  server-side refresh-token flow (client secret + DB), tracked in TODO.md with the 9am ping.

## Drafts ↔ coverage (`components/FirmContext.tsx`)

- `FirmPanel` (collapsible right column on /drafts, xl screens; open/closed state in localStorage) shows `FirmSummary` for the banks
  of the selected contacts (or the bank filter): who has already been contacted and when, the live-cap warning, the not-yet list, and
  optional sheet rows. The draft preview modal shows a compact `FirmSummary`. Rows in the drafts table show "N already contacted here".

## Automatic move-on, names, referral / live / awaiting (owner, 2026-10-27; `npm run check:moveon`)

- **Move-on is automatic, never a to-do:** `followups.ts#moveOnDate` = the Friday of the week of your last follow-up
  (Fri–Sun sends → next Friday; never later than `moveOnAfterDays`), timed from `lastEmailOf` (Gmail's `lastEmailedAt`
  counts). `nextAction` returns `move_on` with `isDue: false` ("Moves on Fri 10/30 unless they reply"); reminders and the
  9 PM text no longer list it. `lib/contactUpkeep.ts#upkeepPatches` (Shell `useContactUpkeep`: on load, after changes,
  every 10 min) sets status `ignored` + `outcome {kind: "no_reply"}` (sheet "Moved on (no reply)"); a later reply revives
  them (`gmailSync#patchFrom`, `referrals.ts#applyTracking`). Skipped: a reply, a call, a referral, a queued email, a
  paused bank. Server tracking now also moves `lastTouchAt` when it raises the follow-up count.
- **Status write-back** compares the CELL (not `sheetStatus`) by meaning incl. the follow-up count: "Followed up (1x)"
  stayed after #2 at Houlihan Lokey because both read as followed_up.
- **Names:** `util.ts#personName` ("Zhu, Kevin" → "Kevin Zhu"; "Maggie Han — Analyst, IBD" → "Maggie Han"; "Smith, CFA"
  kept) in the parser, `splitName`, `addManualContact`, `samePerson`, the upkeep pass and the sheet's Name cell.
- **Contacts table:** First emailed / Last emailed / Next columns, "N× followed up", status filters "Moving on" / "Moved on".
- **Gmail Schedule send overlap:** `serverSync.ts#gmailScheduledOverlap` (in:scheduled recipients, `gmail.ts#scheduledByRecipient`)
  runs in `queueSends` and `applySchedule` (those people are left out and get `scheduledAt`); Follow-ups `DoubleSendsBanner`
  lists anyone queued in both, with "Cancel Coverage's".
- **Referral / live / awaiting** (`bankWork.ts#liveKind`): referral = they referred you (/drafts warns on every other row at
  that firm); live = a call / logged chat, or a reply in the last 7 days; awaiting = emailed or queued, no reply, not moved
  on. `officeSlots` per office (`officesFor`: the plan's desks at that bank, not-offered dropped, the office cap ignored, else
  `DESK_PRESETS` where offered): maxed = referral or live there, or `livePerBank` awaiting. /coverage defaults to the
  ranked list (prefs key `coverage:view`), columns Referral / Live / Awaiting / Offices, and an "Offices to fill" card;
  /firms has a "Now" column (Restart when everyone moved on). The 9 PM text adds `LABELS.fillOffices`, one line per bank
  (`lib/officeGaps.ts`, ≤ 20, applications first).

## Manual coverage controls, sent-mail scan by firm (owner, 2026-10-28; `check:moveon` covers it)

- **Bank coverage, by hand:** expanded bank → each person's ⋯ (`coverage/page.tsx#PersonMenu`): Done by hand
  (`contact.handledAt`: a text / LinkedIn / missed email settles thank-you, reply owed, check-in clock via
  `reminders.ts#lastEmailed`; the server's `CalPerson.thankedAt` includes it), Not them (`CalendarActions#notThem`:
  call off, status back, `notEvents` never matched again), Mark live / Not live (`liveMark`, beats `liveKind`), Move on
  now / Bring back (snoozed a week so upkeep doesn't move them on again). Thank / reply / check-in to-dos have "✓ X done".
  "No one live" tab (layout `nolive`): banks with no referral / live person + `NoLiveSummary` (nothing in flight vs waiting).
- **Calendar:** a first name alone only matches someone `engaged` (replied, met, logged chat, invited by you, referral);
  a no-guest event already on a non-engaged contact is re-matched and `wrongCalls` takes it off ("Market Research -
  James <> Nathan" was a friend, not James Nichols).
- **Sent-mail scan** (`gmailSync.ts#scanOffSheet`, Shell `useSentScan` 20 s after load + hourly, ≤ every 3 h): the server
  reads To / Cc / Bcc of sent mail with the tracking read scope (`api/server/sent`, nothing stored, paged, 25 s budget),
  else this tab's token (now Cc / Bcc too). The old scan only ran with a browser token and only read To, so Tidal and
  Mizuho thank-yous were missed. Then `offSheet.ts#trackerHits` fills the email / sent dates of people already tracked
  by name at that firm (Tidal people added from an info session with no email), and `autoAddOffSheet` adds bankers on a
  domain the tracker already uses (mizuhogroup.com) straight to the tracker; name-guessed domains stay on Follow-ups →
  Not in tracker and on the bank's row ("Emailed, not in the tracker").

## Follow-up logic (`src/lib/followups.ts`)

- `nextAction(contact)`: `new` → reach out; `drafted` → send; `sent`/`followed_up` → follow-up #n after `firstAfterDays`/`nextAfterDays`
  from `lastTouchAt ?? sentAt`, until `maxFollowUps`, then "move on?" after `moveOnAfterDays`. `snoozeUntil` pushes the due date later.
  Banks with status paused/moved_on suppress reminders.
- **Live cap:** the owner keeps at most **2 live people per desk** = bank + region + team (`followUp.livePerBank`, name kept for storage;
  `desks.ts#liveByDesk/overCapDesks/nextUpByDesk`). SF Tech, NY Tech and NY Generalist at one bank each get their own 2 slots (owner's rule).
  "Live" = drafted/sent/followed_up with no reply. Drafts warn (but don't block) when a desk goes over.
- Reminders (`src/lib/reminders.ts`): one digest per day at 9am. Channels are browser Notification (only while the app is open), ntfy,
  Twilio, WhatsApp (CallMeBot, send-now), and .ics export. Server-side sending and the server's 9am text: see Automatic sending.
- `nextAction`: a future `scheduledAt` → kind `scheduled` (not due; listed under "Scheduled in Gmail" on /followups). No
  date at all → not due (`unknownDate`, banner asks for a Gmail sync), and it's left out of reminder digests.
- **/followups "Due now"** is two cards: "Follow-ups due" (follow_up / move_on) and "Drafted, not sent yet" (kind `send`,
  oldest draft first). "Draft all N in Gmail" runs `draftFollowUp` per person: the step-n template, AI fill if needed,
  `upsertDraft` in the original thread, recorded as `contact.followUpDraft {gmailDraftId, messageId, step}` (stale once
  `followUps >= step`; Gmail sync clears it). Rows then show "Draft #n ready · schedule <nextSendSlot>" (NY 5 PM PT, else
  7 PM PT, today or tomorrow). **The Gmail API has no Schedule send**, so scheduling is the user's click in Gmail; truly
  automatic sending needs the server + refresh-token work in TODO.md #1.
- **WhatsApp digest is automatic** (`Shell#useDailyWhatsApp`, `reminders.ts#whatsappDigest`): once a day the first time the
  dashboard is open at/after 9am (an open tab fires at 9), marked in `state.scheduled["whatsapp:<day>"]` + localStorage so
  tabs don't double-send. The text is sectioned by action ("*Move on?* (3)", "*Follow-up #2* (5)", one
  "• Name: email" line each, no bank/region) and split into numbered messages of ≤900 chars, sent 4 s apart
  (`sendWhatsAppDigest`; also used by the manual button). Toggle: `settings.alerts.whatsappDaily` (undefined = on) on /followups → Reminders. Before this,
  only the manual button sent anything, which is why the owner got no texts.

## Settings (`app/settings/page.tsx`) and send window

- **One Settings page, tabbed** (`?tab=profile|email|outreach|data|reminders|backup`, Email has `&sub=writing|sending|experiments`;
  the old `#alerts` hash opens Reminders). Email → Writing = hooks, font, signature. Sending = `SendWindowEditor`, `SendModeSwitch`,
  follow-up rules. Experiments = `components/LabSetup.tsx` (experiments, shared wording, generator, moved out of /lab, which now
  shows results only; `/lab?view=setup` forwards). Reminders = `AutoSendCard` (components/AutoSend.tsx) + alert channels.
- **Send window** (`settings.sendWindow`, `lib/sendWindow.ts`): default 9–11 AM in the recipient's zone (`recipientTz`: NY Eastern,
  Chicago/Texas Central, else Pacific), weekdays only. `planSends` picks random days/minutes (see "Random days and minutes" above) around sends already
  queued; `zonedDate` is DST-safe. `queueSends` uses it; `rescheduleQueued` ("Move N queued emails
  into this window") re-plans everything queued. check:outreach covers zones, weekends, spreading, overflow and DST.

## Firm facts: where they come from and the guardrails

- No live source exists (banks don't publish their summer-analyst desks via any API). Order of authority: anyone the owner has found
  on a desk > the owner's COVERAGE tab (`sheetOfficeInfo`) and applications (`coverage.ts#withEvidence`: a "Technology IB" program
  opens the Tech desk at a listed specialist) > the owner's per-firm override on /coverage > the hand-checked built-in lists
  (`offices.ts` BUILT_IN, `specialty.ts` BUILT_IN, both stamped `*_REVIEWED`).
- `npm run check:firms` fails on name collisions, non-standard teams, built-in contradictions, broken golden cases (Leerink SF Tech
  not offered, Qatalyst NY Generalist not offered, TPH Texas Energy offered…) or broken guardrails; warns when a list is >1 year
  since review; with a workbook, lists where the COVERAGE tab disagrees with the lists (compared by `inferTeam`, not text).

## Scheduling calls (`lib/availability.ts`, `lib/scheduling.ts`, `lib/gcal.ts`, `components/Scheduling.tsx`)

- **Availability** (`settings.scheduling.availability`, Settings → Email → Scheduling): your zone, weekly hours, per-date overrides
  ("A specific week"; blank = usual hours, "off" = unavailable), call length, notice, look-ahead. `freeWindows` turns it into instants
  (DST-safe via `sendWindow.ts#zonedDate`), subtracts Google Calendar busy times, snaps to :00/:30, drops gaps shorter than a call;
  `narrowTo` applies what the banker asked for **in their zone** (dates, weekdays, earliest/latest; weekends only if asked);
  `formatWindows` prints one line per day in their zone ("Monday, Oct 12: 10 AM – 1 PM ET").
- **Reading the reply:** `gmail.ts#latestFrom` (format=full, quoted history cut by `stripQuoted`) → `api/scheduling/parse` (AI:
  zone + evidence, dates/weekdays/times asked, times they proposed, phone; zone defaults to `sendWindow.ts#recipientTz`). Without AI:
  office zone, no narrowing, phone via `availability.ts#phonesIn` (skips your own number).
- **Follow-ups → "Replied: schedule calls"** (status replied / call_scheduled): **Reply with times** drafts the reply in the same Gmail
  thread (`upsertDraft` with threadId + In-Reply-To; template `replyTemplate`, `{{availability}}`); **Send invite** creates the event on
  your primary calendar (`gcal.ts#createCallEvent`, `sendUpdates=all` emails them, `none` = calendar only), title/description templates
  ("Nathan<>Elixa Coffee Chat", "Nathan (425-…) to call Elixa (415-…) at 10 AM PT", time in their zone), then sets `call_scheduled`,
  `contact.call {at, eventId, link, invited}` and `contact.phone`.
- **Calendar permission** is its own GIS token (`calendar.events` + `calendar.freebusy`), requested on first use so Gmail never breaks.
  The Google Cloud project must have the **Google Calendar API enabled**; `gcal.ts` explains that error. `npm run check:scheduling`
  covers zone conversion, busy subtraction, overrides, narrowing, notice, hour parsing, phones, quote stripping and the invite text.

## Seniority guard, failed contacts, per-email send times (10/2026)

- **VP and above** (`lib/seniority.ts#isVpPlus`: VP/SVP, Director, ED, Principal, MD, Head, Partner, Chair; current role only,
  "former/ex-" ignored, "MD&A" isn't MD). Owner's rule: don't email them. `vpPlusWarning` softens (amber) when a senior-exception tie
  applies but never hides. Enforced: Drafts skips VP+ without a tie when generating and creating Gmail drafts unless "Include VP+" is
  ticked (red row warning); `serverSync#queueSends` never auto-sends them; "VP+" badges in the contacts list and Follow-ups rows;
  `components/SeniorGmailCheck.tsx` scans Gmail drafts + `in:scheduled` (`gmail.ts#outgoingQueue`, recipients/subject only) against
  contact titles and can add a red "⚠ VP+ check" label (`labelInGmail`, separate `gmail.modify` token asked on click). Gmail has no API
  to cancel a Schedule-send message, so those are linked for the owner to unschedule.
- **Failed contacts** (`contact.outcome {kind: bounced | left | declined, confirmed, replaced}`): Gmail sync sets bounced / left
  (status ignored, confirmed). A reply matching `gmail.ts#looksLikeDecline` (narrow phrases; any positive signal like "happy to" or
  "next week works" vetoes it) is only *suggested*; the owner confirms on Follow-ups. `components/Replacements.tsx` ("Needs a new
  contact"): next person on the same desk (firm + region + team, status new, email first) → Drafts, else Find with `&desk=`; for a
  bounce, "Fix their email instead" clears the address and resets them to new. Confirmed outcomes write "Bounced" / "Left firm" /
  "Declined" to the sheet (`STATUS_TO_SHEET.ignored`); `statusFromSheet` reads declined/rejected/said no/not interested as ignored.
- **Send window days** (`SendWindow.days`, default Tue–Thu; older `weekdaysOnly` saves become Tue–Thu in `windowOf`); day toggles in
  `SendWindowEditor`. **Per-email time:** Follow-ups → Scheduled → "Change time" (`ScheduledRow`, `serverSync#rescheduleOne`; entered
  in your zone, shown in theirs). Gmail Schedule-send emails can only be changed in Gmail.

- **Follow-ups selection:** every row in Follow-ups due / Drafted / Scheduled has a checkbox (and "select all" per list). Bulk buttons
  ("Draft & schedule", "Draft … in Gmail", "Schedule") act on the ticked rows of that list, else the whole list. A sticky bar acts on
  the selection: cancel scheduled sends, discard drafts (deletes the Gmail draft, clears `draft`/`followUpDraft`/`serverSend`, a
  drafted first email goes back to `new`), snooze 3 days, stop following up (status ignored = "Moved on", persists to the sheet), delete
  (confirm; sheet contacts return on re-import unless their row is deleted). Rows also have single "Schedule" / "Draft & schedule" /
  "Discard" buttons.

- **Batch scheduling with overrides** (`components/BatchSchedule.tsx`, `sendWindow.ts#planBatch`, `serverSync.ts#applySchedule`):
  Day = keep each one's / all on one date / next allowed day; Time = keep / spread between two times / starting at a time; basis their
  zone or yours; N minutes apart per zone per day. A picked day is never moved (the automatic `planSends` rolls overflow to the next
  allowed day, which is why 29 sends split Thu/Tue); overflow past the end time, past times and days outside the send days are flagged
  in the preview. Opened from the selection bar ("Schedule / change day…"), Scheduled → "Change day / time…", Drafted → "Schedule",
  and after the header "Draft & schedule" finishes drafting. VP+ without a tie and people without a Gmail draft are left out.

## Launch hygiene (10/2026): legal, security, SEO, analytics

- **Legal:** `/privacy` and `/terms` (server components, `components/LegalPage.tsx`, facts in `lib/site.ts`: name, URL, contact email,
  `legalUpdated`). They describe the real data flows (browser storage; server only for automatic sending; Google Limited Use
  statement; BYO services). **Update them whenever data handling changes** (new scope, new stored field, new vendor), and bump
  `SITE.legalUpdated`. `Shell` renders `PUBLIC_PATHS` without waiting for the store (crawlers / Google's reviewers read them).
  The Google OAuth consent screen should list `/privacy` and `/terms` as its policy URLs.
- **Consent:** `components/Consent.tsx`. Storage is disclosed (the app needs it); analytics are opt-in: Vercel Web Analytics +
  Speed Insights load only after "OK" (`localStorage["coverage:consent"]`), changeable in Settings → Backup. No ad/tracking cookies.
  Analytics must also be enabled in the Vercel dashboard (Analytics + Speed Insights tabs) or the scripts 404 quietly.
- **Security:** `next.config.ts` headers (HSTS preload, nosniff, Referrer-Policy, X-Frame-Options DENY, COOP same-origin-allow-popups
  for the Google popup, Permissions-Policy); no CSP yet (GIS, bookmarklet hand-off and grid inline styles need a tested policy).
  Vercel already 308s HTTP → HTTPS. `src/proxy.ts` (Next 16's middleware) rate-limits `/api/*` per IP in Upstash: 120/min general,
  10/h for `server/google/start`, 30/10 min for `notify`; QStash job routes + the OAuth callback are exempt; fails open without Redis.
  There are no public forms, so rate limits (not CAPTCHA) are the spam protection. Secrets audit 2026-10-07: no server secret in
  `.next/static` or git history (the only hit was the public `QSTASH_URL` in vendored Upstash docs). **The GitHub repo is public.**
- **Validation:** `lib/validate.ts` (email, LinkedIn profile URL, phone, name, length) drives `Field error=` messages in AddContact
  (blocks save) and Settings → Profile (warns). Server routes keep zod.
- **SEO:** root `metadata` (title template "%s · Coverage", `metadataBase` from `SITE.url`, OG + Twitter cards) and a `layout.tsx`
  per client route with its own title/description/canonical. `opengraph-image.tsx` (+ `twitter-image.tsx`) is generated at build;
  `icon.svg`, `favicon.ico` (16/32/48, generated from the SVG with sharp), `apple-icon.png`, `public/icon-192/512.png`, `manifest.ts`,
  `robots.ts` (disallow /api), `sitemap.ts`. `not-found.tsx` = the 404 (links to the main pages).
- **Performance:** JSZip loads on demand (`sheetLinks.ts` / `templateImport.ts` `loadZip`), and `lib/actions` is imported lazily by
  `Shell` and `useSaveShortcut.ts`, so pages don't ship the spreadsheet code up front. Lighthouse (mobile, 2026-10-07): app pages
  Performance 83–84, legal pages 95, Accessibility / Best Practices / SEO 100. The rest is the store, which imports workbook.ts.
- **Mobile:** page grids use `grid-cols-[minmax(0,1fr)]` below their breakpoint (an implicit column grew to a wide table's width),
  `CardHeader` actions wrap, `Select` is `max-w-full`. Checked at 390 and 768 px on every page: no horizontal page scroll.

## Conventions

- Client pages are `"use client"` and render only after store hydration (`Shell` → `useHydrated`). Server routes import `server-only`.
- UI primitives are in `src/components/ui.tsx` (Button, Card, Badge, Modal, toast, Segmented, Menu, Donut, Kpi…). Match the existing density and tone.

## Conversations + activity log (owner, 2026-10-19)

- **Contact Information is the only list of people.** A bank tab's **Conversation** table (header row with a "Conversation"
  column and no LinkedIn/Status: `ContactTable.kind === "conversation"`, `convCols` = Date / Conversation / Notes / Comments)
  never creates contacts. Hand-typed rows are coffee chats unless the Conversation text names another kind
  (`conversations.ts#kindFromText`; "Other" only when it says so). A rating there ("8/10", the template's "x/10") is the
  owner's own score: kept as "Your rating: 8/10" in the notes and never overwritten by the kinds summary (owner, 2026-10-21). `workbook.ts#linkConversations` links each row (email → exact name → unique last name + first
  initial at that bank, `conversations.ts#matchRow`) as `contact.convRef`; no match (or a 2nd row for someone) = `orphans`,
  which /log asks about ("Same person as…" → `linkOrphan`, or "New person" → Contact Information + link).
- **One row per person.** `contact.chats[]` (`ChatLog` + `kind`, `docUrl`, `source`) is the record. Text typed into a row by
  hand becomes one `source: "spreadsheet"` chat (id `sheet:<tab>:<row>`, re-read on every import via `withSheetChat`, never
  written back). `contactPatches` → `conversationPatches` writes, only once the app has its own conversations for them: Name /
  Email / Position / Location copied from the person, Date = latest, Conversation = `kindsSummary` ("Coffee chat ×2"), Notes =
  the owner's text then one `• M/D Kind: notes · doc link` line each, Comments = `• M/D B+ (84): summary. Promised: …`. The app
  only ever replaces its own `• ` lines. Template rows ("(First Last)", "x/10", "(link)") are free slots; their placeholders are
  replaced or cleared. Rows are never inserted (that would shift Contact Information): a full table = dashboard only.
- **Every source goes through `conversationActions.ts`:** `logConversation` (the /log page; an email sets sentAt/lastEmailedAt,
  a call / coffee chat / in person moves status up to call_scheduled), `ensureConvRef` (first blank numbered row,
  `workbook.ts#allocateConversationRow`; also called by ChatGrades on /prep), `requestGrade` (api/prep/grade; notes are
  prefixed by `notesForGrading`, ≥200 chars). Google Docs import (TODO #7) should use the same path.
- **/log (Activity log,** Prep & reminders group): KPIs, one table of every conversation (kind filter, search, expand for notes /
  grade / promises, ⋯ = grade, prep, doc, delete), the orphans card, and the "Log activity" modal (person from a datalist or
  someone new, kind, date, notes, Doc link, grade with AI).

## UI design (owner, 2026-10-19; superseded where they disagree by docs/DESIGN.md, 2026-11-22)

- **Navigation (`Shell.tsx#GROUPS`):** top bar = groups (Overview: Dashboard, Bank coverage, Firms, Spreadsheet · Outreach: Find
  people, Email drafts, Email lab · Prep & reminders: Follow-ups, Coffee chat prep, Info sessions); the sidebar lists the current
  group's pages (group follows the URL); Settings is the gear. Phones: the group's pages as a pill strip under the top bar.
- **Themes:** 5 color themes as `[data-theme]` token blocks in `globals.css` (`:root` = recruitly, the default since 2026-10-23:
  the logo's navy #0e1a2b / cream #f4f3ef / green #1f7a5c accent; slate = the previous default; cream, navy = the original,
  graphite = white/teal). **Logo** = `components/Logo.tsx` (same drawing as `src/app/icon.svg`, from the owner's "Recruitly
  square logo.png"); `npm run render:icons` makes favicon.ico / apple-icon / icon-192/512 from icon.svg, and
  `pack:extension` makes the extension icons from it. The link preview (`opengraph-image.tsx`) uses the same colors. Picked in Settings → Appearance (`components/ThemePicker.tsx`), per browser in localStorage `coverage:theme`,
  applied before paint by `layout.tsx#THEME_SCRIPT`. **Never hardcode hex colors in components**: use tokens (paper, panel, ink,
  ink-2, muted, line, line-2, subtle, hover, track, navy, brass = accent, brass-strong = accent that carries text / button fill,
  brass-hover, brass-ink = accent text on brass-soft, top-*, side-*, chart, chart-soft). `npm run check:contrast` checks every theme.
  The accent fills are deeper than HubSpot's #ff7a59 so white button text passes AA.
- **Font files live in `src/app/fonts/`** (`next/font/local`). Never `next/font/google`: it downloads during the build, and Google's answer broke two Vercel builds (2026-12-27).
- **Font:** Lexend Deca everywhere, headings included (`--font-serif` maps to the sans; no serif). IBM Plex Mono only for code-ish text.
- **Page pattern:** PageHeader (title, one muted line, ≤1 primary Button + a `Menu` "⋯" for the rest) → a row of `Kpi` tiles →
  one table-style Card with a toolbar (Segmented tabs left, filter right), uppercase muted column headers on bg-subtle, Badge pills
  for status, row actions only on hover (`group-hover`), secondary actions in a row `Menu`. Notices are one line, not big cards.
  Button variants: primary = filled accent (one per view), brass = accent outline, secondary = neutral, ghost.
- **Info sessions** = table + side panel (`InfoSessionDetail`: People / To review / Notes tabs, one footer action; xl = sticky
  column, smaller = slide-over). **Follow-ups** = one Queue card (Due · Drafted · Scheduled · Replied [· Needs new contact]) with
  pieces in `components/FollowupsUi.tsx`. **Spreadsheet** = one toolbar row (file, Grid|Contacts, Find emails, Save, ⋯).
  Mocks of the redesign: a standalone HTML file outside the repo (not kept).
- Validate route bodies with zod and return errors via `errorResponse`. Error messages are shown to the user, so keep them actionable.
- Don't use `window.alert`. Toasts are the pattern. `window.confirm` is used only for bulk destructive actions.

## Outreach rules (`docs/outreach-rules.md`; `src/lib/outreach.ts`)

- The owner's rules (10/2026) are in `docs/outreach-rules.md`, loaded via `@docs/outreach-rules.md`. Most are enforced in `outreach.ts`.
- **First email = `tpl_outreach` + `base_3p`.** Base: opener + intro + `{{my_pitch}}` (the tech hook, Tech/TMT/software teams only),
  ask = `{{outreach_ask}}`, close = `{{outreach_close}}` + sign-off. The template: `{{outreach_subject}}`, and paragraph 2 =
  `{{outreach_hook}} {{base_ask}}`. `fillPlaceholders` expands `outreach_*` first via `composeOutreach` (they contain `{{position}}`).
  `ruleAssign` returns the outreach template for everyone when it exists. Store v8 adds it, makes `base_3p` the only active base,
  replaces the old tech hook text / Garamond font / criteria if never edited, and adds the E1–E4 experiments.
- **Lists with a comma inside a name** (`outreach.ts#listPhrases`, owner 2026-12-04): "University of California, Los
  Angeles" (and the other campuses) stays one phrase. Split in two, "University of California" made every written-out UC
  campus a Bruin and a bare "Los Angeles" in a headline counted as UCLA. Applies to saved rules too (no migration).
- **Affinity** (`affinityOf`): volunteer > Washington > Chinese > UCLA/Anderson > LA > UC > California > standard. "Chinese" comes only
  from the owner's Comment notes, never from a name. Schools come from school / comment / headline / the profile's Education section.
- **Tailored hooks** ("your path from X to Y") are `[[AI: …]]` slots, written only when a LinkedIn profile was captured (`contact.profile`,
  now sent to `api/draft` as `profile`). With no profile it's the template wording and E3 isn't tagged.
- **Experiments E1 ask / E2 close / E3 tailored 80-20 / E4 "shaped that journey" 70-30** are `settings.experiments` with arm `weight`s.
  Their arms are assigned when the draft TEXT is written (`assignOutreachArms` → `composeOutreach` corrects arms that couldn't apply,
  e.g. E1-A on a two-hook or senior email becomes B → `settleOutreachArms`), not at Gmail time (`assignTrial` skips them).
  `pickWeighted` (target share) replaces least-used for alternate experiments and weighted template variants.
- **Who / when:** `seniorSkipReason` (MD/Head/Partner without a UCLA/Anderson/WA tie) hides people on Find (collapsed "Senior (skipped)")
  and warns on Drafts. `emailVerified` (Apollo "verified", Hunter "valid", sheet/manual/Gmail addresses) gates drafting and Gmail drafts.
  `leftFirm` (headline employer ≠ bank) offers "Mark as left firm". Send times: `lib/sendWindow.ts` (below), not the old NY 5 PM / else 7 PM PT rule.
- **Enrichment** (`api/enrich`): a match is discarded (with the reason in the note) if its LinkedIn slug, last name, firm or city
  disagrees with ours. `detectRegion` moved to `lib/region.ts` so server routes can use it (workbook.ts re-exports it).
- **Gmail sync:** out-of-office auto-replies aren't replies. A bounce (mailer-daemon) or an auto-reply saying they left sets `ignored`.
- **Signature:** `Full Name / School Class of YYYY / *major* / phone | [LinkedIn](url) | email`, after the first-name line and a blank line. `unwrapRedirects` strips `google.com/url?q=` wrappers.

## Teams & coverage scope

- `locationTeam.ts#teamOf(c)` is the team to act on: the sheet's (`?`, `-`, `n/a`, `unknown` = blank), else a high-confidence
  `inferTeam` guess from title → comment → headline/profile that wasn't rejected (`teamRejected`). Desks, hooks, segments, the noteam
  filter and coverage all use `teamOf`. ContactsTable shows guesses in italic with ✓ (writes the Team cell via `updateContact`) / ✗.
- `buildCoverage` is scoped to the checked desks (`activeDesks/inScope/bankInScope`): banks no checked desk applies to drop out, and
  counts/bucket come from in-scope contacts (`r.contacts`; all of them in `r.allContacts`). FirmContext and the home page pass
  `plan: undefined` to stay unscoped. `scoreboard(rows, "banks" | "desks")` and `insights.ts#coverageInsights` feed the page.
- **Offices (`src/lib/offices.ts`):** the owner's COVERAGE tab (Bank | Tier | Office SF/LA/NY | SA seats here? | Teams / groups
  recruiting here | … | # offices/groups you can apply to) is read from the snapshots (`readOfficeMap`, any sheet with Bank + Office +
  "SA seats" headers) and registered by a store subscription (`setOfficeMap`; scripts call it after parsing). `BUILT_IN` fills what the
  tab lacks, incl. Texas (Houston energy banks; a bank not on that list = not offered in Texas). A desk is `not_offered` when the
  office doesn't hire ("No / unclear") or clearly recruits one other team (`officeTeam`: Moelis SF = Generalist, Qatalyst NY = Tech).
  `officeOf` maps Menlo Park / Palo Alto / Burlingame → SF, Santa Monica → LA, Houston / Dallas / Austin → TX.
- **Specialist firms (`src/lib/specialty.ts`):** `specialtyOf(bank, coverage.specialty)` = the owner's setting (canonBank key →
  [team], or null = full-service) else a conservative built-in list (Leerink / Cain / MTS = Healthcare; Qatalyst / Tidal /
  Union Square / FT Partners = Tech; LionTree / Allen / Raine = TMT; Ducera = RX; TPH = Energy). `deskStatus(…, specialty)` marks an
  empty desk outside those teams `not_offered` (someone already found on it still counts), so a firm with none of the checked desks
  is `notOffered` and leaves the counts, the columns and the "you applied to…" nudge. /recruitify: `SpecialtyPicker` on each card
  (hover on full-service banks) and a "Specialists outside your desks" list to change them back. TMT matches the Tech desk only.
- **Office cap:** you can usually apply to 2 offices per bank (`coverage.officesPerBank`). `desks.ts#pickOffices` picks offices
  already emailed, then with contacts, then plan order; `coverage.officePick[bankKey]` overrides (OfficePicker on the bank card).
  Desks elsewhere are `not_applying` and leave the scope and counts. Not-offered desks don't use a pick.
- **The owner's desks (`DESK_PRESETS`, "Add all my desks"):** Tech SF + LA, Generalist NY + LA, Energy Texas, over IB tiers only.
  `teamMatches`: Tech ⊇ TMT, Energy ⊇ power/utilities/oil & gas, Generalist ⊇ M&A. Team guesses fall back to the office's team
  (`teamSource: "office"`). Team cells with a URL or "?" are blank; "FIG?" is FIG. Credit Suisse = UBS, Mizuho Greenhill = Greenhill.
- **Bank tabs (`src/lib/bankTabs.ts` planners, `src/lib/tabChanges.ts#computeTabChanges` pure core, `actions.ts#ensureBankTabs`
  store wrapper; runs on every import and when a bank is added on /coverage):**
  1. `planTabFixes`: tabs the first version made with long names (tab = the title bank in capitals, no people; merged banner
     text doesn't count as people) are renamed to tickers; a small bank tab with no tracker title (the 9-30 "BNP": Oppenheimer
     title text, a person under the wrong headers) is rebuilt from the template, people read by content (`draftFromRow` with no
     table) into the Contact Information table, their contact re-id'd (`s:BNP:6` → `s:BNP:19`) and refreshed from the row, and
     the tab moved after the last bank tab.
  2. `planBankTabs`: every IB-tier bank on the coverage list (not the starter list, not PE, not hidden, not `coverage.skipTabs`)
     without a tab gets a copy of the emptiest bank tab, named by `tickerFor` (`TICKERS`: KEY, GLE, TFC, MQG, BBH, BNS…; else
     initials / first 4 letters), titled "X Application Tracker" → OVERVIEW, after the last bank tab.
  3. Every bank tab (not legacy "(NY)") is linked from OVERVIEW: by name if listed, else a row in the "MORE FIRMS (added by
     Coverage)" block below OVERVIEW's banners/formulas (rows are never shifted).
  Values are manual patches; structure is `state.sheetOps` (`lib/sheetOps.ts`: renames, replaces, clones, rowStyles), applied
  by `buildWorkbook` (rename → replace → clone → row styles → dropdowns → patches; `renameLinks` rewrites links to renamed tabs).
  Sheet toolbar: "23 new bank tabs · BNP rebuilt (unsaved) · Undo" (session undo restores the pre-change state and skips those
  banks; after a reload only new tabs can be removed), and "N banks without a tab" with the reasons (`bankTabsSkipped`).
  `check:workbook` runs the whole thing on a workbook and on a simulated first-version save, then checks a second run is a no-op.
  It runs when the dashboard loads (`Shell` → `refreshBankTabs`, which also re-reads the lists from the stored sheets), on import,
  **before every save** (`saveWorkbook`), and after applications-tab edits: an earlier version only ran it on import, so a save
  without a re-import wrote no tabs. There is no permanent skip list: Undo is for now; hiding a bank on /coverage leaves it out.
  `npm run fix:workbook -- "file.xlsx" [--dry-run]` applies it to a file directly (backup next to it; refuses if Excel has it open).
  The owner's live file is `~/Downloads/IB Recruiting - Master Spreadsheet (Claude 9-30)_3.xlsx` (saved in place by the dashboard).
- **Applications → tracked banks:** in an applications list (header with Institution Name + Program Type + Submitted Date /
  Application Status, e.g. "Apps (general)"), a row whose Program Type is a summer analyst / associate / intern program and that
  was submitted (a date that isn't "OOPS"/blank, or a status like pending / in process / rejected / accepted) is read by
  `workbook.ts#extractTargets` as a target with `applied: Application[]` (tier from the type; blank / "Bank?" = Investment Bank;
  PE/VC types = Private Equity). Applications are merged per firm, so firms already on OVERVIEW keep theirs. From there:
  the coverage list includes the firm → `computeTabChanges` gives it a tab + OVERVIEW row, and step 4
  (`bankTabs.ts#planCoverageRows`) adds SF / LA / NY rows to the COVERAGE tab (seats "Yes" for offices in the application's
  Target Location, else "Unclear"; contacts; GAP/Thin/OK; a note "Added by Coverage from your … application"). Rows with that
  note stay in step with the application (location typed after the date updates them). /coverage shows an "Applied" badge and a
  "You applied to … but haven't emailed anyone there yet" insight (also in the PE view). Runs on import, and on the grid
  (`SheetGrid` → `actions.ts#syncApplications`, 800 ms after edits stop on an applications tab; it re-reads targets and only
  acts when the firms or applications changed). The store's office-map subscription includes pending patches.
- **Outreach rules are settings** (`settings.outreach: OutreachRules`, Settings → Outreach rules, `components/OutreachRules.tsx`;
  defaults = the owner's in `outreach.ts#DEFAULT_OUTREACH_RULES`): your school / grad school / city / school system / state
  (comma lists, "a+b" = both), hometown (demonym + high schools / towns / area, e.g. "Orange County, Irvine"), heritage word
  (read only from the Comment column), volunteer hooks (match / yours / theirs), sports (match / subject label / yours; off
  while "yours" is empty, so no experience is ever claimed that the user didn't write), and which ties make an MD+ OK
  (`seniorExceptions`, incl. "sports"). `affinityOf(c, rules)` kinds are generic:
  volunteer > sports > hometown > heritage > grad / school > city > system > state > standard. A hometown hit on a place (not
  a school) says "your ties to X" and is flagged (it may be where they work now); no demonym → "UCLA Student from Irvine".
  Sports hooks are flagged for a check too. "Search for them on Find people" (`ruleQuery`) appends an editable
  `site:linkedin.com/in "{bank}" "investment banking" (A OR "B" …)` query (≤ 30 words) to `settings.prospect.queries`.
  `rulesOf` fills rules added later (sports) from the defaults. Subjects use `profile.schoolNickname`
  and the group labels ("Fellow Big Ten Student"); `check:outreach` also renders a Michigan / Chicago / Korean profile.
- **Bank coverage columns = `CoverageRow.stage`:** awaiting (emailed as many people as the cap allows on every desk being
  applied to; cap = `followUp.livePerBank` per desk, or for the bank with no desks), could_max (emailed someone, room left;
  card says "1 of 2 emailed. Email X"), not_reached (contacts, none emailed), cold. `slots = {emailed, max}`. `bucket`
  (reached / ready / cold) still drives the scoreboard.
- **Private equity** is its own segment: desks never apply to PE (`targetAppliesTo`), /coverage has an "Investment banks | Private
  equity" switch (PE view: no plan, coverage without desks), the sheet tab bar and the contacts list have a firm-type filter
  (`components/useFirmKinds.ts`, tier from the workbook's lists).
- **Restore tab links** (sheet toolbar, `sheetLinks.ts#tabLinkPatches`): rebuilds OVERVIEW ↔ bank-tab links an older save stripped,
  as manual patches (the 9-30 workbook had 0; 92 restorable = the original 45 + 47).

## Status / known gaps (as of 2026-09-24)

- Built and `npm run build` passes. The parser was verified on the owner's workbook (106 contacts, round-trip OK).
- Grid (select, delete/insert row, undo, type-to-contact, paste) and the recruiting plan were click-tested on 2026-09-28 against a synthetic
  workbook on a separate origin (127.0.0.1 + `next start`, so the owner's IndexedDB at localhost wasn't touched). Other pages have not been click-tested. No live calls have been made with *real* keys.
  Every provider's key test *was* exercised with fake keys: each rejects cleanly, multi-key fallback reports "All N … keys failed", and the SSRF guard blocks private IPs.
  The owner's Google Client ID was confirmed to exist (auth endpoint answered `redirect_uri_mismatch`, not `invalid_client`).
  Things most likely to need fixes on first real use:
  - Apollo response field names (`matches`, `email_status`, placeholder `email_not_unlocked@…`).
  - Gmail OAuth origin setup.
  - Serper result title parsing (`parseLinkedInTitle`).
- ExcelJS can drop some exotic formatting (charts/pivots) on save. Check a saved copy before trusting in-place save on a new workbook.
- Legacy `(NY)` tabs in the owner's workbook (EVR (NY), LAZ (NY), MC (NY)) are still read. New people always go to the main tab.
  They could be merged into the main tab manually.

## Home = a data dashboard (owner, 2026-12-20: "look more like Process and have pie charts and more graphs")

- `/` (`app/page.tsx` + `components/HomeDashboard.tsx`, numbers in `lib/homeStats.ts`, pure): stat cards with
  12-week sparklines (emails this week, reply rate, people talked to, banks started) → "Your process" (the Process
  tracker's steps with bank counts, a health-color bar and the top 3 banks per step as health-colored chips) → three
  pies (banks by how it's going in Process colors, people by stage, banks by type; each with a count / % table) →
  weekly stacked bars (first emails vs follow-ups; replies vs chats; `weeklyActivity` = one per person per day from the
  ledger, sentAt, followUpLog, repliedAt, counted chats) → top 10 / most urgent banks table + Tonight + funnel. Setup /
  tour cards moved to the bottom. Banks = `useBankViews(false)` filtered like /process (this cycle, no "Other firms").
- Checked 2026-12-20 on the 127.0.0.1 demo in headless Chromium at 1400 and 390 px: no horizontal scroll, console clean.

## Speed + benchmarks (owner, 2026-12-22: "it takes an avg of a minute to finish filling out like half a site"; extension 1.25.0; docs/benchmarks.md)

- **Numbers live in `docs/benchmarks.md`** (`bench:autofill|gmail|ui|site`, `scripts/bench/`, made-up pages, simulated AI): rerun the
  one you touched. Autofill 71 → 6 s (Greenhouse-like), 40 → 15 s (Workday-like); 5 emails 38 → 11 s; cell edit 464 → 54 ms.
- **Autofill in stages:** `plan` (with `stages: true`) answers with the rules' fields at once + a `more` token; `planMore(token)`
  hands over each AI piece as it lands (cover letter only when the form takes one, Jev, written answers, in parallel).
  `finishPlan` records the page once. Older extensions still get the whole plan.
- **No fixed waits in page scripts:** wait for the page (`until` in sites/apply.js, `settled` in background.js, `waitFor` in
  gmailSchedule.js) with a cap. react-select is read / set through its own component (`reactList`, MAIN world, returns null when
  anything looks different → the click path). Options → Speed "careful" (`pace.js`) brings back the visible cursor and 3.5 s
  between AI calls. `pace.js` is imported by node checks: guard `chrome`.
- **Gmail:** `warmGmail` opens the extension's Gmail window when you press Schedule (closed by itself if unused).
- **Same objects = same answer:** parsing is cached per sheet object (WeakMap), as are `contactPatches`, `personItems`, sync text and
  `bankViews` (shared by pages). **So never change a contact / snapshot / patch object in place: replace it.** Sync
  re-reads everything every 5 min as a safety net.
- **The store saves 300 ms after the last change** (≤ 1.5 s; `flushStore` on hide / close, before sync notes what it has, before
  anything reads the saved copy). Anything new that reads the store's IndexedDB key must `await flushStore()` first and use
  `savedText` / `writeNamespace`: a closing tab leaves its last save in localStorage (`coverage:left:<key>`, IndexedDB drops
  writes on the way out), used on the next start only when it's newer than the last save that landed.
- Grid rows are `memo`'d (`GridRow`, handlers through one ref). Dates in lists: `util.ts#dateFormat`, never `toLocaleDateString` per
  row. Long Follow-ups lists draw 50 rows, then "Show more".
- **Other tools:** the popup's "Time a tool here" (`sites/stopwatch.js`) times Simplify / Claude in Chrome / you on any page →
  `apply.races` → Applications → Speed & benchmark, which also flags a site that got slower. **Not measured yet** for either
  tool. **Not run:** real Greenhouse / Workday / Gmail with 1.25.0.

## Navbar = Process menu + Overview; 6 steps; Steps by bank (owner, 2026-12-21; `check:bankstages`, `check:queues`)

- **Bar** (`NavBar.tsx#CategoryBar`): Home, Today (links), **Process** (one wide panel, a column per step: "Step N"
  + title + job + the step's tools with a line each; 6 columns ≥ 1280 px, 3 / 2 below; footer links to Steps by bank and
  Today), **Overview** (`navData.tsx#OVERVIEW`: Process tracker, Application status, Analytics; the old stage 1
  "Openings"), More (Banks, Tracking). Menus open on hover and close on leave; **a click on a title pins it**
  (`pinned`, grey tab) until that title is clicked again, a link is picked (MenuLink `onPick`), the page changes or
  Escape. Hovering other titles while one is pinned does nothing.
- **Steps** (`navData.tsx#STAGES`, 1–6): Cold outreach, Follow-ups, Replies (was Inbox), Status updates, Applications,
  Interview prep. `NAV` = Home, Today, Overview, the steps (search, phone menu, sidebar "Step N · …"). Today's cards
  (`stageDashboard.ts`): `stage` 0 = Overview, then 1–6 in the bar's order. The basics tour points at cat-Home / Today /
  Process / Overview / More.
- **/process tabs**: Board | **Steps by bank** (`components/ProcessByBank.tsx`, `?view=bank`, localStorage
  `process:view`): a row per bank with a compact 6-segment stepper (`BankStep.short`), opening to the record (chevron
  stepper with full titles, Step N checklist + Back / Next step / Open <tool>, Next action + Activity). Rules in
  `lib/bankStages.ts` (pure): 6 steps, Openings folded into Applications' headline ("Opened 12/1: not applied yet");
  `VERTICALS` per bank type (VC: step 5 "Roles (if posted)", unused until there's work; PE / HF / AM / quant notes).
  The 7-column "By step" view was dropped ("not what I meant"); `components/useStageData.ts` stays (Today uses it).
- Checked 2026-12-21 on the 127.0.0.1 demo in headless Chromium: hover opens / leave closes, click pins (stays after
  leaving and while hovering Overview), click again closes, picking a link navigates and closes; 6 columns at 1400 px;
  Steps by bank, Today, the phone menu; 390 px no horizontal scroll; console clean.

## Drafts steps 1–2, step dashboards, Pipeline, Sophomore summer (owner, 2026-12-22; `check:bankstages`, `check:onboarding`)

- **Drafts step 1** (`components/DraftsWrite.tsx`): hooks = a two-option switch in the toolbar ("Coverage picks" / "I
  choose"; `coverage:drafts:mode`); no checkboxes: everyone ready is written unless you Skip them (session only);
  people with no / a bad email or a VP+ title stay in their bank group, in place, with the fix (Find email →
  `openEmailFinder`, Add LinkedIn → editor, Email anyway → `seniorOk`).
- **Drafts step 2** (`components/DraftCheck.tsx`): LinkedIn next to the name (profile, else a name + bank search), a
  first-visit tip to check title / office / school / hook (`coverage:drafts:checkHint`), one "Why this email" line
  (connection, hook, template, Change → pickers + Write it again), a To / Subject / body composer, and a review bar →
  `contact.draftReview {verdict: ok | wrong_hook | incorrect, note}` (cleared by `draftFirstEmails`). The list shows it;
  "Put N in Gmail" = the ones that look good (else all unchecked), ⋯ → "Write N marked again". Checkboxes only on step 3.
- **Nav (Overview menu gone):** bar = Home, Pipeline (/todo, was Today), Process, More. Each step has `id` and a
  dashboard `/steps/<id>` (`components/StepDashboard.tsx`: the step's numbers, a bar of banks by state at this step,
  Needs you (with what to do) / In progress / Not started, and "Past this step" dimmed on the side); the Process menu's
  column titles and Pipeline's cards link there. Inside a step the sidebar adds a 1–6 step rail (`AppNav.tsx#StepRail`).
  Per-bank steps are computed once in `components/useBankSteps.ts` (Steps by bank, step dashboards, Pipeline's bars).
  Process tracker = step 5; Analytics = More → Reports; Applications / Find jobs = More → Sophomore summer.
- **Sophomore summer** (`/sophomore`): programs for the summer before the junior one (`summerOf` = that summer), deadline,
  status, tick → Autofill N (extension `fillJobs`) / Mark applied. Setup's You step asks "Sophomore internship: still
  looking / found" (`recruiting.sophomore`; `onboarding.ts#activeCycles` drops the cycle when found). /process shows only
  junior / full-time cycles (a board switch only with 2+), never the sophomore one.
- Click-tested on the 127.0.0.1 demo: step 2 review marks + Wrong hook picker, I choose pickers, Skip; More menu inside
  the window at 1400; /steps/*, Pipeline, /sophomore, /drafts at 390 px no horizontal scroll; console clean.

## Navigation layouts (View 1 · A / C, View 2) + team colors (owner, 2026-12-22)

- **Layouts** (`lib/navLayout.ts`, localStorage `coverage:nav`, default `1a` (owner, 2026-12-22; revisit with user feedback); picker = profile menu → Layout and
  Settings → Appearance, `NavViews.tsx#LayoutPicker`): **View 1 · A** = top bar + `AppNav.tsx#SideNav` (step list with
  names, then the section's pages); **View 1 · C** = top bar + `NavViews.tsx#RailNav` (dark 56 px rail: Home, Pipeline,
  steps 1–6 as numbers with an amber dot when something's due, ⋯ = peek at More; names only as tooltips) + the section's
  pages next to it (no hints); **View 2** = no top bar: `MainNav` down the left (Home, Pipeline, Process 1–6 with counts,
  More groups that fold) + `SubBar` above the page (the 6 steps as a path, then the section's pages as small tabs; a step's
  dashboard is "Overview"), "+ New" moves to the header. `html[data-nav]` is set by Shell; globals.css moves
  `md:top-[92px]` sticky bars to 48 px in View 2. Phones use the menu in every layout.
- **Process menu (View 1):** each column = numbered circle + step name (opens `/steps/<id>`, its job as the tooltip), tools
  without the hint lines (hints are tooltips).
- **Team colors** (`components/TeamSeats.tsx`): one `--chart-*` color per team (`teamColor`; Tech = TMT, Generalist =
  M&A). `TeamTag` (dot + "SF Tech") on drafts step 1 groups and step 2's header; `DeskSeats` = office code + a dot per seat
  in the team's color (filled = someone waiting / talking, hollow = open) on Step 1's dashboard rows and each bank in drafts
  step 1; `TeamLegend` on Step 1's dashboard. No "missing one in Texas" sentences.
- Checked on the 127.0.0.1 demo in all three layouts (step 1 dashboard, drafts, coverage), 390 px no horizontal scroll,
  console clean.

## Opening alerts (owner, 2026-12-22; `check:openings`)

- **What:** a text (ntfy / WhatsApp) when a bank on your list opens its SA for your summer and you haven't applied, sent by the hourly tick with
  Coverage closed. Once per bank per summer; "just opened" = ≤ 4 days (`FRESH_DAYS`), older ones share one "Already open, not applied yet"
  line (so the first run is one text, not a flood). 8 AM – 10 PM only (`quietHour`): at night nothing is read or sent.
- **Rules** (`lib/openings.ts`, pure): `parseDigest` reads Adventis' plain-text body (three bullet layouts seen Oct–Dec 2026; only bullets count, so
  stories and "expected to open" don't; "Class of 2029" = Summer 2028); `postingFromBoard` needs the summer in the title. `wanted` = your summer +
  `programKind` sa + `isOpeningRole` (stricter than Find jobs: no valuation, S&T, corporate banking, research…). Offices: `deskPick` for that bank,
  else your usual ones; "Multiple Cities" counts. `bookKey` maps names canonBank keeps apart (Citibank, Financial Technology Partners, SMBC).
- **Dashboard** (`lib/openingsWatch.ts`): every sync pushes the watch list (Process board banks, applied or further = `applied`, first names of who you've
  talked to, offices, ≤ 40 boards: `WORKDAY_SITES`, careers links, tracked jobs, Find jobs' learned boards) → `account.openings`; the answer fills
  `coverage.opened` (yours is never replaced). Applying syncs right away. Switch: Reminders → Opening alerts (`alerts.openings`, undefined = on).
- **Server** (`lib/server/openings.ts`, state `openings:<id>`): Adventis hourly (needs Gmail read; 90 days back the first time), boards every 3 h
  (`lib/server/boards.ts#listBoard`, shared with api/jobs/search; host-checked by `lib/boardSchema.ts`). A quiet hour of the day = 1 store read.
  Banks are marked texted before sending and unmarked when no channel took it.
- `programKind`: "… Summer Internship – Early Careers" (Wells Fargo) is an SA, not an insight program. Greenhouse dates = `first_published`.
- Tested 2026-12-22 with a scratch harness (fake store + Gmail serving five real Adventis emails, live Workday boards). **Not run:** a deployed
  tick, a real text. Most boutiques / Oleeo / Oracle banks (Evercore, GS, JPM…) have no readable board: Adventis only.

## Applied texts from the server (owner, 2026-12-22; `check:applied`)

- **What:** the "Applied: Citi, tell them you applied" text (`lib/applied.ts`) used to need an open tab. The hourly tick now reads new application
  confirmations in Gmail and sends it with Coverage closed: within the hour, 8 AM – 10 PM (`quietHour`; later ones go in the morning). Needs
  `gmail.readonly` + ntfy or WhatsApp. Switch: Reminders → Applied texts (`alerts.applied`, undefined = on; governs the browser's text too).
- **Rules** (`lib/appliedWatch.ts`, pure; no AI on the server, keys are never there): `readConfirmation` = received-wording AND nothing that reads like a no,
  a next step, a survey, an unfinished application or an event (rejections open with the same "Thank you for applying", same subject) AND exactly one
  firm on your list (`firmOnList`: sender name → known domain → Workday / Oleeo / iCIMS address → subject → body) AND not an insight program. Doubt =
  no text; the dashboard's own scan still files the email. Tuned on 41 real emails (kept out of the repo; the check has made-up ones in the same wording).
- **Dashboard** pushes `applied {text, banks: [{key, name, applied?, people ≤ 8}]}` with every sync (`serverSync.ts#watchesFor`) → `account.applied`. It also goes
  along when only opening alerts are on, so an opening alert in the same run doesn't call a firm you just applied to "not applied" (`appliedKeys`).
- **Never two texts:** `appliedclaim:<id>:<bookKey>` (NX, 7 days, "server" / "app"). The server takes it before texting and frees it when no channel took the
  text; the browser takes it through `POST /api/server/applied` before texting and skips firms the server has. So one text per firm per week.
- **Server** (`lib/server/applied.ts`, state `applied:<id>`: email ids read, firm / role / date for 30 days, no email text), run before `runOpenings`. A quiet hour
  = 1 store read. `bookKey` moved to `banks.ts`. `gmailTrack.ts#plainText` now drops CSS and decodes entities (Workday mail is HTML-only).
- To-do reminders, the Process board and the job itself are still made by the dashboard the next time it opens.
- Tested 2026-12-22 with a scratch harness (fake store + Gmail). **Not run:** a deployed tick, a real text, the browser's claim call while signed in.

## Store approvals + the ChatGPT / Claude connector (owner, 2026-12-24; `check:mcp`, `check:connect`; docs/store-submissions.md)

- **`docs/store-submissions.md` = the one place** for what to upload, paste and expect at Chrome, Edge, Google (Search + OAuth verification + CASA), ChatGPT
  and Claude. This section replaces what "Claude connector", "Gmail open tracking in the store build" and the extension store notes above say.
- **Search:** `/` is a server page with the landing (`landing/Landing.tsx`, JSON-LD) for signed-out new visitors; `HOME_SCRIPT` (`lib/homeScript.ts`, no
  "use client": the layout imports it) hides it before paint for anyone who has started; the dashboard is `components/HomePage.tsx`. App pages are `noindex`
  in their layouts; `sitemap.ts` lists public pages only. A new app route needs `robots: { index: false }`, a new public one its own canonical + the sitemap.
- **Connector** (`lib/connector.ts` pure, 19 tools; `api/mcp`; `lib/server/oauth.ts`; rules in `lib/oauthRules.ts`): reads and writes the user's
  synced docs directly (`readDocs` / `pushDocs`), so it works without automatic sending; only invites, Gmail's Scheduled folder and cancels need Google.
  Any signed-in user can approve on `/connect` (read, or read + changes). Connections live in `oauthconn:<uid>` (Settings → Account → Connected AI apps);
  a token dies with its connection. Registration by DCR or client-metadata URL (SSRF-guarded). Never returned: email text, keys, `apply` personal info.
- **Why it never connected before:** approval was refused unless automatic sending was on, and signing in from the approval page cut the app's request at
  300 characters. Tokens from before 2026-12-24 don't work; reconnect. `/connect` needs COOP `unsafe-none` (next.config.ts): the app opens it in a popup.
- **Server code can't import a "use client" lib**, even indirectly (its values become references; `reminders.ts` lost its directive for this). Shared pure parts were split out: `newContact.ts`, `chatLog.ts`,
  `processColumns.ts`; `demo.ts` lost its directive.
- **Review login** `/review-login` (`lib/server/review.ts`): on only with `COVERAGE_REVIEW_EMAIL` + `COVERAGE_REVIEW_PASSWORD` (16+). One sample account, reseeded from
  the demo at each sign-in, never reaches Google. The review cases in `plugin/coverage/plugin.json` name demo people: change them together.
- **Skills:** `plugin/coverage` (get-started, daily-plan, prep-for-a-chat, log-a-chat, write-outreach, check-applications, weekly-review) is one folder for ChatGPT
  and Claude. Skills and tool descriptions must not tell the model to use another app or connector (both directories reject it). `plugin/recruitify` = the local .xlsx.
- **Extension 1.26.0:** nothing runs before "I agree" (`extension/consent.js`; raise `DISCLOSURE` when the data changes). Builds: store (default, no Gmail tracking,
  no stopwatch, no test-only code), `--with-gmail`, `--with-agent`. A listing answer, `/extension/privacy`, `consent.js` and the manifest must always agree.
- **Scopes:** Connect Google no longer asks `calendar.events.readonly` (`calendar.events` covers it).
- Tested 2026-12-24: `check:connect` (desktop + 390 px), the official MCP client library against the local build, the store ZIP loaded in Chromium. **Not run:** the real Claude
  / ChatGPT apps, real Google sign-in on `/connect`, Postgres with the new calls, any store's own upload checks.

## Re-approach: suggested times, silent banks, follow-up wording (owner, 2026-12-24; `check:timing`)

- **Why:** the owner picked "Plan 2 with timing": try different days / hours for follow-ups 1 and 2, use what worked at banks of the same caliber, and use the
  open rate to see whether the content needs changing. No single bank has enough
  emails to show a best time, so everything is pooled by bank type (then everyone).
- **`lib/sendTiming.ts`** (pure): `touchesOf` = every cold email before a reply (Gmail ledger, else sheet dates; a date with no time has no hour; met / referred / bounced
  left out; under 3 days old with no reply = not counted). `learnTiming` = an index per weekday and per hour against what emails of that step usually get, shrunk (type →
  everyone → 1). `suggester` = one per batch: about 70% the best slot so far, 30% (or all, under 30 emails to that type) the least tried; never a slot that person
  ignored while another is open; slots others at the bank ignored rank lower; ≤ 8 an hour per zone, and full days spill to the next send days; same answer every
  time (hash, no random). A time is only called the best with 12+ emails and 3+ answers. `isQuietDay` = Dec 23 – Jan 3,
  Thanksgiving Wed–Fri, bank holidays.
- **`planSends` takes `prefer` + `skip`** (nothing passed = as before). `lib/timingRun.ts` reads the store: `planWithTiming` (Coverage's queue + the Gmail list: follow-ups
  only; first emails stay random, that even spread is the data), `timingPlan` (Schedule dialog's "Suggested for each person", the default when every email is a follow-up).
  Someone who opened the last email 3+ times on 2+ days may be followed up from day 4 (`soonerWhenHot` in `notBeforeOf`; `lateSends` uses the usual spacing).
- **/reapproach** (Follow-ups): Silent banks (`lib/reapproach.ts#silentBanks`, one move each: follow up now / change what you say / change when you send / try someone new /
  give it time; opens compared with similar banks only; works with tracking off; people who had every follow-up are never offered again), Best times (per type, with
  ranges), Wording. `?bank=<key>`, `?view=times|wording`. Linked from Cold outreach rows, the bank page, the send window settings.
- **Wording test** (`settings.timing.wording`, off by default): `defaults.ts#FOLLOW_UP_NEW` (one question by email; who else to ask) against the owner's two. `timingRun.ts#followUpFor`
  picks (50/50 by person; always the new one after an open with no answer, not counted in the test) and `contact.followUpWording` records it. Never use
  `followUpTemplate` to choose what to draft: it only returns the usual one.
- Settings: `settings.timing {off, wide, wording}`; `wide` = also Mondays, Fridays, 1–3 PM.
- Later (owner's idea, not built): other users' opt-in counts (needs enough users + a privacy page update), bank campaigns (Plan 3).
- Click-tested 2026-12-24 on the 127.0.0.1 demo at 1400 / 390 px. **Not run:** the owner's real data in the browser, a real follow-up drafted with the new wording.

## What type of meeting: chat, interview or HR screener (owner, 2026-12-24; `check:meetings`)

- **Why:** a first round was counted as a chat (its thank-you was due within 2 hours), and one titled exactly like a coffee chat was an
  interview that only the emails gave away. The type is per MEETING, never per person (the same banker had two chats, then interviewed the owner).
- **Reading it** (`meetingKind.ts#weigh`, rules only): your answer > group / personal / practice rules > signs added up. Interview: title, invite text or their
  email says it, you thanked them "for the interview", a hiring system sent it, they wrote first about a role, HR. Chat: you sent the invite, your own
  cold email started the thread, coffee in the title, "thanks for the chat". Mixed, or "interview" / HR with no round named = `sure: false` = asked, and until
  answered it isn't counted and moves nothing. Emails: `api/server/meetings` (needs Gmail read; 60 days before to 4 after; returns only
  `meetingWords.ts#readMeetingMail`'s reading), once per meeting and once more after it.
- **Records** = `coverage.meetings` (`cm:` docs; `lib/meetings.ts`: `recordMeetings`, `meetingPatches`, `verifyRows`), times in UTC (Google's have an offset;
  compared as text with email dates). `lib/meetingActions.ts#applyMeetings` / `answerMeeting` are the ONLY ways to put one into effect (undo included).
- **Interview:** `contact.interviews`, off the chat count (with its thank-you email), bank to First round / Superday on its summer's board (moves an
  earlier step you'd set, back if you say it wasn't one), thank-you due 2 h after it ends (`THANK_WITHIN`; to-do + a text from the tick), then no nudges, cold
  follow-ups or move-on for them. No interviewer on the invite: people at that firm you thanked within 36 h, else "thank whoever interviewed you".
  HR who only set up a round (`scheduler`) isn't owed one.
- **HR screener:** not a chat; does NOT set First round (that would read as "applied" and drop the reminders to apply). The bank leaves Outreach
  (Filtered banks → HR screener; "Bring back" / "Keep networking" = `coverage.screenOk`).
- **To verify** (`components/ToVerify.tsx`): Pipeline, What you owe, Calendar, Corrections → Chats, a bank's page; one line on Home. Yes / No, No asks what
  it was, says what it changed, Undo. "Already sorted" and every listed meeting have a type menu (`MeetingTypeMenu`).
- The server's texts use the same rules plus the synced types (`account.meetings`, 9 days back to 45 ahead).
- Tested 2026-12-24: 62 made-up events; the owner's own calendar run locally (not in the repo); the 127.0.0.1 demo at 1400 / 390 px. **Not run:** the
  email-reading route and the 2-hour text on a deployed server.

## Phone app (owner, 2026-12-24; `mobile/README.md`, `check:mobile`)

- **`mobile/`** = Expo SDK 58 (React Native, TypeScript, expo-router), its own package / typecheck / eslint (excluded
  from the root tsconfig + eslint). Tabs Home / People / Prep / You; Home = four big tiles (Thank-you email, Info
  session notes, Prep for a chat, Interview prep) + "Owed a thank-you" + "Coming up". Screens: `thank-you` (who → chat or
  info session → "What stood out?" in your words → editable email → Put in Gmail drafts), `sessions` + `session/[id]`
  (start by firm name, add people with what they said → the session's `pending`, the website's confirm flow),
  `chat-prep/[id]` (contact.prep brief + tick-off questions → `prep.asked` / `prep.notes`), `deck/[id]` (flashcards,
  `lib/prepDecks.ts`). Sample data (`lib/demo.ts`) when signed out. Theme = the website's tokens (`lib/theme.ts`).
- **Sign-in** (`src/lib/server/mobile.ts`): `/api/auth/google/start?app=<coverage:// or exp:// redirect>&challenge=<sha256
  hex>` → the usual Google callback → `mauth:<code>` (5 min, one use) → `<app>?code=` → `POST /api/auth/mobile/token
  {code, verifier}` → session token. `users.ts#currentUser` also accepts `x-coverage-session` (no Origin check: a header
  isn't ambient like a cookie); `endSession`, signout and `/api/auth/delete` work with it. Dev login `mobile: true`
  returns the token. `proxy.ts` answers CORS only for localhost origins on the app's routes (Expo's web preview).
- **Drafts:** `POST /api/mobile/draft {to, subject, body, resume}` → Gmail draft via the user's Connect Google refresh
  token (`draftFromPhone`; `mime` like gmail.ts#buildMime; resume read from the synced `blob:resume` parts, gunzipped,
  `decodeResume`). Phone text = `mobile/src/lib/compose.ts` (your `tpl_infosession` or the website's default, the AI
  blank = your note, the website's signature rules). Nothing is ever sent from the phone.
- **Tested 2026-12-24** on 127.0.0.1 (next start + local redis behind an Upstash-REST shim, dev login, Expo web export at
  390 px in headless Chromium): sign-in, pull, owed list, thank-you compose (Gmail step stops at "Connect Google first",
  no Google locally), info session start / add person / write thank-you, prep deck, chat prep tick saved, delete account.
  Server routes by curl: PKCE right / wrong verifier / reused code, bad redirects refused, cross-site cookie writes still
  refused. **Not run:** real Google sign-in from a phone (Expo Go / a build), a real Gmail draft, iOS / Android devices.
  **Before App Store review:** Sign in with Apple (guideline 4.8) isn't built.

## The phone website + steps without "Overview" (owner, 2026-12-24)

- **Why:** "the mobile website looks really good and we can just use that - i'd just simplify things down". Phone =
  under 768 px (`lib/usePhone.ts`; prefer `md:` classes, use the hook where rendering both layouts is heavy).
- **Steps link to their overview:** the "Step overview" pages are gone from `navData.tsx#STAGES`; a step's number /
  name links to `/steps/<id>` everywhere (`stepHref`; side rail, View 1 · C panel, phone menu, Process menu, Pipeline
  cards). `also: ["/steps/<id>"]` keeps the page in its step; `STEP_PAGES` keeps them in global search. Except View 2's tab strip (`SubBar`), which starts with
  "Overview" again (owner, 2027-01-01: on a step's own page no tab was underlined, so you couldn't tell where you were).
- **Phone menu** (`AppNav.tsx#MobileMenu`): Home, Pipeline, the 6 steps (name = overview link) with only their
  `NavPage.phone` pages, one "Settings & more" link (`/settings`, where `PhoneMore.tsx` says it's easier on a computer
  and lists every page the menu leaves out), light / dark, sign in / out.
- **Phone home** (`PhoneHome.tsx`, from `HomePage.tsx`): four tiles (Thank-you email → `/thank-you`, Info session
  notes → `/info-sessions`, Prep for a chat → `/prep`, Interview prep → `/practice`), Owed a thank-you, Coming up.
- **Desktop-only on a phone:** confirming your top 10 (`ConfirmTopBanks`) and meetings to verify (`ToVerify`,
  `VerifyList`, `ToVerifyLink`) render nothing; `DesktopTodos.tsx` (under the header, × = until tomorrow) names them.
- **New pages:** `/thank-you` (who → chat or the info session they were met at → "What stood out?" in your words →
  editable email → Gmail draft via `upsertDraft`; nothing sent; `lib/thankYou.ts`, your `tpl_infosession` word for
  word) and `/practice` (flashcards, `lib/prepDecks.ts` = the phone app's decks).
- **Sideways layouts on a phone:** Process board = steps top to bottom with a "Move" picker (`ProcessPhone.tsx`);
  Coverage map = one Offices column of small squares (`CoverageGrid.tsx#MiniCell`); Info sessions table = Session +
  Status only.
- Checked on the 127.0.0.1 demo at 390 px (home, menu, process, coverage, info sessions, thank-you flow to the
  sign-in stop, practice, settings) and 1400 px (sidebar, step overview): no horizontal scroll, no page errors.
  **Not run:** a real Gmail draft from `/thank-you`, a real phone (iOS Safari / Android Chrome).
- **Same day, round 2** (`check:quickemail`):
  - **An info-session email is not a thank-you** (owner): it's a first email to someone met there. `/thank-you` = chats
    only (`QuickEmail mode="chat"`; owed list without `LABELS.infoSession`); `/session-email` = which session (last 30
    days) → who you met there (`metAt`) → what they talked about (prefilled from the "Met at …" note) → the email.
  - **Session names** (`lib/thankYou.ts#sessionNameOf`, used by `InfoSessionActions#sessionName` too): at a bank always
    "<Bank> Investment Banking Info Session" (no "2028 SA", "Diversity", "(must go)"); clubs / societies keep their title.
    Subject = the owner's "Great Meeting You at {{bank}} Info Session!" (a saved copy on `INFO_SESSION_SUBJECT_V1` moves).
    A chat thank-you uses a template saved as `tpl_chat_thanks` when there is one, else starter wording (not the owner's yet).
  - **Calendar invites in the owner's format** (read off their calendar): "Nathan <> Rohan Coffee Chat" /
    "Nathan (425-…) to call Rohan (415-…) at 2:30 PM PT", the time in YOUR zone (`{{my_time}}`; `{{time}}` = theirs),
    30 minutes. The first defaults count as untouched (`scheduling.ts#schedulingOf`). Same format from the connector's
    `send_calendar_invite` and Twilio texts (`server/invite.ts#inviteTitle`). `/invite` = pick who (replied, no call yet
    first) → `Scheduling.tsx#CallInvite`; a phone tile and Step 3 · Replies.
  - **Smart reply** (`components/SmartReply.tsx`): a disabled "Coming soon" button on the phone home and What you owe.
    When built: drafts only, never sends.
  - Phone home = 6 tiles (Thank-you email, Info session email, Calendar invite, Info session notes, Prep for a chat,
    Interview prep) + Smart reply + Owed a thank-you + Met at an info session, not emailed yet + Coming up. The demo
    has a made-up profile (Alex Kim) and a messy session title (Houlihan Lokey 2028 SA Diversity Info Session).
  - **Two email views to compare** (owner: "i still like the UI u had before … maybe we can A/B test that as well with a
    view selection"; `lib/emailFlow.ts`, localStorage `coverage:emailFlow`, picker `EmailFlowPicker.tsx` on the phone
    home + Settings → Appearance): **Together** (default) = one Thank-you email tile; `/thank-you` = `QuickEmail
    mode="any"`: who (owed thank-yous + met at a session) → "It's for…" (their sessions or a coffee chat; skipped when
    they weren't met at one) → note → email (the session template when a session is picked). **Separate** = the two
    tiles / pages above. The phone menu hides `/session-email` in Together.
- **The Expo app follows the phone website (owner, 2026-12-25: "when i open the expo go session the appearance is not
  updated"):** the website rounds above never touched `mobile/`. Now: Home = the same tiles (Thank-you email, [Info
  session email in Separate], Calendar invite, Info session notes, Prep for a chat, Interview prep) + Smart reply
  "Coming soon" + "Met at an info session, not emailed yet" + the Together / Separate picker (also on You;
  `mobile/src/lib/emailFlow.tsx`, AsyncStorage `coverage.emailFlow`). `thank-you.tsx` takes `only` (Separate = chats
  only), `session-email.tsx` = `only="session"`. `compose.ts` matches the website: cleaned session names, "Great Meeting
  You at {{bank}} Info Session!" (V1 subject moves), `tpl_chat_thanks`, names keep capitals, `inviteText` (owner's
  format). `invite.tsx` → `POST /api/mobile/invite` (`createInvite`, Connect Google's calendar.events; needs a deploy).
- **Same day, the app = the phone website (owner: "the app should look extremely similar to the mobile website …
  slightly complex but still very reasonable to navigate"):** no bottom tabs; every page draws the website's header
  (`mobile/src/components/AppHeader.tsx`: ☰, logo, search → /people, light / dark, you → /settings; the demo bar) and
  the ☰ menu = `mobile/src/lib/nav.ts#STEPS` (navData's phone pages; Rejections & rounds opens the website), with counts.
  Pages: Home (PhoneHome's tiles + lists), /pipeline, /outreach, /followups (Talking / Waiting on replies / Gone quiet by
  bank · office · team), /owed, /sessions, /process (steps top to bottom; `processAt` read from the synced
  `cm:processAt` docs, moving stays on the website), /prep, /practice, /calendar, /people, /settings. Rules in
  `mobile/src/lib/work.ts` (simplified copies of followups / coldSections / outreachBoard). Thank-you = the website's
  QuickEmail steps with the step bar. Sizes / corners follow the website (`theme.ts#type`, `radius`); light / dark =
  `theme.ts#useScheme` (Appearance.setColorScheme only on phones). Checked in the Expo web export at 390 px.

## Smart reply (owner, 2026-12-26; `check:smartreply`)

- **What:** a draft answer to a banker who wrote back, for you to check, then your Gmail drafts in the same thread. **It never sends,
  schedules or drafts by itself** (no unapproved drafts): nothing is written until you press "Write a reply", nothing reaches Gmail until "Put
  in Gmail drafts". `/smart-reply` (`components/SmartReplyFlow.tsx`, `?id=<contact>`; Step 3 · Replies, phone home, a "Reply" button on What you owe):
  who (`useOwedReplies` = `todoRows` kind "reply") → their email → the draft → done (`handledAt`, a history note, "Put them back").
- **Rules first** (`lib/smartReply.ts`, pure, also run on the server): `readReply` = kind + the sentence that decided it. confirm (an exact time:
  yes only if it's free, else your free times and it says so) | offer (your Settings scheduling reply + `freeWindows`) | resume (attached) | answer
  (their question becomes a blank, advice is thanked) | later (+ a `coverage.reminders` reminder) | decline (`lib/decline.ts`, moved out of
  gmail.ts). The kind, time and zone can be changed on the draft; edits it replaces can be brought back.
- **Never invented:** `composeReply` writes fixed wording with `[[AI: …]]` blanks; `finishReply` drops a fill with a time, number, name
  or firm that isn't in their email, your profile or your templates (`ungrounded`) and uses the plain line. No AI key = `[Your answer: <their
  question>]`, and `replyProblems` blocks Gmail until it's filled in. A time the AI read must be in their email too (`withParsed`).
- **Your own wording:** a template named "Reply: confirm / times / resume / thanks / later / decline" (or id `tpl_reply_<kind>`) is used
  instead. Those never count as first-email templates (`lib/replyTemplate.ts#firstEmailTemplates`): use that, not `kind === "initial"` alone.
- **Before drafting** it looks for a newer email from them; a second reply to the same email writes over the first draft (`contact.replyDraft`).
- **Phone app:** `mobile/src/app/smart-reply.tsx` + `POST /api/mobile/reply` (`lib/server/smartReply.ts`: their newest email with Gmail read, else the
  saved text, else paste; calendar busy when connected) → `/api/mobile/draft` with `threadId`, `inReplyTo` (one `<id@host>`, checked), `draftId`. AI on the phone =
  the keys in your synced settings, asked from the server (since 2026-12-27, below). Sample replies in `mobile/src/lib/reply.ts`
  must equal what the lib writes (checked).
- **`?id=` links:** read them with `useSearchParams`. `window.location` still holds the old page's address while a link inside the app draws the
  next page (Reply on What you owe opened the "who" step). Fixed in /invite and the thank-you pages too (a name under "Owed a thank-you" opened "Who?").
- Demo: Rosa (a time), Julian (wants times), Theo (resume + a question), Maya (January).
- **Tested 2026-12-26:** the check (made-up emails of every kind); the 127.0.0.1 demo at 1400 / 390 px and the Expo web export at 390 px (no sideways scroll, console clean); the
  phone's two server routes end to end against an in-memory store and a fake Google: the draft lands in the thread with In-Reply-To, a second one writes over it, nothing is ever
  sent. New demo people push others down the connector's first 25 to-dos, and the store reviewers look for Maya there (`check:mcp`).
- **Not run:** real Gmail (reading, a real threaded draft, the newer-email check), the AI blanks with a real key, a real calendar, a deployed server, a phone.

## Reply alerts: rung when a banker emails you, AI in the loop (owner, 2026-12-26; `check:replyalert`, `check:replyalert:live`; docs/reply-alerts.md)

- **Why:** "often times you need to reply to bankers within 15 minutes … calls me or text me (breaks through silent mode) anytime a banker emails me … then send my
  availability … AI-in-the-loop (at least jev) … if it isn't about availability, just flagging that". Loosens "nothing sends by itself" ONLY for availability replies.
- **Path:** Gmail push (`/api/gmail/push`, needs `GMAIL_PUSH_TOPIC` / `GMAIL_PUSH_SECRET`; else the hourly tick / a sync, `via: "check"`) → `lib/server/replyAlert.ts#alertNewMail` (own history
  cursor `rah:<acct>`, before `trackAccount`) → someone tracked or a bank domain, not a robot / list / out-of-office (`replyAlert.ts#skipReason`), ≤ 3 h old → `replyDecide.ts` → stored sealed
  14 days (`rq:<acct>`) → every channel at once → `/reply?i=<id>`. Anything that fails on the way still rings you.
- **What it's about** (`decideAbout`): the rules + Jev (`ABOUT_QUESTION`, ≥ 70%); your AI model only when they don't agree or a time is unclear. Two of three must agree and one
  must be Jev / a model, else "not sure". Availability → `composeReply` with your real free times in their zone. Other → `replySuggest.ts` with the strongest model you have
  (`keys.ts#replySettings`, `settings.ai.reply` = your pick), rules + made-up examples in `replyExamples.ts` (**the one file to edit when a suggestion sounds wrong**), anything not in
  their email or your profile listed as a note.
- **What may go out without opening the page** (`canOneTap`): sure + availability + calendar read + template-written + nothing to fill in + someone tracked. Then: 2 on the call, only after
  hearing it (1), or the timer (`autoAfter`, default never, QStash `run-reply`, only when an alert reached you). Every send: one claim (`rqs:`), only to `item.from.email`, only
  while their email is still the newest in the thread, calendar checked again for a keypress / timer.
- **Introductions (owner, 2026-12-27: "it should bcc the original and direct message the other person"):** `replyIntro.ts` (pure): `introducedIn` = copied AND named as someone
  to talk to (not an assistant booking a call, not a shared inbox) → To them, Bcc whoever introduced you, same thread (`recipientsOf`; every surface: alerts, website, phone app).
  Fixed opening, then the model's note; asked for times = the template with real ones. Never one press / timer. The routes take a yes / no and use the people stored with the email,
  never an address from the page. Old app builds don't send `canBcc`, so they only get a reply to the sender.
- **"Have you applied?"** = `replyFacts.ts#applicationFact` (Applications list, Process board, `coverage.opened`) for that bank's SA in your summer; nothing on file or a no = `[Your answer: …]`.
- **Replies end "Best,"** (`emailFormat.ts#REPLY_SIGN_OFF`, from the owner's own replies); first emails and follow-ups keep theirs. Advice replies pick up THAT email's advice; vague advice gets a general answer.
- **Channels:** Twilio call (`server/twilio.ts`, `/api/server/twilio/voice`, signature + own phone checked; second ring on no answer, which also gets past Focus), Pushover emergency
  (`server/pushover.ts`), Twilio SMS (off: US carriers block unregistered numbers), and the 9 PM text's channels (`server/texts.ts#sendOn`, moved out of the tick). Push / text never quote the email.
- **Your keys on the server:** `brainsFrom(settings)` reads the synced vault for alerts and the phone's Smart reply only; never logged or returned. That usage isn't in Analytics.
- Smart reply on the website asks the same code (`/api/replies/suggest`, stateless, own headers) unless you pick a kind yourself. A chat that already happened ("great talking today") is `PAST`.
- **Your test:** Reply alerts → Run the test = a made-up email from your Gmail to you (`Coverage test <nonce>`, 30 min), then the real path; only ever writes to your own address.
- `check:connect` and the live check share `scripts/memory-store.mjs`. Locally `appUrl` is `http://localhost:<port>` even when opened on 127.0.0.1 (Twilio signatures cover the full address).
- **Tested 2026-12-27:** the live check (about 50 steps, 1400 / 390 px, no page errors). **Not run:** real Gmail push, a real call / push on a phone, real Jev / model answers, a deployed server.
- **One number for everyone (owner, 2026-12-27: "one shared number through all users"):** `COVERAGE_TWILIO_SID` / `_TOKEN` / `_NUMBER` in the environment (docs/reply-alerts.md § 2). A
  user types their phone and the 6-digit code a call reads out (`api/reply-alerts/phone`, `account.phone` sealed, index `phone:<hash>`, one account per phone). `server/twilio.ts#lineOf` = which
  number rings someone: the shared one once confirmed, else their own Twilio; use it, never `a.twilio`, for calls. The site pays: 25 calls a day per person, a monthly cap, codes
  limited, US / Canada numbers only (`lib/phoneNumber.ts`; +1 Caribbean numbers are refused). Ringing the number back never says who wrote (caller ID can be faked). No texts until it's
  registered (`COVERAGE_TWILIO_TEXTS=1`). Photos by text still need your own Twilio number.
- **Suggested replies learn a voice, not cases (owner, same day: "don't make it so hard-coded but analyze the vibe, warmth, and words used"):** `replyExamples.ts` = how to think about the email, the voice (written from
  how the owner really answers bankers), what must be true, and made-up emails with `thinking` + `reply`. The model never sees the examples' names. This replaces the word-for-word "forwarded your resume"
  example. An introduction opens with the owner's own line ("Thank you, Theo, for connecting me with Jordan; … I'm moving you to bcc to spare your inbox.").
- **Marked up by the owner (2026-12-27, 19 replies):** shorter; no last line that asks for or shows interest in one more thing; "Completely understand" / "No worries" only answer an apology (else "Got it"); calmer than you'd
  think; loose is fine ("Haha - noted, thanks!"). Their own wordings are the examples now, and the plain "later" / "decline" replies follow them. An introduction says what you learned from the introducer
  (`replySuggest.ts#talkedAbout` = your newest chat notes with them, sent to your own model for that note only), or leaves a blank.

## First emails that ask about something on their LinkedIn (owner, 2026-12-26; `check:tailor`)

- **What:** with `contact.profile` captured, the hook paragraph ends in ONE question about one thing on it. It takes the place
  of the "your path from X to Y" clause, so it is still max 2 hooks (tech + one affinity). Nothing specific on the profile =
  the career-path clause as before; no profile = template wording. Volunteer / sports / hometown hooks get no question
  (they had no career-path clause); senior wording gets one only with a real tie (`seniorException`; "Email them anyway" isn't one).
- **Facts** (`lib/tailorFacts.ts`, pure, no AI): `tailorFacts(profile, …)` = deal > startup > career switch > school activity >
  club > cause, your own club (Settings → Profile) first. Each carries the exact `quote` and its `source` section. Never read:
  Activity posts, Recommendations, "People also viewed"; never picked: religious, political, ethnic, health or orientation groups,
  confidential / pending deals, lines with markup or links. A cause is only ever a question; rule A3's "other volunteering" flag stays.
- **Writing:** `questionSlot` = an `[[AI: …]]` blank holding only that quote. `draftSlots.ts#checkFills` / `refusalOf` refuse an
  answer that names or counts something the profile doesn't have, leaves the picked fact, claims an experience of yours, or
  isn't one question; the server checks too (`fullProfile`), and the next model in the chain isn't asked again. Refused / no AI key
  = `plainQuestion` (code, from their own words). The prompt cuts the profile; the checks use the whole one.
- **Kept on the draft:** `draftMeta.tailor {id, kind, fact, quote, source, text, plain?, refused?, picked?}`.
- **E3 / E4:** the split and tags are unchanged (tailored 80/20, journey 70/30), but E3's tailored arm now mostly means "asks a
  question", so don't pool it with career-path emails sent before 2026-12-26. With a question E4-A reads "I'd love to hear how your time at
  UCLA shaped your journey." No AI + a career-path blank = template wording, tagged template (it used to leave a hole in the sentence).
- **UI:** Drafts step 2 → "Why this email" → Asks about (fact, quote, source) with **Use another** (`lib/tailorRun.ts#askAbout`:
  rewrites only the question's words; off while the composer has unsaved edits, gone once it's in Gmail or you edited the
  question). "Write it again" keeps your pick. The connection chip says "· question" (gives way first in a narrow column).
- **Missing profiles:** `outreachRun.ts#draftFirstEmails` reads up to 5 through the extension first (`peopleRun.ts#readProfilesNow`, 20 to
  50 s each, only with its LinkedIn people feature on). More than 5 = "Read N LinkedIn first". `readProfiles: false` on Draft &
  schedule, the bank page's desks and redrafts: the click → scheduled path must not wait for LinkedIn. Never read by the server.
- **Education read too (owner, 2026-12-27; extension 1.26.1):** an integration test with made-up profiles showed that a background
  tab never loads a profile's lower half, whatever the scrolling: jobs came from `/details/experience/`, but schools and clubs were
  lost ("Fellow Bruin" became the standard subject). `sites/linkedin.js#withSections` now opens `/details/education/` as well, only
  when the profile didn't show it (at most 3 pages a person, about 45 s; the 40 a day limit still counts people). Profiles saved before
  this aren't read again. `outreach.ts#profileEducation` starts at the Education heading, not at the first "education" in a post.
- `bench:draft` has 3 question cases (deal, startup, switch). `isVpPlus` moved to `titles.ts` (import cycle); `seniority.ts` re-exports it.
- Phone fix found on the way: the bank page's desk grid had no `minmax(0,1fr)` column, so a long chip made it 570 px wide at 390.
- Click-tested 2026-12-26 on the 127.0.0.1 demo (Omar Haddad at Qatalyst has a made-up profile), 1440 + 390 px, console clean. **Not
  run:** a real model writing the question (`bench:draft` needs keys), the extension reading a real profile, real LinkedIn text.

## Tailored = their career path; email tags (owner, 2026-12-27; `check:tailor`, `check:tags`)

- **"Tailored" now means the owner's own email:** "Your path from {what they did} at {the firm before} to {bank} stood out to me, and seeing how you also went to
  UCLA, I wanted to reach out to learn more." This replaces "the question takes the path's place" in the section above. `tailorFacts.ts#pathFact` writes
  it by code from Experience (no AI): last full-time job before this bank, else an internship; a field only when the title names one, else the firm alone;
  their school when it's their first job (never when the school is the tie). Not shown at the bank now, or nothing before it = template wording, E3 untagged, flagged.
- **A question is off by default:** Drafts step 2 → Career path → "Ask a question instead" / "Use their career path" (`tailorRun.ts#askAbout` swaps only the hook).
- **Wording changed for all first emails:** opener "I hope your week is going well!" (store v13, only if you hadn't reworded it), ask "…I would greatly appreciate the chance to
  connect over a quick call sometime and have attached my resume for reference." for both E1 arms (they differ only in the lead-in). `STORE_VERSION` was stuck at 11
  while the store said 12; it's now the one number both use.
- **Email tags** (`lib/emailTags.ts`, pure): tags come from the email's OWN text, so sent and upcoming emails use the same rules. Categories: Approach ("tailored - v1", "tailored -
  question", "template", "other wording"), Connection in groups (Same uni: "fellow bruin"; Other uni; Background; No tie), Ask, Opener, extras, follow-up wording. Dashboard only, never Gmail labels.
  - Sent: `api/server/sent-text` (server's Gmail read access, a year back, nothing stored) → `emailTagsRun.ts#tagSentEmails` keeps `contact.emailTags` (tags, id, date; no text). Background sync 50 people
    a run (150 on Sync), "Tag sent emails now" on Analytics = everyone. Each person once, then again after a new email, a rule change (`taggerKey`) or a raised `TAGGER`.
  - About to be sent: read live from the draft (Drafts step 2 shows them; Analytics' "Going out" column).
- **When the owner changes the tailored email:** add "tailored-v2" at the top of `TAILORED` with words only the new text has, keep v1. `check:tags` fails while the app writes a tailored
  email no version matches. They can also do it themselves: Analytics → Your own tags (`settings.emailTagRules`; "…" = anything in between).
- **Analytics** is built on tags (see the next section). Under 3 days old with no answer isn't counted. An answer counts for the ONE email it answers (2027-01-01, below). The Email lab can compare by Approach / Connection too.
- Traps: v1 covers October's path emails too (older opener and ask), so compare the Opener / Ask tags as well. Privacy page §3 says sent emails are read for this.
- Tested 2026-12-27: the 127.0.0.1 demo at 1440 / 390 px, the route + tagging against a fake Gmail (28 people, a rate limit, HTML-only mail). **Not run:** the owner's real Gmail (needs a deploy), real LinkedIn profiles.

## Analytics = one card per question, opened and replied alike (owner, 2026-12-27; `check:tags`)

- **Why:** "the current UI is very dubious… % opened and % replied should look similar… separated by section but very similar… a way to expand and see what these mean".
  Before the tags, Analytics compared what the dashboard had *recorded* on the contact (`draftMeta`, `trial`, `followUpLog`), so mail written or changed in Gmail was missing or guessed.
- **`lib/emailInsights.ts`** (pure): `sections(kind, ctx)` → lenses (`of(row)` = the ONE group an email is in, so a stacked bar of them adds up) → `groupsOf` → `Numbers` (sent, replied, opened, each
  a rate with its likely range). First emails: Tailored or template, The hook, What you have in common, When you send, Their job. Follow-ups: Which follow-up, When you send, Who, Where
  (a follow-up takes its tie from the first email, `EmailRow.first`). To add a comparison, add a lens with a `help` sentence; nothing else.
- **Rules:** opened = tracked emails only, per email (`emailOpens`), and one they answered was opened. Under 8 emails (`MIN_EMAILS`) = pale row and slice, never named as best. `takeaway` says "unlikely to be
  luck" only with 30+ on both sides and p < 0.05. Not counted: under 3 days old without an answer, bounced, met / introduced / known first, test contacts with a personal address.
- **`components/EmailAnalytics.tsx`**: an overview (the two numbers, what came of it, emails per week), then one `SectionCard` per section, drawn as picked at the top (next section);
  click = its emails. Help = a side panel (`HELP` + each lens' help + `emailTags.ts#tagHelp` per tag); the "?" on a card opens it there. Keep both numbers drawn the same way.
- **Tagger 2** (tested on 82 of the owner's real sent emails, read only, nothing kept in the repo): new tags "tailored - by hand", "something else you share", older tech and opener lines, "says you applied", "other follow-up";
  "known" people (introduced, met before) aren't cold. A new personalised wording that reads as template = add it to `TAILORED`, raise `TAGGER`.
- The Email opens tab is gone (numbers in the rings; every open is on /tracking).
- Click-tested 2026-12-27 on the 127.0.0.1 demo at 1440 / 390 px, light and dark. **Not run:** the page with the owner's real contacts and opens (needs a deploy).

## "Fellow X" compared fairly; hooks beyond tech (owner, 2026-12-27; `check:tags`)

- **Why:** "compare like fellow bruin vs fellow UC vs fellow California student but… these hooks aren't one-for-one since you can only do it for what they have"; "make this not tech but a lot more general".
- **`lib/tieCompare.ts`** (pure). *Fellow …* tab: each tie against `expected` = what the SAME people would have done with no tie named: a small logistic model with shrinkage (`learnPlain`), learned only from
  emails tagged `tie-none`, on bank type, title, tailored or not, follow-up number; needs 8 such emails. Drawn as an upright line on the bars ("vs N%" on a phone). Never rank ties by their raw rates.
  *Same school, other hook* tab: `audienceOf` = their school (tracker / LinkedIn / the email itself) split by the hook they got. *Broad groups* = the old Same uni / Other uni / Background / No tie.
- "Not emailed" = `waitingByTie`: people in the tracker with that tie (not held back for their title); a row's list has "Write to them" (`/drafts?ids=`) and about how many replies to expect.
- **The hook** starts with "What it's about" (their career, a tie, both, neither). "Line about you" finds every hook in Settings by its own words (`emailTags.ts#hookLines`, tag `about-<hook id>`), any field.
- Not built: an on-purpose test (some alumni get a plain email so there is a real comparison), and numbers from other Coverage users.

## No split pies; the page fills itself in (owner, 2026-12-27; `check:tags`)

- **Why:** "i don't know if i like split pie charts… you can try stacked bar charts like with deepseek usage", "generate 3 mockups for me to choose from", "make sure that this can auto-apply to my data".
- **Two chart styles, both kept** (owner, 2026-12-27: "both styles 1 & 2 are helpful… 3rd display is a bit weird"; `components/EmailCharts.tsx`, switch at the top, `?chart=`, localStorage `coverage:analytics:chart`):
  `results` "Totals" (default: one stacked bar per group, length = emails sent, replied / opened / nothing seen; two cards a row), `weeks` "By week" (stacked columns per week, one color per group, plain
  groups gray, ordered ones one hue). No split or filling pies, no progress rings, no dot-and-range charts on this page.
- **Nothing to press:** opening Analytics (`TagNow`) or a background sync reads and tags everyone not read yet, until done (`emailTagsRun.ts#tagSentEmails` → `emailTags.ts#readInTurns`: 10 people a
  call, waits when Gmail asks to slow down, stops after 3 tries in a row). Only "sync by hand" still shows a link to press. A raised `TAGGER` or a new wording re-reads by itself the same way.
- Needs Connect Google with "View your email messages"; without it the page says so and links there. Opens only exist for emails sent with open tracking on.
- Tested 2026-12-27: 34 made-up people in a browser with a stand-in for the server route (one "slow down", and one run without access). **Not run:** the owner's real Gmail (needs a deploy).

## Comparison with other students, opt-in (owner, 2026-12-27; `check:compare`, `check:compare:live`)

- **Why:** "how do your response rates compare to others? what might be the reasons why?… same people, same subject but diff time, or you just go to different schools… fellow wolverine vs bruin… diff hook same
  person", then "build the opt-in sharing".
- **`/compare`** (`components/Compare.tsx`, linked from Analytics): made-up numbers (`lib/compareExample.ts`, your side too, with the amber "Example numbers" bar) until you share AND at least 5 others do; then
  only real ones. Never put real and made-up numbers next to each other.
- **Sharing is off until you press the button on that page** (`lib/compareRun.ts`, `/api/compare`; `settings.shareCompare` only says whether to ask, the server's record decides). `lib/server/pool.ts`: `pool` hash, random
  student code → their emails, sealed; `poolid:<uid>` links the two and exists only while they share. The banker = `accounts.ts#bankerCode` (keyed hash of the address, which isn't kept). Refreshed on opening the
  page and with the background jobs; an update never starts sharing. Stop sharing / delete account = gone at once. The review login can't share.
- **Nobody ever gets another student's emails, not even without names:** the server answers with `compare.ts#report`. Its rules: groups under 5 students (`MIN_STUDENTS`) not shown, 20 for the chart of students
  (`MIN_CROWD`), and nothing that could be subtracted to a small group (a split needs 5 on BOTH sides, `safeSchools`, whole percents only). Anything added to `report` must keep them. Only `ALLOWED` values are
  accepted, so no typed text reaches others: a new bank type / level / school must be added there too.
- **`lib/compare.ts`** (pure): `compare` = the gap split into reasons that add up exactly (a model learned from the OTHER students' emails × how much more of each thing you do; the rest = "Everything else").
  `bySchool` = what naming the school ADDS over a plain email to the same kind of people: never rank schools by raw rates; `schoolNote` only calls a school different when it clearly is. `sameBanker` = two
  students, one banker, one thing different, one pair per banker. `lib/logit.ts` is the shared model (also behind the "Fellow …" tab).
- What's shared changes = update "What would be shared", privacy §3 + §9 and `legalUpdated`.
- Tested 2026-12-27 with the built site, an in-memory store and made-up students (1400 / 390 px, light and dark). **Not run:** Postgres, a deployed server, real students.

## Store review path (owner, 2026-12-28; `check:flow`)

- **The reviewers' steps are run on the real store ZIP before each upload:** agree → review login → Autofill on `/agent-practice` → Add to tracker. The popup and the
  worker both refused every page of our own site, the practice form included: `settings.js#isDashboardPage` is now the one test for that.
- The sample account has a made-up My info (`demo.ts#applyProfile`), so Autofill has something to type.
- `linkedinCapture.ts#headlineIn`: a captured profile starts with the person's name, which was saved as their title without an AI key.
- **Not run:** real LinkedIn, real application sites, the store's own upload checks.

## Only cold emails count as cold; Thank-yous and All emails (owner, 2027-01-01; `check:tags`)

- **Why:** "people who reply to thanksgiving emails & extra replies to my emails shouldn't count… people who respond to thank-you emails post-interview… this should be purely analytics for cold-email". Anyone who
  EVER wrote back made their first email "answered", a holiday note read as a cold email, and someone who wrote first about an interview counted as a cold success.
- **`lib/emailTimeline.ts`** (pure) is the one place that says what each email was (`EMAIL_KINDS`) and which email a reply answers. Cold = you wrote first and nothing had happened yet; the first reply, chat, interview,
  event, introduction or other kind of email ends it for good. A reply answers the last email before it (same thread first), once. So a reply to follow-up #2 is not a reply to the first email (`EmailRow.later`).
- `emailRows` = cold only (Email lab, Comparison, Home's reply rate use it); `everyEmail` = all kinds. Rows are known by `EmailRow.key`, never `contact:step`. `sendTiming.ts#touchesOf` leaves out the same emails.
- `tagSent` reads the kind from the words (holiday, interview thanks, intro, "Referred by"); `contact.emailTags.replies` = the dates they wrote (`api/server/sent-text`, `replyTracking.ts#realReplies`: no out-of-office,
  calendar answers or list mail). `TAGGER` 3 = everyone is read again the next time Analytics opens. Not read yet = the tracker's dates, as strict as they allow.
- **/analytics tabs** (`?tab=`): Cold emails (with one line on what was left out) | Thank-yous (chat or interview, length, asks something, how soon) | All emails (every kind, how you got in touch, how fast they answer) | AI usage.
- "Replied" people on Bank coverage, Rolodex and the firm score still means "ever wrote back": those are about the relationship.
- Tested 2027-01-01: 82 of the owner's real sent emails (read only, not in the repo), the server route against a stand-in Gmail, the demo at 1440 / 390 px. **Not run:** the page with the owner's real account (needs a deploy).

## Application emails, daily digest email, where you applied (owner, 2027-01-01; `check:asks`, `check:digestemail`, `check:digestemail:live`)

- **Why:** "application emails - when i applied to a firm and need a referral from a person… one of the 5 bankers from BofA"; "a daily digest… via an email (at like 9:30 PM)… more cost-efficient than
  text"; "how do i see which banks i applied to… make sure it can auto-update the process tracker tab".
- **Application emails** (`/application-emails`, Step 5; `lib/applyAsks.ts` pure, `useApplyAsks`, `askActions.ts`): ONE reminder per FIRM, never per person: an SA application for your summer (sent in, no
  interview / answer yet, ≤ 90 days) and nobody you've talked to there has heard. It picks who to ask (introduced you > talked > wrote back; never HR, where your own Rolodex filing beats the title) and counts the others. Goes quiet by itself when your
  Gmail conversation shows an email after that day that says you applied; no answer in 7 days = the next person; an email that doesn't say so is shown, not counted. Yours: "Not needed here" /
  "I already told X" (`coverage.asks`, `cm:` docs). It replaces the old "Tell X you applied" reminder per person, and that person's check-in while it's owed.
  - Words = template `tpl_applied` ("I applied (referral)", the owner's wording; never offered as a first email). **Never write "referring me" / "refer me" in it**: `rolodex.ts` reads that as them referring you.
  - On What you owe, Pipeline, the 9 PM text, the "Applied" text (links open the email), the digest and the connector. Drafts only, never sent.
- **Digest email** (`lib/digestEmail.ts` pure, `lib/server/digestMail.ts`; switch + preview on Reminders, `settings.digestEmail {on, at}`, off by default): from your own Gmail to you, same list as the 9 PM
  text (`lib/server/night.ts#gatherNight` is the one place both read from), works with no text channel. The hourly tick sets a QStash alarm for the minute (`run-digest`, signed); a missed one goes with the next
  tick; `digestmail:<id>` = the day it went (freed when Gmail refuses). Nothing to do = no email. Like the text, it's only as fresh as the last open tab.
- **Where you applied:** Process tracker's first line ("Applied today: … (their email)", `AppliedLately.tsx`), and Application status has an Applied column + "Applied, newest first" (`?view=applied`).
- **Process tracker bugs fixed:** a firm's "Application Update" confirmation that names no role (Bank of America's) wasn't in the Gmail search, and a job with the role "Application" counted as no
  program, so the bank stayed in Watching / Networking. Applications found 4–45 days late move their bank too (no late text), and a known bank that isn't on your list is added (`applied.ts#banksToAdd`).
- Tested 2027-01-01: the checks above, the 127.0.0.1 demo at 1400 / 390 px (console clean). **Not run:** real Gmail (the scan on real confirmations, a real digest email), a deployed QStash alarm, Claude in Chrome
  (no signed-in browser in a cloud session), whether phones notify you about an email you sent yourself.

## Rolodex sorts itself: networking, interviewers, HR (owner, 2027-01-01; `check:rolodex`, `check:meetings`)

- **Why:** "can you also auto-organize the rolodex? i'm okay if you include HR people & people i got interviewed by… but just note it down so i have a clearer stats/numbers on it".
- `rolodex.ts#circleOf` puts everyone in exactly ONE of: networking (then Referred you / Talked / Replied), Interviewed you (you only know them from the interview, even if they never wrote), HR & recruiting
  (title, a screener call, or only interview-scheduling emails). So `rolodexStats` adds up. Someone who answered your outreach, chatted or referred you BEFORE the interview stays under networking ("+N from networking").
- Interviews ahead, or ones Coverage isn't sure about (To verify), don't count. Still left out: shared inboxes, people you removed.
- Your own filing (⋯ → Move to …) = `contact.rolodexAs`, beats the rules; "Sort automatically again" clears it. Grouped by how you know them or by bank (`sectionsOf`); the CSV has "How you know them" and "Interviewed you".
- **"Who interviewed you?"** (`meetings.ts#withoutInterviewer`): interviews where only HR or nobody is on the invite. Pick a person or add one → `meetingActions.ts#addInterviewer` → `MeetingRec.added`, kept when the calendar is read again.
- These counts are the Rolodex's only: Bank coverage and the firm score still count replies as before.
- Click-tested on the 127.0.0.1 demo at 1440 / 390 px. **Not run:** the owner's real contacts.

## Email tracking: your Sent folder decides (owner, 2027-01-01: "45 seems like a very low number"; `check:opens`; extension 1.26.2)

- **Why so few:** (1) since ids carry a day (2026-12-04) two private copies of the id test (`applyBridge.ts`, `extension/tracking.js`) still wanted the old shape, so every
  email sent from Gmail was refused, image and all; (2) the extension asked for its key before the page was listening, the request was lost, and a key older than a day
  isn't used; (3) /thank-you, the phone app and reply alerts never added an image; (4) the draft sweep skipped replies that quote a tracked email; (5) drafts to people outside the tracker never got a
  sent date. **One id test: `pixel.ts#PIXEL_ID_RE`** (twin in `extension/pixel.js`; the check fails on a copy).
- **Sent folder = the truth:** `api/server/sent-pixels` (Gmail read; no text returned, nothing stored) → `sentPixels.ts#reconcileSent` (pure) → `sentPixelsRun.ts`. The image inside a sent email proves it's tracked: missing entries
  are added (with the opens already waiting as a stub), dates / `messageId` / kind filled in. Runs on opening /tracking (≤ every 10 min), in the background jobs and on "Check for opens". First run goes back to when tracking began (≤ 120 days).
  New code that makes an email only has to put the image in.
- **Not tracked** (chip on /tracking, "N of M sent"): emails without an image and why; kept per browser (`coverage:sentPixels:v1:<user>`), never synced. It also feeds the breakdown's "outside Coverage".
- **Quoted images** (`mimePixel.ts#pixelsIn`): an image inside a quoted copy belongs to the older email. Ours goes above the quote, and older ones are taken out.
- **Server-written emails:** `draftSweep.ts#trackRaw` (phone drafts, reply alerts) when tracking is on.
- **Extension:** requests wait for the page's `ready`; open Gmail tabs are taken over after an update; the key lasts 14 days and is re-checked after one.
- **Can't be tracked:** written and sent on a phone's Gmail app, plain text, anything already sent without an image.
- Tested 2027-01-01 with a scratch harness (built site, in-memory store, a stand-in Gmail with 139 made-up emails, the packed Gmail-tracking extension on a stand-in compose window). **Not run:** the owner's real
  mailbox through the new route, the extension on live Gmail, a real phone.
