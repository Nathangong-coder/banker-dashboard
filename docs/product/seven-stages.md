# The 7 stages (owner's product vision; the planning doc)

Coverage is an adaptive networking + application CRM for any job or internship search (IB first, then PE, VC, hedge
funds, asset management, quant). It recommends which firms to target and email based on which applications just
opened / closed and when they're likely to, which firms have traction, and which you're already strong or "cooked" at.

The app is organized by these steps (owner, 2026-12-17; on the nav bar since 2026-12-19; regrouped 2026-12-21). The
bar's Process menu has a column per step listing its tools, and Today shows one card per step plus Overview
(`src/lib/stageDashboard.ts`). The nav source of truth is `src/components/navData.tsx#STAGES` / `#OVERVIEW`; keep this
file and those lists in step. (The file name still says seven: 6 steps + Overview.)

**2026-12-21 (owner):** Openings left the steps and became the **Overview** menu (Process tracker, Application status,
Analytics); Follow-ups moved before Inbox; titles got clearer. The bar is Home, Today, **Process** (one wide menu, a
column per step), Overview, More. Today keeps a card for Overview plus one per step.

| Step | Title (bar) | Its job | Tools | Today's card |
|---|---|---|---|---|
| — | **Overview** (was "Application overview / Openings") | Where every firm and application stands; when each firm opens | Process tracker (`/process`: Board, or Steps by bank), Application status (`/applications?tab=status`), Analytics | firms in interviews · applied · networking · top firms opened |
| 1 | **Cold outreach** | Find the contacts and draft first emails in your voice from your templates | Outreach home (`/outreach`), Find people (`/find`), First-email drafts (`/drafts`), Templates (`/templates`) | first emails ready · need an address · emailed this week |
| 2 | **Follow-ups** (was Inbox warrior 2: proactivity) | The follow-ups per person, and smarter re-approach strategies when a firm isn't responding | Follow-ups due (`/followups`, incl. "Send them word for word"), Scheduled emails (`/outgoing`), Re-approach (`/reapproach`: silent banks, best times, wording) | follow-ups due · scheduled · waiting on a reply |
| 3 | **Replies** (was Inbox warrior 1: responsiveness) | On top of every conversation (reply within 15 minutes), thank-yous, invites on the move, info sessions, notes after calls | What you owe (`/owed`), Replies & thank-yous (`/think`), Conversations (`/ongoing`), Info sessions (`/info-sessions`) | replies owed · thank-yous owed · check-ins due |
| 4 | **Status updates** (was Smart coordinator) | Every update relayed automatically (scanning) and by hand (the failsafe): rejections, rounds, dates; re-prioritizes 1–3 | Corrections (`/corrections`), Rejections & rounds (`/applications?tab=status`) | chats to confirm · reminders due · referral steps |
| 5 | **Applications** | Find roles and mass-apply (experimental) | Applications (`/applications`), Find jobs (`/applications?find=1`) | to apply to · due this week · submitted |
| 6 | **Interview prep** | Get ready for calls and interviews; log how they went | Coffee chat prep (`/prep`), Calendar (`/calendar`), Activity log (`/log`) | calls this week · chats to log · info sessions |

**Home** (`/`, the charts dashboard) is the first tab on the bar, then Today.
**More** (not a step's work): Banks (Coverage map `/coverage`, Rolodex, Spreadsheet;
bank and person pages count here), Tracking (Email tracking, Reminders / 9 PM text, Clean inbox). The profile menu
keeps Settings, the Chrome extension, Admin and email settings (Gmail labels, Email lab).

**Each bank's steps (owner, 2026-12-21):** `/process` has two tabs (remembered per browser, `?view=bank`): Board (banks
dragged Watching → Offer) and **Steps by bank** (each bank's 6 steps as a stepper, opening to a record with that step's
checklist, next action and activity; steps adjust to the kind of firm: VC's Applications step reads "Roles (if posted)"
and is unused until one is; `src/lib/bankStages.ts`). A 7-column "by step" view was tried and dropped the same day.

Rules the pages follow (owner + council of test users, 2026-12-18; `docs/superpowers/specs/2026-12-18-one-job-per-page.md`):
one real job per page, one place per job, lists you finish kept apart from records you keep (the Rolodex stays), one
next step per person computed in one place (`src/lib/queues.ts`).

## Open work per stage (keep planning here)

1. **Openings:** predicted open dates per firm from past cycles; "focus networking here" ranking by likely open date;
   sector-specific steps (VC has no "applications open"; PE on-cycle vs off-cycle). Season-aware Today header (Dec
   check-ins, Jan–Mar applications and interviews, Apr–Jun offers, summer quiet mode).
2. **Outreach:** tips on when / whom to email from past trends; "are you cooked with this banker" (clubs etc.; to
   develop, controversial); a zero-data first win for a new user (pick 3 firms → suggested people → first batch); a
   last check before a batch goes to Gmail's Scheduled folder (greeting name, address, guessed email).
3. **Inbox:** smart replies (not trusted yet); one-press invites on the move; info-session reminders with locations;
   prompts to log notes after sessions / calls / rounds so thank-yous and post-session emails can be drafted. Chunky:
   may split in two.
4. **Follow-ups:** (re-approach page, suggested times and a wording test: done 2026-12-24) campaigns, emailing 3–4 at a time, instead of
   only "7+ days, email again"; one follow-up for small funds. Brainstorm with the owner.
5. **Updates:** ask before changing a banker or an application ("We think this is a rejection from KKR. Right?");
   interview round dates typed in directly; first round+ / rejected firms drop out of 2–4 (partly done).
6. **Apply:** background role search (cron); hide mass-apply for PE / VC.
7. **Prep:** meeting-detection signal-vs-noise test; a post-chat recurring reminder (maybe its own tool); interview
   prep beyond coffee chats.

Cross-cutting: an in-app "report a problem", an activation measure for new users (first batch scheduled in session
one), Google verification before more than 100 users, keys / costs for users without their own Apollo / AI keys.
