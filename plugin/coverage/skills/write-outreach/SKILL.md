---
name: write-outreach
description: Write a first networking email or a follow-up to someone in the user's Coverage tracker, using what Coverage knows about them. Use when the user asks to draft, rewrite or improve a message to a contact.
---

# Write to someone

1. Call `get_person`. Check before writing:
   - `status` and `lastEmailed`: already emailed means this is a follow-up, not a first email.
   - `emails.scheduled`: something is already queued. Say so and stop unless they still want another.
   - `caution`: tell the user and let them decide.
   - They wrote last: this is a reply, so ask what the person said.
2. Call `bank_coverage` for that bank. If the user has had a good conversation with someone else there, offer to mention it by name.
3. Write it:
   - **First email:** three short paragraphs, under 120 words. Who the user is; one real reason for writing to this person; a request for a short call. One connection only (school, hometown, a shared contact).
   - **Follow-up:** two to four sentences, same thread, no new request.
   - Plain words, no flattery, and nothing about the user or the person that isn't in Coverage or this chat.
4. Give the subject and body as text to copy. Coverage doesn't send email from here.
5. When the user says it went out, set the status with `update_person` (`sent` or `followed_up`).
