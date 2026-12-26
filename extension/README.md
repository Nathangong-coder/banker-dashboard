# Coverage browser extension (Chrome + Edge)

One Manifest V3 extension that runs in both Chrome and Edge. Plain JavaScript, no build step: the files in this folder
are what the browser runs. Built one part at a time (owner, 2026-10-21):

1. **LinkedIn → Coverage** (done): on a profile or People search you're viewing, the toolbar button sends it to the
   dashboard. "Add to tracker + find email" (1.1) adds or updates them and looks up emails with no review step
   (`src/lib/autoCapture.ts`; a search adds only AI-screened matches at a known firm, never MD+ without a tie); "Just
   open…" goes to Coffee chat prep / Find people as before. The store version never browses LinkedIn by itself (the opt-in LinkedIn job search in part 4 is test-build only).
2. Granola → Coverage (next): send the note you have open (transcript + summary) to the Activity log, matched and graded.
3. **Application autofill** (done, 1.1): on any other page, "Autofill this page" fills the form from Applications → My
   info, uploads your resume and drafts open answers in your voice. It never submits. How it works:
   - `background.js` runs it: `sites/apply.js#scanForm` reads the form (activeTab, granted by the popup click) → the
     list goes to your open Coverage tab through `content/dashboard.js` (a content script on the dashboard's own pages
     ONLY) → `src/lib/applyBridge.ts` plans every value there (`src/lib/apply.ts#planFill`, rules from your info;
     open questions → `api/apply/answer`) → `fillForm` types them in and shows a review box.
   - Your application info never lives in the extension; the dashboard tab must be open (it's opened if not).
   - Guards: password / SSN / bank / card / DOB fields never filled (checked in the dashboard and again in the page);
     hidden, off-screen and clipped fields skipped; consent / certification boxes and salary left for you; sensitive
     answers (work authorization, EEO, address, contact) only by rule, never by the AI, which never sees them; the AI's
     answers must match a scanned question id and, for choices, one of its options (checked on the server and in the
     worker); a site that's neither a tracked job nor a known application system needs a second click; LinkedIn is
     refused; the page itself can't message the extension; a redirect while the AI writes aborts the fill.
   - 1.2: custom dropdowns (opened to read their choices, then closed) and typeahead boxes (type, wait for the
     suggestions, click the best match: exact > prefix > initials like UCLA > shared words) are filled. On Workday,
     after "Allow Coverage on myworkdayjobs.com" (optional host permission, one site at a time; Chrome usually closes
     the popup while asking, so click the icon again), "Fill the next pages too" presses Next by fixed rules
     (`clickNext`: forward words only, anything like submit / apply / sign / withdraw refused, Workday's own next
     button preferred) and stops at a required question it can't answer, at AI drafts, at an error the site shows,
     at the review page, or after 10 pages. Forms embedded from an allowed application site are scanned with
     `allFrames`; others get an "Open the form in its own tab" button.
   - LinkedIn job pages: "Track this job" (`captureLinkedInJob`, read-only) → `/applications#job=` → a tracked job with
     the description (for AI answers) and the employer's apply link when LinkedIn shows it.
   - Tested end to end in headless Edge with the unpacked extension against a mock form with traps (hidden fields,
     SSN, password, certification box, prompt-injection text): see the 2026-10-24 notes in CLAUDE.md.
4. **Fill selected, saved logins, LinkedIn job search** (1.3, owner 2026-10-24):
   - **Fill selected** (dashboard → Applications, tick jobs): the dashboard sends `fillJobs` through the bridge
     (`content/dashboard.js` relays only `fillJobs` / `focusJob` / `linkedinJobs`; `background.js#fromDashboard`
     checks the sender is the dashboard address in Options). Each job opens in a "Coverage" tab group
     (`tabGroups`), and `drive()` takes it from the job page (`startApplication`: Workday's Apply → Apply Manually by
     their `data-automation-id`s, Lever's /apply link) through sign-in to the form, fills it page by page
     (`continuePages` in batch mode: AI drafts don't stop it) and reports `fillStatus` back. It needs access to the
     site: Options → "Allow all application sites" (all of `APPLICATION_SITES` in one prompt). A tab waiting for you
     to sign in or create an account carries on by itself once the page isn't a login page (`tabs.onUpdated`).
   - **Watch it work** (default on): one tab at a time, in front of you; `fillForm` scrolls to each field, types it
     letter by letter and shows a banner with Stop (`data-coverage-stop`; Stop only stops Coverage).
   - **Saved logins** (`vault.js`, off by default, Options): AES-GCM with a PBKDF2-SHA-256 (600k) key from your
     PIN; the key lives in `chrome.storage.session` (memory only, not readable by content scripts). `loginFor`
     returns a login only for the exact origin; `signIn` re-checks the origin in the page, needs exactly one visible
     password box, and presses only Workday's sign-in button or a single "Sign in / Log in / Continue" button. It
     never goes to the dashboard, the AI or a server; it never creates accounts; Chrome's own passwords can't be read.
   - **LinkedIn job search** (test build only; Options section between `<!-- agent:start/end -->`, optional
     `https://www.linkedin.com/*` stripped from the store build): opens a Jobs search in your browser, reads the
     list (`readLinkedInJobs`), then each job page (`captureLinkedInJob`) 6-14 s apart, max 25 a run and 60 a day,
     stops at any sign-in / checkpoint page, and sends each to the dashboard's finds (`foundJob`). The owner
     accepted the account risk (LinkedIn's User Agreement forbids automated access, even from your own browser).
   - **LinkedIn people search** (1.21, test build only, its own Options switch `linkedinPeople`, same optional
     LinkedIn access; owner 2026-11-27): the Outreach home's "Find people on LinkedIn" sends `findPeople` (people
     search URLs only, `cleanSearches`) → one search per bank × office × search hook in a background tab, 5-12 s
     apart, ≤ 60 searches a day (`liPeopleDay`) → `sites/linkedin.js#readLinkedInPeople` (cards as {slug, lines}) →
     the dashboard's `peopleFound` (src/lib/peopleRun.ts), whose `enough` answer skips that office's remaining
     searches. `readProfiles` reads `/in/<slug>/` pages (`readLinkedInProfile`, ≤ 40 a day) into `profileRead`.
     `stopPeople` stops either. Never clicks Connect / Message / Follow; stops at any sign-in or checkpoint.

## How an extension "controls" a website

- **Popup** (`popup.html/js`): the panel that opens from the toolbar icon. It's a tiny web page that belongs to the extension.
- **Running code on a page**: `chrome.scripting.executeScript({ target: { tabId }, func })` injects a function into the tab
  and returns its result. That function can read the page (`document`), and it could click or type too. Here it only reads.
- **Permissions** (`manifest.json`) decide what that's allowed to do:
  - `activeTab`: access to the current tab only, and only after you click the extension. No access to other tabs or sites.
  - `scripting`: lets the popup inject the function above.
  - `storage`: saves the dashboard address (`settings.js`).
  - `tabGroups`: puts Fill selected's tabs in one group.
  - We avoid `host_permissions` (e.g. `https://*.linkedin.com/*`), which would let it run on those sites without a
    click. Broad host permissions mean a slower, stricter store review and a scarier install warning.
- **Content scripts** run on matching pages automatically. The only one in the store build is the bridge on the dashboard's own pages.
- **Handing data to the dashboard**: the popup opens `https://<dashboard>/prep#li=<data>`. The part after `#` isn't
  sent to a server by the browser. The dashboard validates it, and saves who you add in your Coverage account (`src/lib/linkedinCapture.ts#parseCapture`).

## Try it locally (unpacked)

**Chrome:** `chrome://extensions` → turn on **Developer mode** (top right) → **Load unpacked** → pick this `extension` folder.
**Edge:** `edge://extensions` → turn on **Developer mode** (left) → **Load unpacked** → same folder.

Pin it (puzzle-piece icon → pin), open a LinkedIn profile, click the Coverage icon → **Send profile to Coverage**.
After editing any file, press the extension's reload ↻ on the extensions page (and reload the LinkedIn tab).
To point it at a local dev server: right-click the icon → **Options** → `http://localhost:3000`.

## Package it

```bash
npm run pack:extension                  # the store build → dist/coverage-extension-<version>.zip (upload this one)
npm run pack:extension -- --with-gmail  # store build + Gmail open tracking → …-gmail.zip
npm run pack:extension -- --with-agent  # everything → …-agent.zip (load unpacked for testing, never upload)
```

The store build asks for `activeTab`, `scripting`, `storage`, `tabGroups`, and one application site at a time as optional
access. The script fails if any test-only code or permission is left in it.

Bump `"version"` in `manifest.json` before every store upload (the stores reject a version they've already seen).
`dist/` is git-ignored.

## Publishing (Chrome Web Store + Edge Add-ons)

Steps, listing text and every review answer to paste: **`docs/store-submissions.md`**. They describe the store build only.
When what the extension reads or sends changes, change all four together, because reviewers compare them: `consent.js` (raise
`DISCLOSURE`), `/extension/privacy`, the listing's privacy answers, and `manifest.json`.

## Version notes

### 1.27.0: application portals (2026-12-26; test build only)

- Options → "Check my application portals" (`portalCheck`, asks for `*.myworkdayjobs.com` + `*.myworkdaysite.com`, the same access as
  "Application sites"; turning it off doesn't take that access away). The dashboard's Applications → Status → "Check portals" sends
  `checkPortals`; `background.js#checkPortals` opens each Candidate Home (`PORTAL_URL` only) in an unfocused window of its own, one after another,
  and reports `portalRows` / `portalStatus` to the tab that asked (`homeOf` + `runId`), then closes it.
- `sites/workdayStatus.js#readWorkdayStatus` is read only: rows by `data-automation-id` (columns by their headings), both the Active and Inactive
  tabs, every page (Workday shows four at a time). Its `press` can only click the section's fold, its tabs and its pager: never anything in a row, so
  the action menu that holds Withdraw is never opened.
- Signed out: one try with your saved login (`vault.js`) when it's on and unlocked, else the tab stays open ("Sign in needed", ≤ 6 at once) and
  `tabs.onUpdated` reads it once you're in. Never creates an account; no login goes to the dashboard. `quiet` (once a day) types nothing and leaves nothing open.
- The store build has none of it (`LAB_FILES` + `FORBIDDEN` in `scripts/pack-extension.mjs`) and otherwise equals 1.26.0.

### 1.26.0: ready for review (2026-12-24)

- Asks for agreement before it reads anything (`consent.js`, `welcome.html`; shown on install and in the popup, withdrawn in Options).
- Three builds from one folder, cut by markers (`lab:`, `gmail-track:`, `extra:`): see `scripts/pack-extension.mjs`. The store build has no
  test-only code at all, and by default no Gmail open tracking or stopwatch: both are a second purpose to a reviewer, and Gmail
  adds "personal communications" to the data it handles. `--with-gmail` builds it with tracking if you decide to submit that.

### 1.19.1

- Email open tracking (test build): emails sent from Gmail's compose window carry Coverage's tracking image, with
  ✓ / ✓✓ marks in Sent; your own views aren't counted. Tracking IDs now carry the day they were made, so opens stop
  being recorded after 60 days.

### 1.18.0

- Lighter and faster: the worker remembers your Coverage tab instead of asking every open tab on every message,
  background fills default to 2 at once (Options → Application sites, 1–4), finished Workday tabs may be freed by
  Chrome's memory saver, the resume wait after an upload ends when the site is done reading it, and screenshots use
  Chrome's fast capture.
- Fill selected opens the application from any job page's own "Apply" / "Apply now" / "Start application" (a link
  opens in the same tab; never Easy Apply or "Apply with LinkedIn / Indeed"); the AI agent is told to do the same.
- **Auto mode** (test build, Options, off by default): Apply pressed from the toolbar button too, accounts created
  with saved passwords that stay unlocked on this device, consent / privacy / certification boxes ticked, unknown
  sites filled without the check, page after page. Still never presses the final Submit.
- Store build: nothing new to declare (no new permissions; Auto mode isn't in it).

### 1.5.0

- **AI agent finishes applications** (test build): Fill selected runs the rules (+ resume upload) first, then the
  model picked in the agent test bench (`agent/agent.js` fill mode, `FILL_SYSTEM`) reads the page (screenshot when the
  tab is in front), adds experience entries, answers the rest from the dashboard's `agentBrief`, presses Next, and
  stops at the final submit (`fillGate`: submit / send / sign → stop; create account / delete / sign out → refused).
  No navigating, Enter never submits a form, phone / email / street / ZIP go as {{tokens}} the worker swaps in.
  Options: "Let the AI agent finish applications", "Fill applications on any site" (optional `<all_urls>`).
  The store build ships a stub `agent/agent.js` (`runAgent = null`; `pack:extension` checks it).
- **Readers fixed against the live sites (2026-10-26):** LinkedIn's new search (`/jobs/search-results/`) cards are
  `[componentkey="job-card-component-ref-<id>"]` (25 per page, `&start=` pages); job pages: title / company from the
  tab title, description after "About the job", the bank's link from the Apply link's `?url=`. Handshake cards are
  `[data-hook="job-result-card | <id>"]` (company / title / type / location); job pages: firm = first line, "More"
  pressed, description from "Job description" to the employer section; "Apply externally" is a button that opens a
  blank tab first, so the worker waits for the bank's address.

### 1.4.0

- **AI job review** (dashboard side, works with every source): finds are reviewed against Applications → Find jobs →
  "What jobs I want"; Apply jobs are added under "Added by AI" (Keep / Remove; Remove asks why → a rule).
- **LinkedIn reader** (test build): reads job ids from the search cards (`data-job-id`, `currentJobId=`), pages 2, 3…,
  skips ids the dashboard already has, 30 per run / 90 per day, every page load has a time limit.
- **Handshake reader** (test build, new Options toggle, optional `https://*.joinhandshake.com/*`): same pattern
  (`sites/handshake.js`). Fill selected on a Handshake posting presses "Apply externally" and fills the form it opens
  (same tab for a link, the new tab for a button); Handshake's own Apply is left for you.
- Fill selected takes up to 50 jobs; the dashboard texts a summary (WhatsApp) when the batch is done.
- Store build: unchanged permissions (LinkedIn and Handshake are stripped by `pack:extension`).

### 1.3.2

Bug fixes only: (1) a resume upload hidden behind an "Attach" / "Upload resume" link (a file input with no label) was
reported as "Unlabelled field" and not filled; the scan now labels it from the text around it. (2) Workday sets
aria-hidden on the whole page while a popup is open, so the scan found "No form fields"; when that hides every field it
scans again without the aria check (size / position / clipping checks still keep traps out), and an empty scan now says
what it saw. No new permissions;
review answers same as 1.3.1. `npm run pack:extension` → `dist/coverage-extension-1.3.2.zip`.

### 1.25.0: speed (owner, 2026-12-22)

- Fields from My info are typed as soon as the page is read; AI answers follow as each is ready. Waits end when the page is
  ready instead of after a fixed time. Workday dropdowns are no longer skipped when a page is read twice.
- Options → **Speed**: fast (default) or careful (the cursor travels to each click, 3.5 s between AI calls).
- Popup → **Time a tool here**: a stopwatch for any tool that fills the page (Coverage, Simplify, Claude in Chrome, you). It counts
  fields; it never types or clicks. Numbers go to Applications → Speed & benchmark when you press Save.
- No new permissions. Reviewer note for the store: the stopwatch runs only when clicked (activeTab) and sends the tool's
  name, the site's hostname, two times and two counts to the user's own dashboard; no field values.

### 1.24.0: Gmail open tracking (owner, 2026-12-13; since 1.26.0 only in the `--with-gmail` and test builds)

If the `--with-gmail` build is ever submitted, `/extension/privacy` needs its Gmail section back. New optional host permission `https://mail.google.com/*`, asked only when the user turns the option on.
A compose that already carries a Coverage image (a Coverage-made draft, or one the server's draft sweep tracked) is left
alone on Send. Paste-ready answers:

- **Permission justification, `mail.google.com` (optional):** "Adds an invisible tracking image to emails the user sends
  from Gmail and shows open marks in the user's Sent folder. It reads the compose window and Sent list pages only (never
  the inbox or other messages), and sends the recipient, subject and tracking ID only to the user's own Coverage
  dashboard. Asked only when the user turns on 'Track opens of emails I send from Gmail'."
- **Data usage:** tick Personal communications (recipients + subject of tracked emails) and Website content.

### Gmail open tracking

`sites/gmail.js` + `tracking.js` + `pixel.js`: Options section "Gmail open tracking" (optional `https://mail.google.com/*`).
`pack:extension` checks the switch, the script and the permission are all in the store build. Turn on:
Options -> "Track opens of emails I send from Gmail" (needs the Coverage tab to have Settings -> Email -> Sending -> Track opens
on). It adds the tracking image to the compose window you send from (new, reply, forward, Schedule send), reports the send
to the dashboard, and marks your Sent list (check = tracked, double check = opened). Your own views are recognized, not counted.
Live Gmail selectors are not yet checked against the real site (see CLAUDE.md "Email open tracking").
