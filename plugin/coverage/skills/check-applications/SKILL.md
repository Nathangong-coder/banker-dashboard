---
name: check-applications
description: Review the user's internship and job applications in Coverage. Use when they ask about deadlines, where applications stand, what's left to submit, or say they applied, got an interview, an offer or a rejection.
---

# Check applications

1. Call `list_applications` (`open_only: true` unless they ask about closed ones).
2. Sort into: due soon (deadline within 14 days and not submitted), in progress, waiting to hear, interviews.
3. For each one due soon, call `bank_coverage` for that firm and name who the user knows there: worth a note before or after applying.
4. When they report news ("I submitted Evercore", "Lazard said no"), call `update_application` with the new stage. If the firm isn't listed, say that new applications are added on the Coverage website.

Coverage doesn't submit applications. Don't state a deadline that isn't in the data.
