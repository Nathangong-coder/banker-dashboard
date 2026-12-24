/**
 * Demo videos for the landing pages (owner, 2026-11-30: "placeholder videos to remind me to have you click & record
 * videos at some point"). `url` empty = a placeholder ("Demo video coming soon" + a link into the live demo). Paste a
 * YouTube / Vimeo link or an .mp4 / .webm URL to show the video. `record` is the shot list for whoever records it:
 * visible on the placeholder only on localhost or with ?record=1 (components/landing/DemoSlot.tsx), and in TODO.md.
 */
export interface DemoVideoDef {
  title: string;
  url: string;
  /** About how long it should be. */
  seconds: number;
  /** What to show, click by click (the live demo has the data for all of it). */
  record: string;
  /** The page of the live demo it shows (a full page load: ?demo=1 boots the demo). */
  demo: string;
}

export type DemoId = "overview" | "find" | "outreach" | "followups" | "coverage" | "prep" | "applications" | "text" | "extension" | "claude";

export const DEMOS: Record<DemoId, DemoVideoDef> = {
  overview: {
    title: "Coverage in 2 minutes",
    url: "",
    seconds: 120,
    record: "Setup (year → two cycles → firms with a sponsorship flag) → Home's cycles → Outreach: draft & schedule one bank → To-do → the 9 PM text preview.",
    demo: "/?demo=1&tour=1",
  },
  find: {
    title: "Find the right bankers",
    url: "",
    seconds: 60,
    record: "Find people: pick 2 firms → Who qualifies (analysts + associates, UCLA hook) → Checks → Run → live feed of people added with why.",
    demo: "/find?demo=1",
  },
  outreach: {
    title: "Draft and schedule first emails",
    url: "",
    seconds: 60,
    record: "Outreach home → open a bank → tick 2 people → Draft & schedule → open a draft (the personal line highlighted) → Outgoing shows the times.",
    demo: "/outreach?demo=1",
  },
  followups: {
    title: "Never miss a follow-up",
    url: "",
    seconds: 45,
    record: "To-do (overdue / today) → Cold outreach: follow-ups due → Draft all in Gmail → Warm: a thank-you owed after a call.",
    demo: "/todo?demo=1",
  },
  coverage: {
    title: "Every firm, every cycle",
    url: "",
    seconds: 45,
    record: "Process: switch Summer 2027 / 2028 boards → drag a firm to Superday → Bank coverage grid → open a bank page.",
    demo: "/process?demo=1",
  },
  prep: {
    title: "Walk into every coffee chat prepared",
    url: "",
    seconds: 45,
    record: "Calendar → Prep me on a chat → brief, intro, questions → after: Log how it went → the thank-you reminder.",
    demo: "/prep?demo=1",
  },
  applications: {
    title: "Apply faster",
    url: "",
    seconds: 45,
    record: "Applications → Find jobs → Add to my list → Autofill on a Workday form with the extension (stops before Submit).",
    demo: "/applications?demo=1",
  },
  text: {
    title: "The 9 PM text",
    url: "",
    seconds: 30,
    record: "Reminders → Your text builder → preview → the WhatsApp message on a phone.",
    demo: "/reminders?demo=1",
  },
  extension: {
    title: "The Chrome extension",
    url: "",
    seconds: 45,
    record: "Add from the Chrome Web Store → a LinkedIn profile → Add to tracker + find email → it appears in Coverage.",
    demo: "/extension",
  },
  claude: {
    title: "Coverage in ChatGPT and Claude",
    url: "",
    seconds: 30,
    record: "ChatGPT or Claude with Coverage connected: \"who should I follow up with today?\" → \"log my call with Marcus\".",
    demo: "/connectors",
  },
};
