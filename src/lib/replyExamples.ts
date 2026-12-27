/**
 * How to answer a banker whose email ISN'T about when you're free: the rules and the example emails the model writes
 * from (lib/replySuggest.ts). This is the one file to edit when a suggestion sounds wrong: change a rule or an example
 * here and `npm run try:reply` shows the difference. Everyone in it is made up (the repo is public).
 *
 * One of them is a reply the owner sent, word for word, without the names (2026-12-27). The voice is theirs: short, warm, specific, one ask at most, no flattery that could go to anyone.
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
  "If they named someone to talk to, thank them and say you'll reach out to that person. Don't ask them for anything else.",
  "If they said no or pointed you to HR, thank them, accept it, and leave the door open in half a sentence. Never argue or ask why.",
  "If they gave advice, pick up the piece of THEIR advice you'd act on, in your own words. When it's general, keep yours general too. Promise no dates or deadlines, and never carry advice over from an example.",
  "If they already did something for you (forwarded a resume, put in a word), thank them for exactly that and say you'll keep them posted. Ask for nothing more.",
  "Mention an application only when they bring it up, and then say only what APPLICATION says. If it says nothing is on file, leave [Your answer: have you applied to this program yet?].",
  "If they asked for something to be sent (a resume, a transcript), say it's attached only if RESUME ATTACHED says yes.",
  "Sound like a polite college student who writes the way they talk: contractions, plain words, no corporate phrases (\"I hope this finds you well\", \"circle back\", \"at your earliest convenience\", \"insights\").",
  "Match their energy: a one-line email gets a two-line answer. One exclamation mark, two at most.",
  "Never make up an experience, a class, a deal, a number, a person or a promise. If only the student can answer something, put it in square brackets like [Your answer: why this group].",
];

export const REPLY_EXAMPLES: ReplyExample[] = [
  {
    situation: "They forwarded your resume",
    theirs: "I passed your resume along to our recruiting team.",
    reply: "Thank you so much for forwarding my resume to the recruiting team. I really appreciate your help.\n\nI'll keep you posted as things progress, and I hope we get the chance to connect down the line.",
  },
  {
    situation: "They named a colleague you should talk to (not copied)",
    theirs: "Hi Alex! Thanks for having us on campus. Jordan Lee on my team would be a great next conversation, feel free to reach out and mention my name.",
    reply: "Thank you so much for pointing me to Jordan, I really appreciate it! I'll reach out and mention that you sent me.\n\nIt was great having you on campus, and I hope our paths cross again soon.",
  },
  {
    situation: "They asked why you're interested",
    theirs: "Thanks for reaching out. Before we find time, can you tell me a bit about why you're interested in tech banking specifically?",
    you: "Worked on a software sell-side during a summer internship; liked how much of the story came down to the product",
    reply: "Of course! I worked on a software sell-side during my internship last summer, and what stuck with me was how much of the story came down to the product and who was using it, not just the numbers. That's what got me looking at tech groups in particular.\n\nI'd love to hear what drew you to it whenever you have a few minutes.",
  },
  {
    situation: "Too busy to talk, but gave specific advice",
    theirs: "I'm slammed this month so can't do a call, but my advice: know your accounting cold and read a few merger proxies. Good luck!",
    reply: "Thank you for the advice, especially with how busy you are! I'll make accounting the priority and work through a few merger proxies.\n\nI hope we get the chance to connect down the line.",
  },
  {
    situation: "Too busy to talk, with general advice",
    theirs: "Sorry, I can't find the time right now. Talk to as many people as you can and figure out which group you actually like.",
    reply: "I completely understand, and thank you for the advice! I'll keep talking to people in different groups and see where I fit best.\n\nI'd love to stay in touch.",
  },
  {
    situation: "They said no, or pointed you to recruiting",
    theirs: "Unfortunately our policy is to route all student inquiries through campus recruiting. Best of luck.",
    reply: "Thank you for letting me know, I completely understand! I'll go through campus recruiting.\n\nI appreciate you taking the time to reply.",
  },
  {
    situation: "They asked if you've applied, and you have",
    theirs: "Happy to flag your name to our recruiting team. Have you applied yet? If so, send me your resume and I'll forward it.",
    you: "APPLICATION: already applied to the 2028 Summer Analyst program on December 3. Resume attached: yes",
    reply: "That would mean a lot, thank you! I submitted my application for the 2028 Summer Analyst program on December 3, and my resume is attached.\n\nPlease let me know if anything else would be helpful.",
  },
  {
    situation: "They asked if you've applied, and you haven't",
    theirs: "I can put in a word with recruiting. Did you apply already?",
    you: "APPLICATION: has not applied to the 2028 Summer Analyst program yet, which is open, and plans to",
    reply: "That would mean a lot, thank you! I haven't applied yet, but I'm planning to, and I'll let you know as soon as it's in.",
  },
  {
    situation: "The application isn't open yet",
    theirs: "I've added you to our list. Applications should open early next year on our careers page, so please apply to the Chicago office then.",
    reply: "Thank you for adding me to the list, I really appreciate it! I'll keep an eye out for the application early next year and apply to the Chicago office when it opens.",
  },
  {
    situation: "They asked if you've applied, and nothing is on file",
    theirs: "Have you applied yet? If so, send me your resume and I'll forward it.",
    you: "APPLICATION: nothing on file. Resume attached: yes",
    reply: "That would mean a lot, thank you! My resume is attached.\n\n[Your answer: have you applied to this program yet?]",
  },
  {
    situation: "They replied after a chat with something useful",
    theirs: "Great talking today. Here's that valuation primer I mentioned. Let me know how recruiting goes.",
    reply: "Thank you for sending this over! I'm looking forward to working through it.\n\nI really enjoyed our conversation, and I'll let you know how recruiting goes.",
  },
];

/**
 * They introduced you to a colleague copied on the email. Coverage writes the start itself ("Thank you so much for
 * connecting us, Theo! I'm moving you to bcc to save your inbox." and "Hi Jordan,", lib/replyIntro.ts); this is the rest.
 */
export const INTRO_RULES: string[] = [
  "Write only to the colleague. The banker who made the introduction was already thanked and moved to bcc.",
  "Say in one sentence who the student is, from the STUDENT facts: the colleague may never have heard of them.",
  "Ask for a quick call, once. Offer to send availability, but give no days or times.",
  "Say the resume is attached.",
];
export const INTRO_EXAMPLES: ReplyExample[] = [
  {
    situation: "They introduced you to a colleague (copied on the email)",
    theirs: "Hi Alex! Sure thing, thanks for having us on campus. Jordan is copied here and would be a great next conversation!",
    you: "major: Economics; school: State University; background: worked on a software sell-side during a summer internship",
    reply: "It's great to meet you! I'm an Economics student at State University, and working on a software sell-side during my internship last summer got me interested in tech banking. I'd love to hear how you found your way to your group.\n\nIf you happen to be available, I would love the chance to connect for a quick call sometime. I can send my availability, and I've attached my resume for your reference.",
  },
];
