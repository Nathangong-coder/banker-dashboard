import type { Metadata } from "next";
import Link from "@/components/Link";
import { SITE } from "@/lib/site";
import { H2 } from "@/components/LegalPage";

export const metadata: Metadata = {
  title: "Extension privacy policy",
  description: `What the ${SITE.name} browser extension reads, where it goes, and what it never does.`,
  alternates: { canonical: "/extension/privacy" },
};

/**
 * The extension's own privacy policy: the Chrome Web Store and Edge listings' privacy URL. It describes the STORE build
 * only (npm run pack:extension) and must match extension/manifest.json, extension/consent.js and the store's
 * data-usage answers (extension/README.md): reviewers compare all four. Bump SITE.legalUpdated when it changes. The
 * private test build's extra features are described in extension/README.md.
 */
export default function ExtensionPrivacyPage() {
  return (
    <article className="mx-auto max-w-[760px]">
      <h1 className="text-[34px] leading-tight font-medium tracking-tight text-ink">Extension privacy policy</h1>
      <p className="mt-1 text-[13px] text-muted">
        {SITE.name} for Chrome and Edge · Last updated {SITE.legalUpdated}
      </p>
      <div className="mt-8 space-y-4 text-[14.5px] leading-relaxed text-ink-2">
        <p>
          The {SITE.name} extension has one purpose: to move recruiting information between the page you&apos;re on and your own {SITE.name} account. On LinkedIn it
          saves the profile, search or job you&apos;re viewing. On a job application it fills the form from what you saved. The website itself is covered by the{" "}
          <Link href="/privacy" className="text-navy underline">
            {SITE.name} Privacy Policy
          </Link>
          .
        </p>

        <H2>1. It asks first</H2>
        <p>
          When you install it (and again if what it handles changes), the extension opens a page that lists what it reads and where that goes, with an
          Agree button. Until you agree it reads nothing and fills nothing. You can take your agreement back any time in the extension&apos;s settings.
        </p>

        <H2>2. What it reads</H2>
        <p>Only after you click one of its buttons, or press Fill selected in {SITE.name}, and only the page that needs it:</p>
        <ul className="list-disc space-y-1 pl-6">
          <li>
            <b>A LinkedIn profile:</b> the text shown on that page (name, headline, location, experience, education and similar) and its address.
          </li>
          <li>
            <b>A LinkedIn People search:</b> the names, headlines and profile addresses of the people listed on the page.
          </li>
          <li>
            <b>A LinkedIn job</b> (&ldquo;Track this job&rdquo;): the title, company, location, description and the employer&apos;s application link.
          </li>
          <li>
            <b>A job application</b> (&ldquo;Autofill this page&rdquo; or Fill selected): the form&apos;s questions, field types and answer choices, and the
            page&apos;s visible text. It opens a custom dropdown to read its choices, then closes it. It never reads what&apos;s typed in a password field.
          </li>
        </ul>
        <p>It doesn&apos;t read your browsing history, other tabs, messages, or the passwords saved in your browser.</p>
        <p>
          It also doesn&apos;t check on applications you&apos;ve sent: it never opens an employer&apos;s candidate portal (such as Workday&apos;s Candidate Home) or reads
          your application statuses. {SITE.name} is trying that in a private test copy with its own switch; none of that code is in the extension the stores publish. If
          it ever is, this page changes first and the extension asks for your agreement again.
        </p>

        <H2>3. What it puts into a form</H2>
        <p>
          The answers come from what you saved in {SITE.name} under Applications → My info: your name, email, phone and home address, education, work
          authorization and, only if you filled them in, voluntary answers such as gender, race, veteran or disability status, plus your resume file. It types
          these into the form in front of you. The employer receives them only when you submit the application yourself. It never presses Submit, and never fills
          Social Security numbers, bank or card details.
        </p>

        <H2>4. Where the information goes</H2>
        <ul className="list-disc space-y-1 pl-6">
          <li>
            <b>Your {SITE.name} account.</b> The extension hands what it read to your own {SITE.name} tab ({SITE.url}). {SITE.name} saves the people and jobs you add in
            your account on our server, encrypted, so they&apos;re on every browser you sign in to.
          </li>
          <li>
            <b>The application form you&apos;re filling</b>, on the employer&apos;s or its application system&apos;s site.
          </li>
          <li>
            <b>An AI provider, only if you added your own key</b> in {SITE.name}: the open questions on a form, the page&apos;s visible text, and your education, background,
            writing samples, cover letter and the text of your resume (with your email, phone and street address taken out), to draft answers for you to check. If you add a
            key for the TypeSafe service, it also gets your city and work-authorization answers, to pick dropdown choices. Voluntary answers (gender, race, veteran or disability
            status) and saved logins are never sent to either.
          </li>
        </ul>
        <p>Nothing goes to anyone else. There is no advertising, analytics or tracking in the extension.</p>

        <H2>5. What the extension keeps</H2>
        <ul className="list-disc space-y-1 pl-6">
          <li>Your {SITE.name} address, your settings, and that you agreed.</li>
          <li>A short summary of the last autofill in a tab (how many fields, what was left for you), until the browser closes.</li>
          <li>
            <b>Saved logins (off unless you turn them on):</b> the site, username and password of application accounts you add yourself, encrypted on your device with a key
            made from your PIN (AES-GCM, PBKDF2 with 600,000 rounds). The extension types a login only into the sign-in form of the exact site you saved it for,
            when you started a fill there. The encrypted copy is also kept in your {SITE.name} account so it follows you to your other browsers. Your PIN
            never leaves the extension, so we can&apos;t read a login. Logins are never sent to an AI provider or any other site, and you can delete them all in
            the extension&apos;s settings.
          </li>
        </ul>

        <H2>6. Limited use</H2>
        <p>
          The use of information received from Google APIs and from your browser will adhere to the{" "}
          <a href="https://developer.chrome.com/docs/webstore/program-policies/policies" className="text-navy underline" target="_blank" rel="noreferrer">
            Chrome Web Store User Data Policy
          </a>
          , including the Limited Use requirements. That means:
        </p>
        <ul className="list-disc space-y-1 pl-6">
          <li>We use it only for the purpose at the top of this page.</li>
          <li>We don&apos;t sell it, and don&apos;t pass it to anyone except as section 4 says, to comply with the law, or to fix a security problem.</li>
          <li>We don&apos;t use it for advertising, or to decide on credit or lending.</li>
          <li>No person at {SITE.name} reads it, unless you ask us to look at something specific, or the law requires it.</li>
        </ul>

        <H2>7. Permissions</H2>
        <ul className="list-disc space-y-1 pl-6">
          <li>
            <b>activeTab:</b> access to the tab you&apos;re on, given by your click, until you leave that page.
          </li>
          <li>
            <b>scripting:</b> runs the functions, shipped inside the extension, that read that page and type into that form.
          </li>
          <li>
            <b>storage:</b> keeps what section 5 lists.
          </li>
          <li>
            <b>tabGroups:</b> puts the jobs you picked for Fill selected into one &ldquo;Coverage&rdquo; tab group.
          </li>
          <li>
            <b>{SITE.name}&apos;s own site:</b> a small script on {SITE.name}&apos;s pages connects the extension to your open {SITE.name} tab. It runs nowhere else.
          </li>
          <li>
            <b>Application sites (optional):</b> Workday, Greenhouse, Lever, iCIMS and similar systems, asked only when you choose to fill several pages or several jobs, or a
            form embedded from one of them. Nothing is granted at install, and you can remove a site any time on the extension&apos;s details page.
          </li>
        </ul>
        <p>All of its code ships inside the extension. It loads none from the internet.</p>

        <H2>8. Deleting your information</H2>
        <p>
          Removing the extension deletes everything it keeps in that browser. People, jobs and the encrypted logins saved to your account are deleted when you delete them
          in {SITE.name}, or all at once with Settings → Account → Delete my account.
        </p>

        <H2>9. Changes and contact</H2>
        <p>
          If what the extension does changes, this page changes first, with a new date at the top, and the extension asks for your agreement again. Questions or requests:{" "}
          <a href={`mailto:${SITE.contact}`} className="text-navy underline">
            {SITE.contact}
          </a>
          .
        </p>
      </div>
    </article>
  );
}
