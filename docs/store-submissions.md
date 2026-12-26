# Getting approved: Chrome, Edge, Google sign-in + Gmail, Search, ChatGPT, Claude

What to upload, what to paste and what can go wrong, checked against each store's rules on 2026-12-24. Files come from
`npm run pack:extension` and `npm run pack:chat` (in `dist/`).

**Order:** deploy this version → 1. Search Console → 2. extension (Chrome, Edge) → 3. domain + Google verification → 4. ChatGPT and Claude
directories. Using the connector yourself needs only the deploy. A custom domain, if you get one, changes 1, 3 and 4, so decide first.

## 0. Before anything

- [ ] Deploy to production. `/extension/privacy`, `/connectors` and the consent text must be live before a reviewer opens them.
- [ ] Vercel → Settings → Environment Variables (Production), then redeploy:
  - `COVERAGE_REVIEW_EMAIL` and `COVERAGE_REVIEW_PASSWORD` (a made-up email and 16+ characters): turns on the test login at `/review-login`. It
    signs in to a sample account with made-up people, refilled at every sign-in. It never reaches a real account. Remove both to turn it off.
  - `OPENAI_APPS_CHALLENGE`: the code ChatGPT's portal gives you in step 4.
- [ ] Read mail sent to the contact address in `src/lib/site.ts`. Every store writes there.

**Custom domain (recommended, about $10–15 a year).** Google verifies apps only on a domain you own, and nobody but Vercel owns `vercel.app`.
After adding one in Vercel: change `SITE.url`, the address in `extension/manifest.json`, `settings.js`, `consent.js` and `pack-extension.mjs`, the
plugin files in `plugin/`, and the redirect addresses in Google Cloud. Then redirect the old address, and repack.

## 1. Google Search

| What Search Console said | Why | Now |
|---|---|---|
| Alternate page with proper canonical tag (7) | Every app page named the home page as its original | Only public pages are listed; each names itself |
| Crawled, currently not indexed (3) | App pages reach Google as an empty loading screen | The home page is now a real page; app pages say noindex |
| Page with redirect (1) | An old address that forwards | Expected. Left out of the sitemap |
| Blocked by robots.txt (4) | `/api/` links | Expected. They should never be indexed |

1. search.google.com/search-console → your property → **Sitemaps** → enter `sitemap.xml` → Submit.
2. **URL inspection** → paste the home page → Test live URL → **Request indexing**. Repeat for `/extension` and `/connectors`.
3. **Pages** → open "Alternate page…" and "Crawled…" → **Validate fix**.

Later, app pages will show as "Excluded by 'noindex' tag". That's intended. Indexing takes days to weeks and is never guaranteed.

## 2. Extension: Chrome Web Store and Edge

Upload `dist/coverage-extension-1.27.0.zip` (never the `-agent` or `-gmail` one). It is the 1.26.0 store build with a new version number: 1.27.0
only adds the portal check to the test build, so every answer below still holds.

### Chrome, step by step

1. chrome.google.com/webstore/devconsole → sign in with the account that owns the listing. 2-step verification must be on.
2. **Account** tab: contact email verified; trader status answered.
3. Open **Coverage** → **Package** → **Upload new package** → the ZIP. A version still in review has to be cancelled first.
4. **Store listing**: paste the description below. Category: Workflow & Planning. Replace the screenshots (1280×800): the popup on a LinkedIn
   profile, a filled application with the review box, the Applications page. Use the demo's made-up people, never real ones.
   `npm run assets:extension` draws one screenshot and the promo tile.
5. **Privacy**: paste every answer below. **The live listing says it collects nothing. That was true for 1.0.0 and is false for this version**, and a
   mismatch is a common reason for rejection.
6. **Test instructions**: paste the block below with the review login.
7. **Submit for review.** Expect a longer review than usual: the permissions changed.

### Edge

1. partner.microsoft.com/dashboard/microsoftedge → register (free) → **Create new extension** → the same ZIP.
2. Properties: category Productivity, privacy policy "Yes" + the address, website, support contact. Then the listing text, one screenshot and the 300×300 logo.
3. Notes for certification: the same test instructions. Submit. Reviews usually take up to seven business days.

### Answers to paste

**Single purpose**

> Coverage moves recruiting information between the page the user is on and their own Coverage account. On LinkedIn it saves the profile, search or job they are viewing to their recruiting tracker. On a job application it fills the form from the information they saved there. The user reviews and submits every application.

| Permission | Justification |
|---|---|
| `activeTab` | Reads the current tab only after the user clicks the toolbar button: the LinkedIn page they are viewing, or the job application form they want filled. |
| `scripting` | Runs the packaged functions that read the page the user clicked on, and type the user's saved answers into that form. It never submits a form. |
| `storage` | Keeps the user's settings, their agreement to the data disclosure, a summary of the last fill until the browser closes, and, only if turned on, application-site logins encrypted with the user's PIN. |
| `tabGroups` | Puts the application tabs the user picked with "Fill selected" into one labelled group. |
| Host: banker-dashboard-three.vercel.app | A content script on the extension's own web app only. It passes the user's commands and saved answers between the extension and their open Coverage tab. |
| Optional: application sites | Requested only when the user presses Allow, one site or all of them: needed to fill a multi-page application as its pages change, several applications the user picked, or a form embedded from that system on an employer's page. |

- **Remote code:** No.
- **Data usage, tick:** Personally identifiable information · Health information (only a disability-status answer, if the user saved one) · Authentication
  information (only logins the user saves, encrypted) · Location (home address) · Website content.
- **Don't tick:** Financial, Personal communications, Web history, User activity.
- **Certify all three:** not sold, not used for unrelated purposes, not used for creditworthiness.
- **Privacy policy:** `https://banker-dashboard-three.vercel.app/extension/privacy`

**Description**

> Coverage saves the bankers and jobs you find to your recruiting tracker, and fills job applications from the information you saved.
>
> ON LINKEDIN
> • Add the person whose profile you're viewing to your tracker in one click
> • Send the people on a search page to Coverage to review
> • Save a job to your applications
>
> ON JOB APPLICATIONS
> • Fill your contact details, education, work authorization and resume from what you saved in Coverage
> • Go page by page on Workday, with your permission
> • Draft open questions from your own writing samples, if you add an AI key
> • Fill several applications you picked, each up to its review page
>
> YOU STAY IN CONTROL
> • It reads a page only when you ask, and shows what it reads before you agree
> • It never presses Submit. You check every answer and send it yourself
> • It never fills Social Security, bank or card details
> • Optional saved logins are encrypted with a PIN only you know
>
> You need a free Coverage account. People, jobs and answers are kept in your own account. Not affiliated with LinkedIn, Workday or any employer.

**Test instructions**

> 1. Open https://banker-dashboard-three.vercel.app/review-login and sign in with [COVERAGE_REVIEW_EMAIL] / [COVERAGE_REVIEW_PASSWORD]. The account has sample data.
> 2. Install the extension. A page explains what it reads; press "I agree, turn Coverage on". Before that it does nothing.
> 3. Open https://banker-dashboard-three.vercel.app/agent-practice, a practice application on our site that sends nothing. Click the Coverage icon → Autofill this page. It fills the fields and shows what it left for the user. It doesn't submit.
> 4. Open any LinkedIn profile, click the icon → Add to tracker. The person appears in Coverage.

### Risks

| Risk | What was done |
|---|---|
| "Single purpose" | Gmail open tracking, the stopwatch and every experimental feature are out of the store ZIP |
| Undisclosed data | One disclosure with an Agree button before anything runs; the policy, listing and code now say the same |
| Unused permissions | The build fails if a test-only permission or file gets in |
| LinkedIn's rules (still open) | Only reads the page you're on, when you click. LinkedIn's terms still restrict tools like this, and a complaint could take the listing down |
| Saved logins (still open) | Kept, off by default, encrypted. If a reviewer objects, removing them is the quickest fix |

A rejection email names the rule. Fix exactly that and resubmit; you get one appeal per violation, so don't spend it before fixing.

## 3. Google sign-in, Gmail and Calendar (OAuth verification)

Today people can sign in, but connecting Gmail shows "Google hasn't verified this app", and Google stops at 100 users in total. Basic sign-in isn't
restricted. Verification removes both. **You need your own domain first.**

### Steps (console.cloud.google.com, the project that owns the client ID)

1. Verify the domain in Search Console with the same Google account (Domain property, DNS record).
2. **Google Auth Platform → Branding**: name Coverage; the logo (`public/icon-512.png`, saved at 120×120); support email; home page `/`; privacy policy
   `/privacy`; terms `/terms`; your domain under Authorized domains; developer contact.
3. **Audience**: External, In production.
4. **Data access**: list exactly the scopes in the table. One that's requested but not listed, or listed but unused, sends it back.
5. **Clients**: JavaScript origin = your site. Redirects = `/api/auth/google/callback` and `/api/server/google/callback`. Remove old and localhost ones from the production client.
6. **Verification Center** → submit branding first (a few days), then the scopes with the text below and the video.
7. After the restricted scopes pass, Google sends you to a security assessment (CASA), repeated every year. Google charges nothing, the lab does: published
   prices run from about $500 to $1,000 for the usual tier, and $3,000+ for the higher one. Google picks the tier. Wait for its email before paying anyone.

Expect about 2–3 days for branding, 10 days for sensitive scopes, and 6 weeks or more for restricted ones.

### Scope answers to paste

| Scope | Kind | Why it's needed, and why nothing narrower works |
|---|---|---|
| `openid email profile` | basic | Sign in, and show which account is signed in. |
| `gmail.compose` | restricted | Creates and updates the outreach drafts the user reviewed, with their resume attached, and sends a draft at the time the user picked. `gmail.send` can't create or update drafts, which users want to check in Gmail first. |
| `gmail.readonly` | restricted | Finds replies, bounces and thank-yous from the people the user is networking with, so the tracker shows who answered and who is due a follow-up. `gmail.metadata` can't search by sender or read the reply the user opens in Coverage. |
| `gmail.modify` | restricted | Only when the user turns on Gmail labels or presses Archive in Clean inbox: adds labels to outreach threads and archives the ones the user ticked. `gmail.labels` can create labels but can't put them on messages. |
| `calendar.events` | sensitive | Creates the coffee-chat invite the user confirms, and reads their events to show upcoming chats and remind them to say thank you. |
| `calendar.freebusy` | sensitive | Offers call times when the user is free, without reading event details. |
| `documents.readonly` | sensitive | Reads the notes document the user linked to a conversation, to prepare for the next one. |
| `drive.metadata.readonly` | restricted | Finds the notes document that belongs to a conversation, by title. |

**Recommended:** leave the last two out of the first submission. They serve one small feature, and Drive adds a second restricted product to
justify. Pasting a document link does the same job. To do that, remove `DOCS_SCOPES` from `authUrl` in `src/lib/server/google.ts`, and hide "Link Google Docs".

### Video (unlisted YouTube, 3–5 minutes, English)

1. The home page and its address. Click Sign in with Google; show the consent screen with the app name, and the client ID in the address bar.
2. Settings → Account → Connect Google. Open the full list of permissions slowly enough to read.
3. Compose: write a draft, put it in Gmail, open Gmail, show it there. Schedule one to yourself.
4. Read: Follow-ups → Sync, and a reply that shows up as Replied.
5. Modify: Gmail labels → Preview → Apply, then the label in Gmail.
6. Calendar: reply with times (free/busy), send an invite, show it in Calendar.
7. Settings → Account: disconnect Google, and Delete my account.

Use a test Gmail account with made-up people.

### What gets apps sent back

- A home page that only asks people to sign in. **Fixed:** `/` now explains the app without an account.
- A privacy policy without the Limited Use sentence, or silent on AI. **Fixed:** `/privacy` has both, and says Google data isn't used to train AI models.
- Extra scopes. **Fixed:** `calendar.events.readonly` is no longer requested.
- Human reading of Gmail data, ads, or selling it. The app does none of these. Keep it that way.
- Sending Gmail text to an AI provider: allowed for features the user sees, with disclosure. It uses the key the user added.
- Tracking pixels in email: allowed, but reviewers may ask. It's off by default and described in the policy.

## 4. ChatGPT and Claude

One connector address, `https://banker-dashboard-three.vercel.app/api/mcp`, serves both. Nineteen tools, OAuth sign-in, and seven shared skills in `plugin/coverage`.

### Use it yourself now (after the deploy)

The steps are on `/connectors`. If you added Coverage to Claude before, remove it first: old connections don't carry over.

### Claude directory

1. claude.ai/directory/manage (any paid plan) → submit a connector → paste the address and connect it. The 19 tools fill in by themselves.
2. Listing: name `Coverage`; one-liner: "Your networking and internship tracker: follow-ups, coffee-chat prep and deadlines."; category Productivity;
   documentation and support `/connectors`; privacy `/privacy`; icon `plugin/coverage/assets/logo.png`; description = `longDescription` in `plugin/coverage/plugin.json`.
3. Example prompts: "Who should I follow up with today?" · "Help me prepare for my call with Priya." · "Which application deadlines are coming up?"
4. Authentication: required, OAuth with dynamic registration. Leave client ID and secret empty.
5. Run every tool once in a chat (the form asks you to confirm it), tick the seven policy boxes, submit. Then press **Publish** once it's approved.
   Don't put the test login in the form; reviewers ask by email.
6. Skills: submit `plugin/coverage` as a plugin in the same portal, from the GitHub repository, and pair it with the connector.

### ChatGPT directory

1. platform.openai.com → Settings → Organization → verify your identity.
2. Record a short video of the five test prompts, unlisted. Then `npm run pack:chat -- --demo-url <video address>`.
3. platform.openai.com/plugins → new plugin → upload `dist/coverage-chatgpt-1.0.0.zip`. Fix anything it lists.
4. **MCPs**: copy the domain code → Vercel `OPENAI_APPS_CHALLENGE` → redeploy → Verify. Then connect the server and sign in with the review login.
5. **Review details**: login address `/review-login`, the review email and password, "Sample data, no codes needed". The test cases, links and release notes come from the ZIP.
6. Run all eight test cases with the review login, then Submit for review. Approval doesn't publish it: press Publish after.

**Risks:** the sample data must match the test cases (`npm run check:mcp` runs every tool they name on the same made-up people). Raise `version` in both plugin manifests for each upload.
If the address changes after publishing, both directories need an update.
