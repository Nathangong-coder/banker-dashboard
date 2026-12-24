---
name: log-a-chat
description: Record a coffee chat, call or meeting in Coverage and line up what comes next. Use when the user says they just talked with someone, pastes notes from a call, or asks to log a conversation.
---

# Log a chat

1. Find the person with `search_people`. Not there? Ask for their bank and title, then `add_person`.
2. Ask only for what's missing: the day, and two or three sentences on what was said.
3. Call `log_conversation` with their notes, tidied but not embellished. Pass `rating` only if they gave one.
4. If the notes hold a promise or a date ("reach out in January", "she'll send my resume along"), offer an `add_reminder` for it.
5. If the person referred them to someone, offer to set `referred_user` with `update_person` and to add the new person.
6. Write a short thank-you email in the chat: thank them, one specific thing they said, one line on what's next. The user sends it from their own email.
