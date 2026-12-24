---
name: daily-plan
description: Turn the user's Coverage to-do list into a short plan for today. Use when they ask what's due, who to reply to or follow up with, what to do today or tonight, or for a morning or evening rundown.
---

# Plan the day

1. Call `list_todos` (`within_days: 0` for "today", 7 for "this week").
2. Group what comes back in this order and leave out empty groups: replies owed, thank-yous owed, follow-ups, check-ins, reminders and the rest. Overdue items come first in each group.
3. One line per person: name, bank, what to do, how late it is. Don't repeat the reason when the group already says it.
4. If there are more than ten, show the ten most urgent and say how many are left.
5. End by offering one next step: write the most urgent message, or mark something as already done.

When the user says they did one ("I thanked Maya already"), call `complete_todo` with that item's key. For "remind me in January", call `add_reminder` with a date. Never mark something done that they didn't mention.
