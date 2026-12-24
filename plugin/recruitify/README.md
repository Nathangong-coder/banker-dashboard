# Recruitify (by Coverage): plugin for Claude Code and Cowork

Claude works on your IB recruiting tracker (.xlsx) the same way the Coverage dashboard does, without uploading it anywhere.

## What's inside

**Skills** (Claude uses them by itself; you can also type them):

| Skill | Use it to… |
|---|---|
| `/recruitify:update-tracker` | look people up, set a status, tick Referral?, fix a team / office / title / email |
| `/recruitify:record-chat` | log a coffee chat or call (from Granola, a transcript, or your notes), grade it, update the row |
| `/recruitify:tag-chatted-emails` | label Gmail threads `Chatted` → `Follow-up - Good` / `OK` / `Bad - Ghost` |
| `/recruitify:follow-up-planner` | see who's due, when to send (Tue–Thu, 9–11 AM their time, 6–8 days), draft follow-ups |
| `/recruitify:schedule-in-gmail` | with Claude in Chrome, put Coverage's drafts into Gmail's own Schedule send at their times (never presses Send) |

**Tools** (`coverage-sheet`, runs on your computer with Node 20+): `find_workbooks`, `set_workbook`, `list_contacts`,
`get_contact`, `update_contact`, `log_chat`, `grading_rubric`, `chatted_people`, `due_followups`.

**Connector** (`coverage`, your Coverage account): used here for the drafts waiting to be scheduled in Gmail
(`emails_to_schedule`, `confirm_scheduled`). The first use asks you to sign in to Coverage and press Allow. Everything
else it can do, and how to add it to ChatGPT or Claude without this plugin: https://banker-dashboard-three.vercel.app/connectors.

**Which plugin?** `coverage` works on your Coverage account and runs anywhere. This one works on the .xlsx on your computer.

## Install

Claude Code:

```
/plugin marketplace add Nathangong-coder/banker-dashboard
/plugin install recruitify@recruitify
```

Cowork / Claude desktop: Customize → Plugins → Add marketplace → `Nathangong-coder/banker-dashboard` → install
**recruitify**.

Then say "set up my tracker". Claude finds your .xlsx files and asks which one is your tracker.

Tagging emails needs Claude's **Gmail** connector, and pulling chats needs the **Granola** connector (Customize →
Connectors). Granola's free plan gives notes from the last 30 days; full transcripts need a paid Granola plan.

## Safety

- Only the cells a change needs are written. Before saving, the tool checks that every other cell is unchanged, and it
  keeps the 15 most recent backups in `.coverage-backups` next to the workbook.
- Close the file in Excel before a change (Excel locks it). The Coverage dashboard can stay open: it picks up the change.
- Gmail labels are applied only after you confirm the list. Nothing is ever sent, archived or deleted.
- Your data stays on your computer and in your own Gmail/Granola accounts; the plugin has no server.
