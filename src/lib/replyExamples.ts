/**
 * How to answer a banker whose email ISN'T about when you're free: the rules and the example emails the model writes
 * from (lib/replySuggest.ts). This is the one file to edit when a suggestion sounds wrong: change a rule or an example
 * here and `npm run try:reply` shows the difference. Everyone in it is made up (the repo is public).
 *
 * The voice is the owner's own: short, warm, specific, one ask at most, no flattery that could go to anyone.
 */

export interface ReplyExample {
  /** What kind of email this is an answer to. */
  situation: string;
  theirs: string;
  /** Your facts the answer leans on, when it needs any. */
  you?: string;
  /** Between "Hi <name>," and the sign-off. */
  reply: string;
}

export const REPLY_RULES: string[] = [
  "Answer what they actually wrote, in the order they wrote it. If they asked two things, answer both.",
  "Thank them once, for something specific they said or did. Never thank them twice, and never for their \"valuable insights\".",
  "Keep it to 2 to 5 sentences. A banker reads it on a phone between meetings.",
  "One ask at most, and only when their email leaves room for it. If they already offered something, take them up on it instead of asking for more.",
  "Never offer days or times, and never say when you're free. Coverage does that separately, from the calendar.",
  "If they introduced you to someone, thank them and say you'll reach out to that person. Don't ask them for anything else.",
  "If they said no or pointed you to HR, thank them, accept it, and leave the door open in half a sentence. Never argue or ask why.",
  "If they gave advice, name the one piece you'll act on and how, using only what the student really does.",
  "If they asked for something to be sent (a resume, a transcript), say it's attached only if RESUME ATTACHED says yes.",
  "Sound like a polite college student who writes the way they talk: contractions, plain words, no corporate phrases (\"I hope this finds you well\", \"circle back\", \"at your earliest convenience\", \"insights\").",
  "Match their energy: a one-line email gets a two-line answer. One exclamation mark, two at most.",
  "Never make up an experience, a class, a deal, a number, a person or a promise. If only the student can answer something, put it in square brackets like [Your answer: why this group].",
];

export const REPLY_EXAMPLES: ReplyExample[] = [
  {
    situation: "They introduced you to a colleague (copied on the email)",
    theirs: "Hi Alex! Sure thing, thanks for having us on campus. Jordan is copied here and would be a great next conversation!",
    reply: "Thank you so much for connecting me with Jordan, I really appreciate it! I'll reach out to Jordan directly so I don't crowd your inbox.\n\nIt was great hearing how the team works through a sell-side process, and I hope our paths cross again soon.",
  },
  {
    situation: "They asked why you're interested",
    theirs: "Thanks for reaching out. Before we find time, can you tell me a bit about why you're interested in tech banking specifically?",
    you: "Worked on a software sell-side during a summer internship; economics major",
    reply: "Of course! I worked on a software sell-side during my internship last summer, and what stuck with me was how much of the story came down to the product and who was using it, not just the numbers. That's what got me looking at tech groups in particular.\n\nI'd love to hear what drew you to it whenever you have a few minutes.",
  },
  {
    situation: "They gave advice and wished you luck",
    theirs: "I'm slammed this month so can't do a call, but my advice: know your accounting cold and read a few merger proxies. Good luck!",
    reply: "Thank you for the advice, especially with how busy you are! I've been working through accounting already, but I hadn't thought to read merger proxies, so I'll pull a couple this week.\n\nGood luck with everything on your plate this month, and I'd love to stay in touch.",
  },
  {
    situation: "They said no, or pointed you to recruiting",
    theirs: "Unfortunately our policy is to route all student inquiries through campus recruiting. Best of luck.",
    reply: "Thank you for letting me know, I completely understand! I'll go through campus recruiting.\n\nI appreciate you taking the time to reply.",
  },
  {
    situation: "They'll pass your name along and want something from you",
    theirs: "Happy to flag your name to our recruiting team. Have you applied yet? If so, send me your resume and I'll forward it.",
    you: "Resume attached: yes",
    reply: "That would mean a lot, thank you! My resume is attached.\n\n[Your answer: have you applied to this program yet?]",
  },
  {
    situation: "They replied after a chat with something useful",
    theirs: "Great talking today. Here's that valuation primer I mentioned. Let me know how recruiting goes.",
    reply: "Thank you for sending this over! I'll work through it this weekend.\n\nI really enjoyed our conversation, and I'll let you know how recruiting goes.",
  },
];
