# Reply alerts: setup and testing

A banker emails you → Coverage reads it within seconds → your phone rings, through silent mode → a reply is waiting.

- **About when you're free** (the fixed rules, Jev and, when they don't agree, your AI model decide): your real free times
  from Google Calendar and your weekly hours, in the banker's time zone, with your signature. Send it from the page, or
  press 1 then 2 on the call.
- **Anything else**: flagged as "Not about your availability". Your strongest AI model suggests a reply from the rules and
  examples in `src/lib/replyExamples.ts` (how to think about the email, the voice, what must be true, and made-up emails with answers). You read it and press Send; the call can't send it.
- **They introduce you to a colleague** (copied and named in the email): the reply goes **To the colleague, with the banker
  who introduced you in Bcc**, in the same thread. It thanks them, says they're moved to bcc, then talks to the colleague (the owner's own wording). "Who it goes to" on the page
  switches it to a thank-you to the banker only. Never sent from the call or by the timer.
- **"Have you applied?"** is answered from your Applications list for that bank and summer. Nothing on file = a blank you fill in.
- Nothing goes to a banker by itself, unless you choose "After 5 / 10 / 15 minutes" on the page (availability only).

Page: **Replies → Reply alerts** (`/reply-alerts`).

## 1. Make it instant (once per deployment)

Without this, new email is only seen by the hourly check. Gmail tells Coverage through Google Cloud Pub/Sub. Use the
**same Google Cloud project as the OAuth client**.

```bash
gcloud services enable pubsub.googleapis.com
```

```bash
gcloud pubsub topics create coverage-gmail
```

```bash
gcloud pubsub topics add-iam-policy-binding coverage-gmail --member=serviceAccount:gmail-api-push@system.gserviceaccount.com --role=roles/pubsub.publisher
```

Make up a long random secret (`openssl rand -hex 24`), then, with your site's address and that secret:

```bash
gcloud pubsub subscriptions create coverage-gmail-push --topic=coverage-gmail --push-endpoint="https://YOUR-SITE/api/gmail/push?k=YOUR-SECRET" --ack-deadline=100 --expiration-period=never
```

In Vercel → Settings → Environment Variables (Production), then redeploy:

| Name | Value |
|---|---|
| `GMAIL_PUSH_TOPIC` | `projects/YOUR-PROJECT-ID/topics/coverage-gmail` |
| `GMAIL_PUSH_SECRET` | the secret |

The watch on your mailbox starts when you turn alerts on; the hourly job renews it (Google ends it after 7 days).

## 2. One phone number for everyone (once per deployment)

Users only type their own phone and the 6-digit code a call reads to them. The site's owner pays for all calls.

1. twilio.com → sign up, then **upgrade** the account (a trial only calls numbers you verified by hand).
2. Phone Numbers → Buy a number → US, with Voice.
3. Voice → Settings → Geo permissions: leave only the United States and Canada on.
4. The number → "A call comes in" → Webhook, `https://YOUR-SITE/api/server/twilio/voice`, HTTP POST. People who ring it back hear that it only
   makes calls.
5. Billing: turn auto-recharge off, or set a low limit. That's the hard ceiling on what it can cost.
6. In Vercel → Settings → Environment Variables (Production, sensitive), then redeploy:

| Name | Value |
|---|---|
| `COVERAGE_TWILIO_SID` | Account SID (`AC…`) |
| `COVERAGE_TWILIO_TOKEN` | Auth Token |
| `COVERAGE_TWILIO_NUMBER` | the number, `+1XXXXXXXXXX` |
| `COVERAGE_CALLS_PER_MONTH` | optional: calls a month over everyone, 2000 if unset |
| `COVERAGE_TWILIO_TEXTS` | optional: `1` once the number is registered for texts (A2P 10DLC); until then only calls |

Limits in the code (`src/lib/server/twilio.ts`): 25 calls a day per person, 4 codes an hour per account, 5 a day per phone, 150 a day in all, US and
Canadian numbers only, one account per phone. Without the first three variables the page asks for the user's own Twilio number, as before.

## 3. Your phone

| Way | Gets past silent mode | What it needs |
|---|---|---|
| **Phone call** | iPhone: save Coverage's number as a contact → Edit → Ringtone → **Emergency Bypass**. Android: starred contact + Do Not Disturb exception | Your phone number and the code from one call (or your own Twilio number) |
| **Pushover** | iPhone: Pushover → Settings → **Critical Alerts**. Repeats every minute until opened, for 20 minutes | The app, your user key, an application token |
| Text message (Twilio) | Same contact → Text Tone → Emergency Bypass | US carriers block texts from numbers that aren't registered (A2P 10DLC). Calls aren't affected |
| Telegram / ntfy / WhatsApp | No (ntfy on Android can) | Already set up on the Reminders page |

Your hours for calls: Settings → Email → Scheduling. Keys for Jev and AI models: Settings → Data. Coverage's server uses
them for this even when no tab is open.

## 4. Test it

- **With a second inbox, the way it really happens:** put that address on a made-up banker in your tracker, email it from Coverage, then answer from that
  inbox in the same thread. Everything after that is the real path. To test an introduction, copy a third address and write "Jordan is copied here and
  would be great to talk to".

- **On your phone, for real:** Reply alerts → **Run the test**. It emails you a made-up banker's message from your own Gmail,
  and everything after that is real: Gmail's notice, Jev, the call, the reply. A reply only ever goes to your own address.
  The page shows each step with its time. Run "Asks for times", then "Asks a question".
- **What it would write:** Reply alerts → **Try an email**. Nothing is saved or sent.
- **On a computer:**

```bash
npm run check:replyalert
```

```bash
npm run build && npm run check:replyalert:live
```

```bash
npm run try:reply
```

The first checks the rules. The second runs the built site against stand-ins for Gmail, Calendar, Twilio, Pushover, Jev,
an AI model and QStash. The third shows what real models write (keys from `.env`).
