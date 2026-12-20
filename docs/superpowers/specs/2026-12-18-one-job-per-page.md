# One job per page (owner + council of test users, 2026-12-18)

## Why
The owner: "don't remove rolodex — good to have that set of contacts stored and accessible"; "putting them all in one
page will make the page too messy/complicated — each page should only have 1 real job." Five test users (a skeptical
PE/VC junior, a phone-first sophomore, a club recruiting chair, a newcomer using a screen reader, a junior with 300
contacts) reconsidered it and agreed: the mess isn't page count, it's ONE job spread over several pages that disagree
about the same person (To-do, Warm follow-ups, Cold outreach, Outreach home, Outgoing all answer "who do I email?",
with different answers: the Goomer bug). Rules they converged on:

- **R1 One job per page**, named in the title. If the name needs "and", it's two jobs.
- **R2 One place per job.** Before adding a page, check whether its main button already lives on another page; if so
  it's a section or a filter, not a page.
- **R3 Queues vs references.** A queue is work you can finish ("nothing left" is its happy empty state). A reference
  is records you keep (Rolodex, Banks, a bank, a person) and is never empty. Never mix them.
- **R4 One next step per person, computed in one place** (`src/lib/queues.ts`): every to-do lands in exactly one queue;
  anything already on its way is only on Scheduled.
- **R5 Plain words** (no founder jargon), counts in link text (screen readers read them), status never color-only.
- Keep the CRM feel (docs/DESIGN.md: record pages, dense tables, one brand button per header, no KPI-tile rows, no
  subtitle lines under headers: the owner asked for one-row headers on 2026-11-29) and the bank page as the hub.

## Page map (each page = one job)
| Page (route) | Its one job | Was |
|---|---|---|
| **Today** (`/todo`) | Clear what you owe people already talking to you: replies, thank-yous, check-ins, chats to confirm, referral steps, reminders. One line each for the other queues ("6 follow-ups due → Send emails"). | To-do, Warm follow-ups' suggestions |
| **Send emails** (`/outreach`) | Get cold emails out: first emails (find → email → draft → schedule) and follow-ups due. | Outreach home (+ Cold outreach's Due list) |
| **Scheduled** (`/outgoing`) | See what's going out and when; change or cancel it. | Outgoing, Cold outreach's Scheduled |
| **Banks** (`/coverage`) | Where you stand with every firm (display as grid / board / list). | Bank coverage, Process |
| **A bank** (`/bank?key=`) | Everything at one firm and the next step there. | — (the hub) |
| **Rolodex** (`/rolodex`) | Find anyone you know and how you know them. Nothing to do here. | Rolodex (kept) |
| **A person** (`/person?id=`) | One person's whole history. | — |
| **Prep** (`/prep`, `/calendar`) | Get ready for your next call or interview. | Prep |
| **Applications** (`/applications`) | Apply to roles and track each application. | Applications |

Still reachable, out of the main bar (tools for one job each, under "More" / the profile menu): Find people, Drafts,
Cold outreach (follow-up history + calendar), Warm follow-ups (who's on the list and why), Conversations, Process
(board), Spreadsheet, Info sessions, Activity log, Analytics, Email tracking, Clean inbox, Reminders, Settings,
Corrections, Admin. No route is deleted.

## Plain words (R5)
desk → "team & office" (or just "SF Tech"); live / awaiting → "waiting on a reply"; moved on → "stopped, no reply";
hand-off / "To schedule in Gmail" → "scheduling in Gmail…"; Held (VP+) → "too senior to email first"; planned
connection / hook (as a user label) → "what you have in common"; Cold outreach → "Follow-ups"; Warm follow-ups /
Things to think about → "People who wrote back"; Superday stays but gets "(final round)" the first time on a page.

## Not now (recorded)
Club mode (shared club view of banks): needs consent from members and can't expose bankers' replies; later.
Season-aware Home (Dec check-ins, Jan–Mar applications): next. Sector-specific stages (PE/VC): next.
