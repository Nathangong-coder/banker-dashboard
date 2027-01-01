import type { Metadata } from "next";
import { H2, LegalPage } from "@/components/LegalPage";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: `How ${SITE.name} handles your data: what your account stores (encrypted), what stays in your browser, and how Gmail access is used.`,
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy">
      <p>
        {SITE.name} is a personal tool for networking in investment-banking recruiting. You sign in with Google, and what you save is kept in your
        {SITE.name} account so it&apos;s on every browser and computer you use. This page explains exactly what is stored where, who it&apos;s shared with, and the choices you have. Questions or deletion requests:{" "}
        <a className="text-navy underline" href={`mailto:${SITE.contact}`}>
          {SITE.contact}
        </a>
        .
      </p>

      <H2>1. Your account and what it stores</H2>
      <p>
        <b>Signing in.</b> &ldquo;Sign in with Google&rdquo; gives us your Google account&apos;s ID, name, email address and profile picture (the{" "}
        <code>openid email profile</code> permissions, nothing else). We keep them as your account, plus one-way hashes of the random session tokens that
        keep each of your browsers signed in (a cookie, 30 days after you last used it).
      </p>
      <p className="mt-3">
        <b>Your data.</b> Your contacts, spreadsheet (the file and its parsed tabs), drafts, templates, settings, resume, signature logo, coffee-chat
        transcripts and grades, the recipients of your last 120 days of sent mail (to spot bankers you emailed who aren&apos;t in your tracker), your job
        applications and the application info you enter for autofill (contact details, home address, education, work authorization, and any voluntary
        self-identification answers such as gender, race, veteran or disability status), your writing samples and extra resumes, and the API keys you
        add are saved to your account on our servers, encrypted (AES-256-GCM), so they follow you to every browser you sign in to. They&apos;re only
        decrypted to show them to you, or to answer an AI app you connected yourself (section 2). Each browser also keeps a copy (IndexedDB) so pages load quickly; signing out removes that copy.
      </p>
      <p className="mt-3">
        <b>The phone app.</b> The {SITE.name} app for iPhone and Android signs in with the same Google sign-in and uses the same account. It keeps its
        session token in the phone&apos;s secure keychain (iOS Keychain / Android Keystore) and a copy of your account&apos;s data on the phone so it
        opens offline; signing out removes both. Thank-you emails you write in the app go into your Gmail drafts through your Connect Google connection
        (your resume attached for info-session thank-yous); nothing is sent from the app. When you write a <b>Smart reply</b> in the app, our server
        reads that person&apos;s newest email to you (with reply tracking on, else the copy in your account) and, if your calendar is connected, your
        busy times, writes the draft by fixed rules (no AI) and sends it to your phone; it stores none of that. You can delete your account from the app (You → Delete my
        account), which deletes it everywhere.
      </p>
      <p className="mt-3">
        <b>What stays in one browser:</b> the link to a spreadsheet file on your computer that Coverage saves into, your color theme and similar display
        preferences, and the capture key on your phone&apos;s capture page. Data saved in a browser before accounts existed stays there until you move
        it into your account (we offer a full backup download first) and click <b>Remove this browser&apos;s old copy</b>. Signed out, you see a demo
        with made-up data; nothing you do there is saved.
      </p>
      <p className="mt-3">
        <b>Sign-up limit and waitlist.</b> {SITE.name} takes a limited number of accounts. When it&apos;s full, signing in with a new Google account
        saves your Google email, name and the date on a waitlist instead of making an account, so we can let you in later. Ask us to remove you any
        time. <b>Admins</b> (the people who run {SITE.name}) can see each account&apos;s name, email, sign-up and last sign-in dates, whether Google is
        connected, and how many AI calls and tokens it used. They can&apos;t see your contacts, emails, notes or files.
      </p>

      <H2>2. What our server uses while your dashboard is closed</H2>
      <p>
        If you <b>connect Google</b> (Settings → Account, or Follow-ups → Reminders), our server also keeps what it needs to work while your dashboard
        is closed:
      </p>
      <ul className="list-disc space-y-1 pl-6">
        <li>A random account ID, and a one-way hash of a random secret your browser created (no name or password).</li>
        <li>
          Your Google refresh token, encrypted (AES-256-GCM), the Gmail address it belongs to, and which permissions you granted. Short-lived access
          tokens made from it (about an hour) are cached encrypted and handed to your signed-in dashboard, so its own Gmail, Calendar and Docs features
          work without Google pop-ups.
        </li>
        <li>The queue of emails you scheduled: Gmail draft IDs, the contact&apos;s name, and the send time. Not the email text.</li>
        <li>
          Your list of drafts to schedule in Gmail (when you use Gmail scheduling): each one&apos;s Gmail draft and message IDs, the contact&apos;s
          name and email address, the subject, and the time. An AI app you connect can list them (below). Not the
          email text.
        </li>
        <li>
          If you use Telegram, ntfy or WhatsApp reminders: your Telegram bot&apos;s token and your chat ID with it, your ntfy topic and server address, or your WhatsApp number and CallMeBot key (encrypted), and the next two weeks of reminder lists (names, email addresses
          and labels such as &ldquo;Follow-up #1&rdquo;, and the text of reminders you set), plus the names, email addresses, firms, LinkedIn profile links, last-emailed dates and
          last-logged-conversation dates of people who replied to you, have a call with you or met you at an info session (to recognize them on your
          calendar and link their profile in the evening text).
        </li>
        <li>Your time zone, so reminders arrive at 9 PM your time.</li>
        <li>
          If you turn on the daily digest email: the time you picked, and the same reminder lists as above. The server sends it from your own Gmail to your own address, never to anyone
          else, and keeps only the day and subject of the last one.
        </li>
        <li>
          If you allow <b>reply tracking</b> (read-only Gmail): the names and email addresses of the people in your tracker you&apos;ve emailed or talked
          to, and for each one what Gmail showed: dates you emailed them and they replied, Gmail message and thread IDs, other addresses they wrote
          from, and people they added to a reply (name and email). The text of their newest replies (at most 1,500 characters each, quoted history
          removed) waits for at most 14 days until your dashboard reads it, and is deleted from there as soon as it does. Your dashboard then keeps,
          with each person&apos;s contact in your account, your recent emails with them (up to 12: date, direction, subject and a short preview, plus
          the full text of the newest email each way, at most 1,500 characters), read on request through our server, which stores none of it. They
          are shown on Warm follow-ups and replaced on the next read, and removed when you delete the contact.
        </li>
        <li>
          If you use <b>opening alerts</b> (on with automatic sending unless you turn it off): the banks on your list, your offices there, which ones you&apos;ve
          applied to, the first names of people you&apos;ve talked to at each, and which career sites to check. The server lists those public career
          sites every few hours and keeps the postings it found (bank, title, office, date, link) and which banks it texted you about.
        </li>
        <li>
          If you use <b>applied texts</b> (on with automatic sending unless you turn it off): the firms on your list, which ones you&apos;ve applied to, and
          the names of up to 8 people you&apos;ve talked to at each. When a firm&apos;s email confirms your application, the server texts you who to tell. It
          keeps the firm, role and date for 30 days and the ids of the emails it has read, not their text.
        </li>
        <li>
          If you use <b>application news</b> (on with automatic sending unless you turn it off): the same list of firms, plus others you&apos;ve applied to.
          When one of them emails you about an interview, an online test, an offer or a no, the server texts you. It keeps the firm, which of those it is,
          the role, and the interview time or test deadline for 30 days, not the email&apos;s text.
        </li>
        <li>
          If you use <b>info-session capture</b>: the photos, screenshots and text you send from your phone (the capture page, your phone&apos;s share
          sheet, or a text to your own Twilio number), and which info session they belong to. They wait for at most 14 days until your dashboard pulls
          them in, and are deleted as soon as it does. Also a random capture key (a one-way hash, plus an encrypted copy so reminder texts can include your
          capture link).
        </li>
        <li>
          If you connect Pushover for reply alerts: your user key and application token (encrypted).
        </li>
        <li>
          If you add your phone for calls from Coverage&apos;s number: the phone number (encrypted) and when you confirmed it, plus a one-way hash of it so one
          phone belongs to one account. The 6-digit code we read to you is kept for 10 minutes, and we count your calls per day. &ldquo;Stop calling this
          phone&rdquo; on the Reply alerts page deletes the number.
        </li>
        <li>
          If you connect your own Twilio number: your Twilio Account SID and Auth Token (encrypted), the Twilio number, and your own phone number (only texts
          from it are accepted, and only it is called). We set that number&apos;s incoming-message address to Coverage.
        </li>
      </ul>
      <p id="ai-apps" className="scroll-mt-20">
        <b>AI apps you connect (ChatGPT, Claude and others).</b> If you add {SITE.name} as a connector in an AI app and press Allow on our Connect page, that
        app can, when you ask it something: read your contacts (names, firms, titles, offices, work emails, phone numbers, LinkedIn links, where
        outreach stands, and your own notes and conversation logs), your to-dos and reminders, your applications, your scheduled emails, and the dates
        people emailed you and you emailed them. If you leave &ldquo;Let it make changes&rdquo; on, it can also add people, notes, reminders and
        conversations, change a contact&apos;s or an application&apos;s status and details, send a calendar invite and cancel an email {SITE.name} has queued.
        It can&apos;t send email, and it never gets the text of an email, your files, your saved API keys, your application profile (address, work
        authorization, self-identification) or your essays. The subject and Gmail link of a draft are shared only when you ask it for the drafts waiting to
        be scheduled. Some of those dates and names come from Gmail and Calendar; we pass them on only to answer you, in the app you connected, and only
        after you press Allow. What the app receives is handled by its maker under its own terms (OpenAI for ChatGPT, Anthropic for Claude). We keep the
        app&apos;s registration, the app&apos;s name and when you connected and last used it, and one-way hashes of its access tokens (1 hour) and refresh
        tokens (90 days). Disconnect an app any time in Settings → Account → Connected AI apps; its access ends at once. Deleting your account does the same.
      </p>
      <p>
        Turning automatic sending off deletes all of this and revokes our Google access; deleting your account (section 9) deletes everything. To limit abuse, the server also keeps your IP address for up to an
        hour in a rate-limit counter. It is not linked to your account.
      </p>

      <H2>3. Gmail and Google data</H2>
      <p>
        With your permission, {SITE.name} uses Google&apos;s Gmail API. In your browser it can read your sent mail and replies to people in your tracker (to
        fill in when you emailed them and whether they replied) and create drafts. On our server, with automatic sending on, it can send drafts you
        scheduled and, if you turn it on, the daily digest email to yourself (the <code>gmail.compose</code> permission). If you also allow read-only Gmail access (<code>gmail.readonly</code>), the server
        searches your mail every hour (people you were recently in touch with) or every six hours (everyone else) for messages to or from the people
        your dashboard tracks, and reads the headers of those threads (from, to, cc, subject, date) and the text of their replies, to know whether you
        thanked them, whether they replied, and whether they introduced you to someone. To count your coffee chats it also searches your sent
        mail for chat thank-you wording and reads the text of those emails you wrote (not the quoted history) to check it really is a
        thank-you; that text isn&apos;t stored, only the date and which person it went to. It also reads the outreach emails you sent to the people in your tracker and sends their text to your browser, which works out what kind of email each one was (for example
        &ldquo;tailored&rdquo; or &ldquo;same university&rdquo;) for your Analytics page, along with the dates those people wrote back; only those tags, the email&apos;s id, thread, length and date, and the dates of their replies are kept, and nothing is labelled or changed in Gmail. With opening alerts on, it also reads the recruiting updates Adventis
        (adventiscg.com) emails you, to see which banks opened applications; it keeps the bank, posting title, office and date, and the ids of the
        emails it has read, not their text. With applied texts, application news or opening alerts on, it also searches the last few days for emails from application systems and
        recruiting teams and reads them, to see which firms confirmed your application, invited you to interview, sent a test, made an offer or said no; it keeps the firm, role, date, interview time or deadline, and the ids of the emails it
        has read, not their text. It reads nothing else in your mailbox, and keeps only what
        section 2 lists. If an AI model is set up in your dashboard, your browser sends those reply texts to it to spot referrals and promises, and those recent emails to decide which conversations still need an email from you. If you also allow read-only Calendar access
        (<code>calendar.events.readonly</code>), the server reads that day&apos;s events in the evening (at 9 PM your time, and when it sends your digest email), only
        to list the people you met so you remember to thank them, log the conversation and connect on LinkedIn. With Telegram, ntfy or WhatsApp reminders on, it also reads the next few hours of your calendar
        every hour to find info sessions (events titled like &ldquo;… Info Session&rdquo;) and text you before and after each one, and it lists
        your info sessions for the dashboard&apos;s Info sessions page and your phone&apos;s capture page. When you open the dashboard&apos;s Calendar
        page (or press Sync), it reads your events from three weeks back to six weeks ahead and sends them to your browser, which picks out
        coffee chats, interviews and info sessions. To tell those apart it uses who sent the invite and what the invite says, and the server reads
        the emails between you and the people on that invite, from 60 days before to 4 days after it. That email text isn&apos;t stored. Your account keeps, per
        meeting, its title, time and type, who it was with, and what the emails showed (who wrote first, a few words such as &ldquo;first round&rdquo;,
        and whether you thanked them for a chat or an interview), plus your own answer when it asks you. The reminder texts use the type, so
        the server keeps a list of meeting ids and types for the last 9 days and the next 45. Other event details are used for those texts
        and lists and not stored (only a marker that a reminder was sent, for 3 days).
      </p>
      <p>
        If you allow read-only <b>Google Docs</b> access (<code>documents.readonly</code> and <code>drive.metadata.readonly</code>, on the
        automatic-sending connection or, without it, as a separate permission in your browser), {SITE.name} searches your Google Drive by the
        names of people you&apos;ve had conversations with (file names, and docs that mention them) to link each conversation to its notes doc,
        and reads the text of a linked doc when it writes an email that mentions that conversation. The doc&apos;s text is sent to your
        browser and, if an AI model is set up, the part about that person is sent to it to write one sentence. Nothing from your docs is stored on
        our server; the dashboard keeps only the doc&apos;s link and title in your browser.
      </p>
      <p>
        If you use <b>Schedule calls</b>, your browser also reads the latest email from that banker (to see which days and time zone they asked
        for, and their phone number), and your Google Calendar (<code>calendar.events</code> and <code>calendar.freebusy</code>, granted with Connect
        Google or as a separate permission in your browser): your free/busy times, so offered times skip your events, and creating the call event
        with the banker as a guest. Calendar data is used only in your browser and isn&apos;t stored on our server. If an AI model is set up, the text of that one reply is sent to it to read the request.
      </p>
      <p>
        If you use <b>Smart reply</b>, your browser reads the newest email from the person you picked and writes a draft answer for you to check.
        If you check your calendar for it, it reads your free/busy times the same way. The email&apos;s text stays with that contact in your account. If an AI
        model or a Jev key is set up, they get that email&apos;s text to tell whether it&apos;s about when you&apos;re free, and the AI model gets it with your
        name, school, major and pitch, and whether you&apos;ve applied at that bank, to suggest an answer. In the phone app our server asks them with the keys saved in your account. Nothing is written until you
        ask, and it only ever makes a Gmail draft: it never sends or schedules one.
      </p>
      <p>
        If you turn on <b>Reply alerts</b> (off by default), our server looks at who each new email in your Gmail is from, and reads the ones from people in your tracker or at
        a bank, with the thread they&apos;re in, even while {SITE.name} is closed. The text goes to Jev and your own AI model, with the keys saved in your account, to
        decide what it&apos;s about and to write a reply, along with whether you&apos;ve applied at their bank when it&apos;s in your Applications. If they introduce you to
        someone copied on the email, the reply is addressed to that person; your Google Calendar free/busy times are read for the times it offers. The email, the reply and what
        happened to it are kept encrypted for 14 days. You&apos;re told by the ways you set up: a push or text names the person and what it&apos;s about, never what they
        wrote; a phone call reads the email and your reply aloud only after you press a key. A reply is sent through your Gmail when you press Send, when you press the key on that
        call, or by itself after the minutes you chose (off unless you choose it, and only for replies about your availability).
      </p>
      <p>
        To protect you from emailing senior bankers by mistake, your browser lists your Gmail drafts and scheduled emails (recipients and subject
        only) and compares them with your contacts&apos; titles. If you click <b>Label them in Gmail</b>, it asks for permission to manage labels
        and adds a &ldquo;⚠ VP+ check&rdquo; label to those messages. Nothing else in your mailbox is changed.
      </p>
      <p>
        <b>Gmail labels</b> (Outreach → Gmail labels) is off until you use it. With the same label permission, your browser reads the labels on the
        threads you wrote to the people in your tracker, shows you the labels it would add or remove (where each person is, and their office, bank
        and group), and changes them only when you press Apply, or on each sync if you turn that on. The thread ids, names and labels of your last
        five runs are kept in your account so you can undo one. With automatic sending connected, the server also lists your scheduled Gmail emails
        (recipients, subject, send time and label names, nothing else) when you sync, so people with an email already scheduled aren&apos;t shown as
        due. That list is kept in your account until the next sync.
      </p>
      <p>
        <b>Check Gmail</b> on Applications reads, in your browser, the emails firms send about your job applications (found by a search for
        application-system senders such as Workday or Greenhouse and subjects like &ldquo;Thank you for applying&rdquo;). If an AI model is set up,
        each email&apos;s sender, subject, date and text is sent once to it to say what it is (confirmation, interview, rejection…), the firm, the role
        and the summer. Your job tracker is updated from that, and the ids of emails already read are kept so none is read twice. With the same
        label permission it adds &ldquo;Applications/Summer 20XX&rdquo; labels to those emails. Nothing else is changed or stored.
      </p>
      <p>
        {SITE.name}&apos;s use and transfer of information received from Google APIs adheres to the{" "}
        <a className="text-navy underline" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. The use of raw or derived user data received from Google Workspace APIs will adhere to the same policy,
        including the Limited Use requirements. In practice:
      </p>
      <ul className="list-disc space-y-1 pl-6">
        <li>We use Google data only for the features on this page that you can see and turn off in {SITE.name}.</li>
        <li>We don&apos;t sell it, use it for ads, or use it to decide on credit or lending.</li>
        <li>
          We share numbers made from it with other students only if you turn that on (Comparison, off by default; section 9), and only as totals.
        </li>
        <li>
          We don&apos;t use it, and don&apos;t pass it on, to build or train general AI models. It goes to an AI service only to do what you asked: the AI provider
          whose key you added (drafting an email, reading a reply), or an AI app you connected (section 2).
        </li>
        <li>No person at {SITE.name} reads it, unless you ask us to look at a specific message to fix a problem, or the law requires it.</li>
        <li>Turn off Google access and we delete the Google token and what the server kept from it (section 9).</li>
      </ul>

      <H2>4. Services you connect</H2>
      <p>
        You bring your own accounts for enrichment, search, AI and alerts. When you use a feature, your browser sends the request through our server, which
        passes it to that service with your key and returns the answer. The server doesn&apos;t keep the request, the answer or the key. Depending on what you
        connect, that means:
      </p>
      <ul className="list-disc space-y-1 pl-6">
        <li>Apollo, Hunter: a contact&apos;s name, firm and LinkedIn URL, to find a work email.</li>
        <li>Wikipedia and Wikidata: only a firm&apos;s name, when you open a bank&apos;s page (or press Fill from Wikipedia), to show a public summary, its website, headquarters and size.</li>
        <li>Serper, Brave: search queries, to find bankers and public background for coffee-chat prep, including a bank&apos;s name and your sector interests for its recent deals (bank brief).</li>
        <li>
          Your AI provider (Anthropic, OpenAI, Google Gemini, DeepSeek, Z.ai, Vercel AI Gateway, or one you configure): contact details and draft text, to
          screen candidates and write emails, a coffee-chat transcript you upload or paste, only when you click <b>Grade it</b>, to grade the call, and, when
          you click <b>Build brief</b> on a bank, the bank&apos;s name, your profile and interests, and your own notes about that bank and its contacts
          (firm notes, tracker comments, call notes, chat summaries), to write your &ldquo;Why this bank&rdquo; answer, and the photos and notes you
          captured at an info session, sent by your browser when you review them, to read out the names of the people you met, and, when you use
          application autofill, the open questions on that application form, the visible text of the application page, and your education, the
          background and interests you wrote, your answer library and your writing samples, to draft answers in your voice. Your address, phone,
          email, work authorization and self-identification answers are never sent to the AI.
        </li>
        <li>Telegram, ntfy, CallMeBot (WhatsApp), Twilio: the reminder text, to send it to you. Twilio also delivers the texts and photos you send to your own Twilio number.</li>
        <li>
          With reply alerts on: Twilio, through Coverage&apos;s account or your own, gets your phone number, places the call and speaks the banker&apos;s name and bank and, after you press a key, their email and your reply; Pushover gets the name, bank and
          what it&apos;s about; Jev (TypeSafe) and your AI provider get the email, your email before it, and your name, school, major and pitch.
        </li>
      </ul>
      <p>Each of these services handles data under its own privacy policy.</p>

      <H2>5. Hosting, storage and analytics</H2>
      <p>
        The app runs on Vercel. Account data (sections 1 and 2) is stored with Neon (Postgres) or Upstash (Redis), large files (spreadsheets, resumes, your logo) in
        Vercel Blob (private, encrypted at rest by Vercel), and timed jobs run on Upstash QStash. We use Vercel Web Analytics
        and Speed Insights to count page views and measure page speed. They use no cookies and don&apos;t identify you across sites. You can turn them off
        in the notice at the bottom of the page, or under <b>Settings → Backup</b>.
      </p>

      <H2>6. Cookies and local storage</H2>
      <p>
        {SITE.name} doesn&apos;t use advertising or tracking cookies. Signing in sets one cookie (<code>coverage_session</code>, HttpOnly, for this
        site only) that keeps you signed in, and a short-lived one during sign-in (<code>coverage_signin</code>, 10 minutes) that protects it from
        forgery. Google&apos;s sign-in window may set its own cookies on google.com. Each browser keeps a copy of your data (section 1) because the app
        can&apos;t work without it. On your phone, the capture page stores your capture key in local storage
        and in one cookie (<code>coverage_capture</code>, sent only to the share address) so sharing photos from your phone&apos;s share sheet works.
      </p>

      <H2>7. LinkedIn and the browser extension</H2>
      <p>
        {SITE.name} doesn&apos;t scrape LinkedIn. The optional bookmarklet reads only the LinkedIn page you have open, when you click it, and hands that text to
        your own dashboard.
      </p>
      <p className="mt-3">
        The optional {SITE.name} extension for Chrome and Edge asks for your agreement when you install it and reads nothing before you give it. It reads
        the page in your current tab only when you click its button (the browser&apos;s &ldquo;activeTab&rdquo; permission), and opens your dashboard with
        that text in the address&apos;s fragment, which browsers don&apos;t send to any server. Your dashboard then saves what you add in your {SITE.name}
        account, like anything else you save there.
      </p>
      <p className="mt-3">
        <b>Application autofill</b> (extension 1.1+): when you click <b>Autofill this page</b> on a job application, the extension reads that form&apos;s
        questions and the page&apos;s visible text, and passes them to your open {SITE.name} tab, which decides what goes in each field from the
        application info you saved and returns those values (and your resume file, for upload fields). The extension then types them into that
        form, picking the matching choice in dropdowns, and on multi-page forms pressing Next only when you ask it to go on. It never submits an
        application or presses Submit, never reads your browser&apos;s saved passwords, fills a password only from saved logins you added to the
        extension yourself (below), and never fills Social Security numbers, bank or card details. Until you submit,
        nothing leaves your browser except the AI request described in section 4; when you submit, the employer receives your application under
        its own privacy policy. To talk to your dashboard tab, the extension runs a small script on {SITE.name}&apos;s own pages only. Details:{" "}
        <a href="/extension/privacy" className="text-navy underline">
          extension privacy policy
        </a>
        .
      </p>
      <p className="mt-3">
        <b>Fill selected</b> (extension 1.3+): when you press <b>Fill selected</b> on Applications, the extension opens those jobs in a tab group and
        fills each the same way, on application sites you allowed in the extension. If you turn on <b>saved logins</b> in the extension, it can sign
        in to application accounts you already have: those logins are encrypted with your PIN inside the extension and used only on the site they were
        saved for. So they follow you to your other browsers, the extension keeps that encrypted copy in your {SITE.name} account (extension 1.3.1+);
        your PIN never leaves the extension, so neither we nor your dashboard can read a login, and logins are never sent to any AI. If you turn on <b>Create accounts for me</b> (test build), the extension makes an account on an application site
        that asks for one, with your email and name from My info and a password it generates and saves in those same
        PIN-locked logins first; when the site emails a verification link, your Coverage tab looks for that one email in your
        Gmail (only a link on that same site is used) and the extension opens it. The dashboard lists the accounts made, and
        shows a password only after you type your PIN in that tab.
      </p>
      <p className="mt-3">
        <b>Find jobs</b>: the search you start on Applications runs through {SITE.name}&apos;s server, which reads public job lists from the career
        boards involved (Workday, Greenhouse, Lever) and, with your Serper or Brave key, a web search. It sends those services only your search words,
        the years you picked and the names of banks on your list; nothing is stored or logged. The postings found (public job text: title, firm,
        location, description) are kept in your {SITE.name} account so a job is never read twice, and each is sent once to <b>your own AI provider</b>{" "}
        with the role types, class years and rules you set under &ldquo;What jobs I want&rdquo; (never your profile, contacts or resume) to sort it;
        that review is stored with it. If you add a <b>Jev (TypeSafe)</b> key, the posting goes to TypeSafe instead (your AI provider only gets the ones
        Jev isn&apos;t sure about), and on applications TypeSafe also gets your education, work-authorization answers, background and a short part of your
        resume to pick dropdown answers (never demographic questions, your contact details or passwords). Jobs you keep are written to your spreadsheet&apos;s applications tab when you save. In the extension&apos;s test
        build you can turn on LinkedIn or Handshake job search: it reads job postings in your own browser, only when you press Search, and the postings
        go to your account the same way. LinkedIn people search (also test build, off by default) reads the people listed on LinkedIn searches it runs
        in your browser for your banks and search hooks, and, when you ask, those people&apos;s profile text; the people who match are added to your
        tracker and a profile&apos;s text is kept with that person in your account (it is sent to your own AI provider only when you draft that
        person&apos;s email, together with any tailored emails you pasted as examples).
      </p>

      <H2>8. Email open tracking (optional, off by default)</H2>
      <p>
        If you turn on <b>Track opens</b> (Settings → Email → Sending), emails you send through {SITE.name} carry a tiny invisible image from our
        server. When the person you emailed (or their mail program or security filter) loads that image, we record that it happened. This is{" "}
        <b>data about the people you email</b>, so please use it only for your own recruiting. Per open we keep: the time, which mail app it looks like
        (Outlook, Gmail, Apple Mail, other; phone or computer) and the browser / mail app identifier string their device sends (up to 300 characters), the approximate city and country our host derives from the connection, and a{" "}
        <b>one-way hash</b> of the connection address, keyed with a secret only our server has (never the address itself) used only to tell whether two opens came from the same place. We
        label each open (a person, a security scanner, Apple&apos;s privacy proxy, or you) as a best guess.
      </p>
      <p className="mt-3">
        <b>How long.</b> Opens are recorded for 60 days after an email&apos;s image was made; later loads get the same image but aren&apos;t recorded. The same
        device opening the same email again within 30 minutes counts as one open.{" "}
        <b>Where it&apos;s kept.</b> The server holds opens only until your signed-in dashboard picks them up, and at most about 30 days after that; then they live in your
        own {SITE.name} data like everything else you save (and are deleted with it). The image address is a random ID signed with a key tied to your
        account (your dashboard and, if you use it, the extension hold that key to make new IDs) plus the day it was made; it contains no name or email address. Emails you view inside {SITE.name} are shown without loading remote images, and your own views
        are not counted. <b>Turning Track opens off</b> stops new tracking images being added; emails already sent keep the image they carry, and
        late opens on them (within those 60 days) are still collected for your dashboard.
      </p>
      <p className="mt-3">
        <b>Drafts you write in Gmail.</b> While Track opens is on (and &ldquo;Also add it to drafts you write in Gmail&rdquo; is left on), our server,
        through the Gmail access you gave for automatic sending, looks at your Gmail drafts about once an hour and when your dashboard syncs. A draft
        addressed to a banker (someone in your tracker, or an address at a bank&apos;s domain) that hasn&apos;t been edited for 10 minutes gets the same
        tracking image added at its end; nothing else in it changes, and drafts to anyone else are never changed. We keep each draft&apos;s recipients,
        subject and tracking ID only until your dashboard has picked them up (at most 14 days). Emails already in Gmail&apos;s Scheduled folder can&apos;t be
        changed.
      </p>
      <p className="mt-3">
        <b>Which sent emails carry the image.</b> With read access to Gmail and Track opens on, our server looks through the emails in your Sent folder from
        the time tracking began (at most 120 days) for that image. Your dashboard gets each one&apos;s recipients, subject, date and tracking ID, and whether it reads as a thank-you;
        nothing from this is stored on our server and the email text isn&apos;t sent on. Tracked emails are added to your {SITE.name} data; the list of emails without the image stays
        in your browser.
      </p>

      <H2>9. Your choices and rights</H2>
      <ul className="list-disc space-y-1 pl-6">
        <li>
          <b>Comparing with other students (off unless you turn it on).</b> On Comparison you can share the kinds of your first emails: your school (from a fixed
          list, else &ldquo;other&rdquo;), the type of bank, the title level, the office, what you had in common, tailored or template, the hour and day, and whether it was
          opened or answered. They&apos;re kept encrypted under a random code instead of your name. To see when two students wrote to the same banker, our server turns
          the banker&apos;s email address into a code that can&apos;t be turned back, and doesn&apos;t keep the address there. No names, bank names or email text are shared. Other
          students only see totals, never one person&apos;s emails and never the results of fewer than 5 students. Stop sharing on that page, or delete your account, and yours are
          deleted.
        </li>
        <li>Download everything: Settings → Account → Download everything (one file with all your data and files).</li>
        <li>
          Delete your account: Settings → Account → Delete my account deletes everything we store for you (your data and files, Google access, which is
          revoked, the send queue, texts, captures, connector tokens and anything you shared on Comparison) and signs you out everywhere.
        </li>
        <li>Turn off Google access only: Follow-ups → Reminders → Turn off. You can also remove access at myaccount.google.com/permissions.</li>
        <li>Remove this browser&apos;s copy: sign out (or clear your browser storage).</li>
        <li>
          Ask what we hold, or ask us to delete it: email{" "}
          <a className="text-navy underline" href={`mailto:${SITE.contact}`}>
            {SITE.contact}
          </a>
          . Include the Google address you sign in with.
        </li>
      </ul>

      <H2>10. Security</H2>
      <p>
        Traffic is HTTPS only. Secrets on our server are encrypted, access tokens and server credentials are stored only as hashes, job calls are signed, and API routes are
        rate-limited. No system is perfectly secure. Use strong passwords on the accounts you connect.
      </p>

      <H2>11. Children</H2>
      <p>{SITE.name} is meant for university students and isn&apos;t directed at children under 13.</p>

      <H2>12. Changes</H2>
      <p>If this policy changes, the date at the top changes too. Material changes will be noted in the app.</p>
    </LegalPage>
  );
}
