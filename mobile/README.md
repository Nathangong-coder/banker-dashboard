# Coverage for iPhone and Android

The phone app: Expo (React Native + TypeScript, SDK 58, expo-router). One codebase for the App Store and Google Play.
It uses the same server and account as the website: no separate backend.

## What it does

Four big buttons on Home, then who's waiting on you:

- **Thank-you email**: who it's for → after a coffee chat or an info session → what stood out (your words, dictate
  it) → check the email → **Put in Gmail drafts**. Nothing is sent: it lands in your Gmail drafts (resume attached
  for info sessions) to send or schedule from Gmail. Templates are yours from the website (`tpl_infosession`) or the
  website's defaults; the only personal line is what you type.
- **Smart reply**: who wrote back → what they said → a draft to check (kind of reply, their times, resume, reminder)
  → **Put in Gmail drafts**, in the same thread. The server writes it with the website's rules (`/api/mobile/reply`,
  `src/lib/smartReply.ts`), without AI: a question your profile can't answer is left as `[Your answer: …]`.
- **Info session notes**: type the firm and start. "Add someone you met" (name, what they said, optional title /
  email), each with "Write thank-you". People land on the website's Info sessions page to confirm into your tracker.
- **Prep for a chat**: the website's "Prep me" brief, common ground, your intro, and questions you tick off; notes
  save to their prep.
- **Interview prep**: flashcard decks (your story, accounting, valuation & DCF, M&A and LBOs): say it out loud,
  check "what to cover", Again / Got it.

Tabs: Home, People (search everyone), Prep, You (account, website, sign out, delete account).

## How it talks to the server

- **Sign-in** (`src/lib/auth.tsx`, server `src/lib/server/mobile.ts`): the app makes a random secret, opens the
  website's own "Sign in with Google" with `?app=coverage://auth&challenge=<sha256(secret)>` in the phone's sign-in
  browser, gets a one-time code back on `coverage://auth`, and trades code + secret at `/api/auth/mobile/token` for a
  session token kept in the keychain (SecureStore). Requests send it as `x-coverage-session` (never a cookie).
  No new Google Cloud setup: Google redirects to the website's existing callback.
- **Data** (`src/lib/data.tsx`): `/api/sync/pull` / `/api/sync/push`, the website's account sync docs (`c:` contacts,
  `is:` info sessions, `s:settings`, `s:templates`), cached on the phone (AsyncStorage) for offline opening.
- **Gmail drafts**: `/api/mobile/draft` makes the draft on the server with your Connect Google connection, so the
  phone never holds a Google token. Without Connect Google it says so. A reply also sends `threadId` + `inReplyTo`.

## Run it

```bash
cd mobile
npm install
npx expo start              # scan the QR code with Expo Go (iOS / Android): talks to the live site
EXPO_PUBLIC_API_URL=http://<your computer's LAN IP>:3100 npx expo start   # against a local `next start`
npx expo start --web        # in a browser (the local server allows localhost origins for this)
npm run typecheck && npx eslint src
```

A local server started with `COVERAGE_DEV_LOGIN=1` shows "Test login (local server)" on the login screen.
`npm run check:mobile` (repo root) checks the sign-in redirect rules, the email + resume encoding and the thank-you text.

## Ship it to the stores

1. Accounts: Apple Developer Program ($99/year) and Google Play Console ($25 once). `npx eas-cli@latest login`, then
   `npx eas-cli@latest init` here (writes the project id into app.json).
2. Builds in the cloud (no Mac needed): `npx eas-cli@latest build --platform all --profile production`
   (`eas.json`; `preview` makes an installable Android APK and an internal iOS build for testers).
3. Submit: `npx eas-cli@latest submit --platform ios` / `--platform android`.
4. Store listings: screenshots (6.7" and 6.1" iPhone, phone for Play), the privacy policy URL
   (`https://banker-dashboard-three.vercel.app/privacy`), data-safety / privacy labels (name, email, contacts you
   saved, emails you write; nothing sold, nothing used for ads), a support URL, and a test account for the reviewers
   (they can't sign in with your Google account: give them a demo login or point them at "Look around with sample data").

**Before the App Store review:**

- **Sign in with Apple.** Apple's guideline 4.8 asks apps that offer a third-party sign-in (Google) to also offer a
  privacy-focused one such as Sign in with Apple. The server needs an Apple sign-in route next to the Google one.
  Not built yet.
- **Account deletion in the app** (guideline 5.1.1(v)): done (You → Delete my account).
- **Bundle ids:** `app.coverage.mobile` on both stores (app.json). Change before the first upload if you want another.
