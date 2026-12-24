import type { Metadata } from "next";
import Link from "@/components/Link";
import { LandingNav } from "@/components/landing/LandingNav";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { CopyLine } from "@/components/landing/CopyLine";
import { CONNECTOR_TOOLS } from "@/lib/connector";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Coverage in ChatGPT and Claude",
  description: "Connect your Coverage account to ChatGPT or Claude: ask who to follow up with, prepare for coffee chats, log conversations and check application deadlines.",
  alternates: { canonical: "/connectors" },
  openGraph: { title: "Coverage in ChatGPT and Claude", url: "/connectors" },
};

const PROMPTS: [string, string][] = [
  ["Who should I follow up with today?", "Your to-dos: replies and thank-yous you owe, follow-ups, reminders."],
  ["Help me prepare for my call with Priya.", "Who they are, your notes from last time, and questions worth asking."],
  ["I just talked to Marcus at Evercore. Log it and remind me to check back in two weeks.", "Saves the conversation and adds the reminder."],
  ["Where do I stand at Morgan Stanley?", "People you know there, who replied, and your application."],
  ["Which application deadlines are coming up?", "What's due and what's still open."],
];

const HELP: [string, string][] = [
  ["The app says it can't connect, or the window closes and nothing happens", "Remove Coverage from the app's connectors, add it again, and press Connect. Allow pop-ups for the app if your browser blocked one. Connections made before December 24, 2026 have to be added again."],
  ["“This page opens from the app you're connecting”", "You opened the approval page by itself. Start in ChatGPT or Claude: add the connector, then press Connect."],
  ["It says my account is empty", "The app sees the Coverage account you signed in with on the approval page. If your contacts are in a different Google account, disconnect it in the app and connect again with “Use another account”."],
  ["I changed something in the chat and don't see it in Coverage", "Press Sync at the top of Coverage. An open tab also picks changes up by itself within about half an hour."],
  ["It says it can only read", "“Let it make changes” was off when you connected. Disconnect, connect again, and leave it on."],
  ["Calendar invites don't work", "Connect Google in Coverage → Settings → Account and allow Calendar. Everything else works without it."],
  ["How do I disconnect?", "In Coverage: Settings → Account → Connected AI apps → Disconnect. It stops working at once. You can also remove it in the app."],
];

const h2 = "text-[20px] font-bold text-ink";
const card = "rounded-lg border border-line bg-panel p-5";

/** How to connect ChatGPT and Claude (public; both directories' documentation + support link). Tools come from lib/connector.ts. */
export default function ConnectorsPage() {
  const url = `${SITE.url}/api/mcp`;
  return (
    <div className="min-h-screen bg-paper text-ink">
      <LandingNav />
      <main className="mx-auto max-w-4xl space-y-12 px-4 pt-12 pb-20 text-[14px] leading-relaxed text-ink-2">
        <header>
          <h1 className="text-[28px] leading-tight font-bold text-balance text-ink sm:text-[34px]">Use {SITE.name} in ChatGPT and Claude</h1>
          <p className="mt-3 max-w-2xl text-[15px]">Connect once, then ask about your contacts, to-dos and applications in a normal chat. You need a free {SITE.name} account.</p>
          <div className="mt-5 max-w-xl">
            <p className="mb-1 text-[12px] text-muted">Connector address</p>
            <CopyLine text={url} />
          </div>
        </header>

        <section aria-labelledby="connect" className="scroll-mt-24">
          <h2 id="connect" className={h2}>
            Connect
          </h2>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
            <div className={card} id="claude">
              <h3 className="text-[16px] font-semibold text-ink">Claude</h3>
              <ol className="mt-3 list-decimal space-y-1.5 pl-5">
                <li>Open Claude → Settings → Connectors → Add custom connector.</li>
                <li>Name it {SITE.name} and paste the address above. Leave the advanced fields empty.</li>
                <li>Press Add, then Connect. Sign in to {SITE.name} and press Allow.</li>
                <li>In a chat, open the + menu → Connectors and turn {SITE.name} on.</li>
              </ol>
              <p className="mt-3 text-[13px] text-muted">On the web and the desktop app. Once added, it also works on your phone.</p>
              <h4 className="mt-4 text-[13px] font-semibold text-ink">Claude Code</h4>
              <div className="mt-1.5 space-y-1.5">
                <CopyLine text="/plugin marketplace add Nathangong-coder/banker-dashboard" />
                <CopyLine text="/plugin install coverage@recruitify" />
              </div>
              <p className="mt-2 text-[13px] text-muted">Includes seven skills, such as daily plan, chat prep and weekly review.</p>
            </div>
            <div className={card} id="chatgpt">
              <h3 className="text-[16px] font-semibold text-ink">ChatGPT</h3>
              <ol className="mt-3 list-decimal space-y-1.5 pl-5">
                <li>On the web, open Settings → Apps &amp; Connectors → Advanced settings and turn on Developer mode.</li>
                <li>Go back, press Create, name it {SITE.name}, paste the address above and choose OAuth.</li>
                <li>Press Create. Sign in to {SITE.name} and press Allow.</li>
                <li>In a chat, open the + menu and pick {SITE.name}.</li>
              </ol>
              <p className="mt-3 text-[13px] text-muted">
                Developer mode depends on your ChatGPT plan, and menu names change now and then. Once {SITE.name} is in ChatGPT&apos;s directory you can add it there without
                these steps.
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="ask">
          <h2 id="ask" className={h2}>
            Things to ask
          </h2>
          <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-panel">
            {PROMPTS.map(([q, a]) => (
              <li key={q} className="px-5 py-3">
                <p className="font-semibold text-ink">{q}</p>
                <p className="text-[13px] text-muted">{a}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="can">
          <h2 id="can" className={h2}>
            What it can do
          </h2>
          <p className="mt-2 max-w-2xl">
            It can&apos;t send an email, submit an application, or show the text of anyone&apos;s email. ChatGPT and Claude ask you before a tool that changes something, unless you told
            them not to.
          </p>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2">
            {[
              ["Reads", CONNECTOR_TOOLS.filter((t) => t.readOnly)] as const,
              ["Changes, only if you left that on", CONNECTOR_TOOLS.filter((t) => !t.readOnly)] as const,
            ].map(([name, tools]) => (
              <div key={name} className={card}>
                <h3 className="text-[14px] font-semibold text-ink">{name}</h3>
                <ul className="mt-2 space-y-1">
                  {tools.map((t) => (
                    <li key={t.name} title={t.description}>
                      {t.title}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="data">
          <h2 id="data" className={h2}>
            Your data
          </h2>
          <p className="mt-2 max-w-2xl">
            The app gets only what it needs to answer, from your own account, after you press Allow. What it receives is handled by its maker (OpenAI or Anthropic) under their terms.
            Your saved keys, files, and application details like your address are never shared. Details:{" "}
            <Link href="/privacy#ai-apps" className="text-brass-ink underline">
              privacy policy
            </Link>
            .
          </p>
        </section>

        <section id="help" aria-labelledby="help-title" className="scroll-mt-24">
          <h2 id="help-title" className={h2}>
            Help
          </h2>
          <div className="mt-4 divide-y divide-line rounded-lg border border-line bg-panel">
            {HELP.map(([q, a]) => (
              <details key={q} className="group px-5 py-3.5">
                <summary className="cursor-pointer font-semibold text-ink">{q}</summary>
                <p className="mt-1.5">{a}</p>
              </details>
            ))}
          </div>
          <p className="mt-4">
            Still stuck? Email{" "}
            <a href={`mailto:${SITE.contact}?subject=${encodeURIComponent("Coverage connector")}`} className="text-brass-ink underline">
              {SITE.contact}
            </a>{" "}
            with the app you use and what you saw.
          </p>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
}
