# The 7 stages (owner's product vision; the planning doc)

Coverage is an adaptive networking + application CRM for any job or internship search (IB first, then PE, VC, hedge
funds, asset management, quant). It recommends which firms to target and email based on which applications just
opened / closed and when they're likely to, which firms have traction, and which you're already strong or "cooked" at.

The app is organized by these stages (owner, 2026-12-17; on the nav bar since 2026-12-19). Each stage is a menu on the
bar, its tools are the menu's pages, and Today shows one card per stage (`src/lib/stageDashboard.ts`). The nav source
of truth is `src/components/navData.tsx#STAGES`; keep this file and that list in step.

| # | Stage (bar label) | Its job | Tools on the bar today | Today's card |
|---|---|---|---|---|
| 1 | Application overview (**Openings**) | When each firm is open / likely to open; where to focus networking by likely open date | Process tracker (`/process`), Application status (`/applications?tab=status`) | firms in interviews · applied · networking · top firms opened |
| 2 | Cold outreach (**Outreach**) | Find the contacts and draft first emails in your voice from your templates | Outreach home (`/outreach`), Find people (`/find`), First-email drafts (`/drafts`), Templates (`/templates`) | first emails ready · need an address · emailed this week |
| 3 | Inbox warrior 1: responsiveness (**Inbox**) | On top of every conversation (reply within 15 minutes), thank-yous, invites on the move, info sessions, notes after calls | What you owe (`/owed`), Replies & thank-yous (`/think`), Conversations (`/ongoing`), Info sessions (`/info-sessions`) | replies owed · thank-yous owed · check-ins due |
| 4 | Inbox warrior 2: proactivity (**Follow-ups**) | The follow-ups per person, and smarter re-approach strategies when a firm isn't responding | Follow-ups due (`/followups`, incl. "Send them word for word"), Scheduled emails (`/outgoing`) | follow-ups due · scheduled · waiting on a reply |
| 5 | Smart coordinator (**Updates**) | Every update relayed automatically (scanning) and by hand (the failsafe): rejections, rounds, dates; re-prioritizes 2–4 | Corrections (`/corrections`), Rejections & rounds (`/applications?tab=status`) | chats to confirm · reminders due · referral steps |
| 6 | Applications this year (**Apply**) | Find roles and mass-apply (experimental) | Applications (`/applications`), Find jobs (`/applications?find=1`) | to apply to · due this week · submitted |
| 7 | Interview / coffee-chat prep (**Prep**) | Get ready for calls and interviews; log how they went | Coffee chat prep (`/prep`), Calendar (`/calendar`), Activity log (`/log`) | calls this week · chats to log · info sessions |

**Home** (`/`, the charts dashboard) is the first tab on the bar (owner, 2026-12-21), then Today.
**More** (not a stage's work): Overview (Analytics), Banks (Coverage map `/coverage`, Rolodex, Spreadsheet;
bank and person pages count here), Tracking (Email tracking, Reminders / 9 PM text, Clean inbox). The profile menu
keeps Settings, the Chrome extension, Admin and email settings (Gmail labels, Email lab).

**The stages on the Process tracker (owner, 2026-12-21, "try 2 versions the user can toggle"):** `/process` has three
tabs (remembered per browser, `?view=`): Board (banks dragged Watching → Offer), **By bank · 7 steps** (each bank's 7
stages as a stepper, opening to a record with that step's checklist, next action and activity; steps adjust to the
kind of firm: VC's step 1 is "Fund watch" and Apply is unused until a role is posted; `src/lib/bankStages.ts`) and
**By step · 7 columns** (the stages as columns in the More menu's style: numbers, next thing, tools, who's waiting).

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
4. **Follow-ups:** re-approach strategies when a firm isn't responding (campaigns, emailing 3–4 at a time) instead of
   only "7+ days, email again"; one follow-up for small funds. Brainstorm with the owner.
5. **Updates:** ask before changing a banker or an application ("We think this is a rejection from KKR. Right?");
   interview round dates typed in directly; first round+ / rejected firms drop out of 2–4 (partly done).
6. **Apply:** background role search (cron); hide mass-apply for PE / VC.
7. **Prep:** meeting-detection signal-vs-noise test; a post-chat recurring reminder (maybe its own tool); interview
   prep beyond coffee chats.

Cross-cutting: an in-app "report a problem", an activation measure for new users (first batch scheduled in session
one), Google verification before more than 100 users, keys / costs for users without their own Apollo / AI keys.
