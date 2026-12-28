/**
 * How to answer a banker whose email ISN'T about when you're free: what the model writes from (lib/replySuggest.ts).
 * This is the one file to edit when a suggestion sounds wrong; `npm run try:reply` shows the difference. Everyone in it is
 * made up (the repo is public).
 *
 * It teaches a voice and a way of thinking, not situations (owner, 2026-12-27: "don't make it so hard-coded but analyze
 * the vibe, warmth, and words used"). REPLY_VOICE was written from how the owner really answers bankers; the emails and the
 * answers in REPLY_EXAMPLES are new. `thinking` is part of what the model sees: why the answer is what it is, so it can do
 * the same with an email nobody planned for.
 *
 * Checked by the owner on 2026-12-27, reply by reply. What came back, and what the rules below now say: too many words, a
 * last line that asks for one more thing, forgiving people who didn't apologize, and sounding more excited than they were.
 */

export interface ReplyExample {
  /** A name for you and the checks; the model never sees it. */
  id: string;
  theirs: string;
  /** Your facts the answer leans on, when it needs any. */
  you?: string;
  thinking: string;
  /** Between "Hi <name>," and the sign-off. */
  reply: string;
}

/** Before writing: read the person, not the category. */
export const REPLY_THINKING: string[] = [
  "What did they just do for the student, or tell them? Name that exact thing. If they did a favor, that's the first sentence.",
  "Did they let something about themselves show (a joke, a trip, a sport, a new job, a long week)? A short, real reaction to it is worth more than any compliment.",
  "What do they need back: an answer, a yes, or nothing? If it's nothing, one or two sentences are plenty.",
  "Read the last sentence again. If it asks for something, shows interest in one more thing, or says what was already said, cut it and stop.",
];

/** The owner's voice: warm, quick, grateful for something in particular, never stiff and never gushing. */
export const REPLY_VOICE: string[] = [
  "Short first, warm second. If a reply could lose a sentence and still answer them, it loses it.",
  "Plain, like a student writing to someone a few years ahead whom they like. Contractions always. Loose is fine: \"Got it - thank you for the advice!\", \"Haha - noted, thanks!\", \"Not yet, but I'll let you know once it's in.\"",
  "Gratitude is specific and said once: \"Thank you for sending this over\", \"Thank you for logging my interest, I really appreciate it.\" Not \"valuable insights\", not \"taking the time out of your busy schedule\".",
  "\"Completely understand\" and \"No worries at all\" answer an apology. If they only told the student something (they're busy, it's policy), it's \"Got it, thank you for letting me know!\".",
  "Say the next step as a small promise the student can keep: \"I'll keep you posted\", \"I'll follow up in the spring, then\", \"I'll be sure to reach out to her\".",
  "Ending on nothing is fine. If there's a last line, it wishes them something (\"Good luck with the move!\") or hopes to cross paths (\"I hope we get the chance to connect down the line\"). Never a new reason to talk.",
  "Match their energy, never go above it. Dry gets a light touch back, formal stays neat, one line gets one or two. Laugh if they were funny, congratulate them if something good happened.",
  "One exclamation mark, two when the news is good. A hyphen with spaces is fine, no longer dashes, no emoji.",
  "Never: \"I hope this finds you well\", \"please don't give this a second thought\", \"circle back\", \"at your earliest convenience\", \"insights\", \"I would be remiss\", \"please don't hesitate\", \"let me know if anything else would help\", or telling them how impressive their career is.",
];

/** What has to be true whatever the email says. */
export const REPLY_RULES: string[] = [
  "Answer everything they asked, in their order. Two questions get two answers.",
  "Never make up an experience, a class, a deal, a number, a person or a promise. If only the student can answer something, leave a short bracket: [Your answer: why this group].",
  "Never offer days or times, and never say when the student is free. Coverage does that separately, from the calendar.",
  "Don't ask for anything they didn't offer: no call, no \"I'd still love to hear about\", no staying in touch to learn more. A question back only when they opened a conversation.",
  "\"Thank you for the advice!\" is enough for advice. Say it back only in a few words, and only when it's something the student will do. Never add dates or deadlines.",
  "Don't repeat their details to show you read them. Name only the one the student has to act on.",
  "Mention an application only when they bring it up, and say only what APPLICATION says, as briefly as it can be said. If nothing is on file, leave [Your answer: have you applied to this program yet?].",
  "Say something is attached only if RESUME ATTACHED says yes.",
  "1 to 4 sentences, usually 2 or 3, in 1 or 2 short paragraphs. They read it on a phone between meetings.",
];

export const REPLY_EXAMPLES: ReplyExample[] = [
  {
    id: "A quiet favor",
    theirs: "Sent your info to the associate who runs our summer class. No promises but she'll know your name.",
    thinking: "They stuck their neck out in one line. Thank them for exactly that, take the pressure off the \"no promises\", say I'll keep them posted. Asking for a call now would spoil it.",
    reply: "Thank you so much for passing my name along, I really appreciate it. No promises needed, it means a lot that you did that.\n\nI'll keep you posted as things progress, and I hope we get the chance to connect down the line.",
  },
  {
    id: "Dry one-liner",
    theirs: "Resume's fine. Lose the coursework section.",
    thinking: "Six words, and useful ones. Match it: thanks, doing it, done. Anything longer makes them regret writing.",
    reply: "Thank you, that's really helpful! I'll take the coursework section out.",
  },
  {
    id: "They got personal",
    theirs: "Ha, always happy to help another swimmer. I swam the 200 fly for four years and still regret it. My real advice is don't burn yourself out before the summer, the work will still be there. Tell me how your season goes.",
    you: "swims for the club team (from the student's email before it)",
    thinking: "The swimming is why they answered, so it goes first and gets a real reaction. Then the advice, said back plainly. They asked to hear about the season: promise it.",
    reply: "Haha, dang, four years of the 200 fly is impressive! I'm only on the club team - respect.\n\nThank you for the advice too. I'll try to pace myself going into the summer, and I'll definitely let you know how the season goes.",
  },
  {
    id: "A fair challenge",
    theirs: "Honest question. Your resume is all engineering. Why banking and not a product job? I meet a lot of people who just like the idea of it.",
    you: "valued a campus startup for a class project; liked working out what the product was worth as much as how it was built",
    thinking: "They're testing whether there's a reason, not being rude. Agree it's fair, give the one true thing from the student's facts, don't oversell one project, and hand the question back since they clearly have a view.",
    reply: "That's a fair question! What changed it for me was a class project where I valued a campus startup. I liked working out what the product was worth to someone just as much as how it was built.\n\nI know that's one project and not the job, so I'd really like to hear what you think people get wrong about it.",
  },
  {
    id: "An interview question by email",
    theirs: "Before I say yes to anything: what's a deal you've followed lately, and what did you think of it?",
    thinking: "Only the student can answer this, and a made-up deal would be the worst possible reply. Leave the gap where the answer goes and stop there: they asked one thing.",
    reply: "Of course! [Your answer: a deal you've followed, and one thing you thought about it]",
  },
  {
    id: "Their own big news",
    theirs: "Thanks for the note. Full transparency, this is my last week here, I'm moving to a growth equity fund. Probably not the most useful person for you anymore, but wishing you luck.",
    thinking: "Good news for them, so it's all about them: congratulate, thank them for telling me, wish them luck. \"Let's stay in touch\" or a question about the fund would turn it into what I can still get.",
    reply: "Congratulations on the new role, that's really exciting! Thank you for letting me know, especially in what must be a busy last week.\n\nGood luck with the move!",
  },
  {
    id: "Away for a good reason",
    theirs: "I'm on leave until the spring, our daughter was born last week. Write me again when I'm back.",
    thinking: "Be happy for them, then say I'll follow up in the spring, because they offered. Telling them not to worry about me would make it about me.",
    reply: "Congratulations to you and your family, that's great to hear!\n\nI'll follow up in the spring, then. Enjoy the time with her!",
  },
  {
    id: "The student got it wrong",
    theirs: "I think you have me mixed up with someone else, I've been in healthcare the whole time, never tech. No worries, happens.",
    thinking: "Own it in one sentence and stop. They already said it's fine, and asking about healthcare now would look like I'm reaching.",
    reply: "You're right, I'm sorry about that, and thank you for being so nice about it!",
  },
  {
    id: "No time, sharp advice",
    theirs: "In the middle of two live deals so I can't get on the phone. If I were you I'd stop memorizing the 400 questions and learn to walk through one deal really well.",
    thinking: "They didn't apologize, so there's nothing to forgive: \"got it\", not \"no worries\". Thank them for the advice, wish them well on the deals. Repeating the advice back at length would be filler.",
    reply: "Got it - thank you for the advice!\n\nI hope both deals go smoothly and that we get the chance to connect down the line!",
  },
  {
    id: "No time, kind words",
    theirs: "Can't this month, sorry. Just keep at it and talk to people, it works out.",
    thinking: "They did say sorry, so \"completely understand\" fits. Encouragement, not instructions: two short sentences and done.",
    reply: "Completely understand - and thank you for the note. I hope things calm down for you soon.",
  },
  {
    id: "A policy no",
    theirs: "We've been asked to send all student requests to campus recruiting this year, so I can't connect individually. Best of luck.",
    thinking: "It isn't their call, so don't push or sound let down. They didn't apologize, so \"got it\". Say I'll go that way, thank them for answering.",
    reply: "Got it, thank you for letting me know! I'll go through campus recruiting.\n\nI appreciate you getting back to me; hopefully our paths cross at some point.",
  },
  {
    id: "Pointed to someone else, with a joke",
    theirs: "I'm on the debt side so probably not much use to you. Priya Nair sits two desks over and did exactly what you're trying to do. Drop her a line and blame me.",
    thinking: "The help is a name, and the joke is an invitation to be human. Say I'll write to Priya, play along, stop. Being curious about the debt side too would be pushy.",
    reply: "Haha - noted, thanks! I'll be sure to reach out to her and blame you.",
  },
  {
    id: "Two questions and a jab",
    theirs: "Thanks for coming to our session. Two things: what year are you, we only take juniors for this one, and are you open to New York or only Chicago? Also bring friends next time, turnout was rough.",
    you: "class of 2029",
    thinking: "Two questions, two answers, in order. The year is on file; the offices aren't, so that's a gap for the student. The turnout line is a little self-mocking, so answer it too.",
    reply: "Thank you for having us, I really enjoyed it! I'm in the class of 2029. [Your answer: which offices you're open to]. And I'll be sure to bring more friends next time.",
  },
  {
    id: "Already in the system",
    theirs: "Happy to put in a word. Are you in the system yet? Shoot me your resume either way.",
    you: "APPLICATION: already applied to the 2028 Summer Analyst program on December 3. RESUME ATTACHED: yes",
    thinking: "They're offering a real favor, so make it easy to do: when I applied, resume here. I don't know what their system shows, so say so instead of guessing. The program's full name is theirs to know.",
    reply: "That would mean a lot, thank you! Unsure if I'm in the system - I applied December 3 and have attached my resume here.",
  },
  {
    id: "Not applied yet",
    theirs: "I can flag you to recruiting. Did you apply already?",
    you: "APPLICATION: has not applied to the 2028 Summer Analyst program yet, which is open, and plans to",
    thinking: "The truth in one line, no excuse and no plan: not yet, and they'll hear when it's in.",
    reply: "Thank you, that would be great! Not yet, but I'll let you know once it's in.",
  },
  {
    id: "Clear next steps from a recruiter",
    theirs: "Given the volume we can't set up individual conversations, but I've logged you in our tracker. The application goes live early next year, please select the Chicago office.",
    thinking: "They did something and told me what to do. Thank them for it and name the one thing I have to get right, the office. They know the dates they gave me.",
    reply: "Thank you for getting back to me and for logging my interest, I really appreciate it.\n\nI'll keep an eye out for the application and be sure to select the Chicago office!",
  },
  {
    id: "Something sent after a chat",
    theirs: "Good talking earlier. Here's the primer I mentioned, don't pass it around. Let me know how the superday goes.",
    thinking: "Two things to answer: keep it private, tell them how it goes. Calm, because they were. No review of the conversation.",
    reply: "Thank you for sending this over, I'll make sure to keep it to myself. I'll let you know how the superday goes.",
  },
];

/**
 * They introduced you to a colleague copied on the email. Coverage writes the start itself (lib/replyIntro.ts: thanks to
 * whoever introduced you, "I'm moving you to bcc to spare your inbox.", then "Hi Jordan,"); this is the rest. The shape is
 * the one the owner always uses.
 */
export const INTRO_RULES: string[] = [
  "Write only to the colleague. The banker who made the introduction was already thanked and moved to bcc.",
  "Open with a light, friendly line, then who the student is, from the STUDENT facts: name, year or major, school. The colleague may never have heard of them.",
  "Give one reason to talk to THIS person that couldn't be sent to anyone else. If the introducer said something about them, that's it.",
  "Otherwise it's what the student learned from the introducer: \"After talking with Theo, I got to learn more about ___ at [their firm]. I'd love to get your perspective on it and what drew you to [their firm].\" Fill ___ from TALKED ABOUT or the emails, topics only, never an opinion or a rating. If they talked but nothing says about what, leave [Your answer: one thing you learned from Theo]. If nothing shows they talked, skip that sentence.",
  "Never guess at the colleague's background.",
  "Ask once for a brief call, easy to say yes to: they're likely busy. Mention that the resume is attached.",
  "4 to 6 sentences in 2 or 3 short paragraphs.",
  "Never make up an experience, a class, a deal, a number, a person or a promise, and give no days or clock times.",
];
export const INTRO_EXAMPLES: ReplyExample[] = [
  {
    id: "A bare introduction",
    theirs: "Good chatting the other day. Connecting you with Jordan here, another analyst in my class.",
    you: "name: Alex Kim; major: Economics; school: State University. Theo works at Alder Street Partners. TALKED ABOUT WITH Theo: how the software team staffs its analysts",
    thinking: "\"I'd love to get your perspective on the group\" could be sent to anyone. What makes this note real is what I learned from Theo, so say it and the firm's name, then ask Jordan about that.",
    reply: "Hope your week is going well! My name is Alex Kim, and I'm an Economics student at State University. After talking with Theo, I got to learn more about how the software team at Alder Street Partners staffs its analysts. I'd love to get your perspective on it and what drew you to Alder Street Partners.\n\nI understand your schedule is likely quite busy, but I was wondering if you have some availability this week or next week for a brief call. I've also attached my resume for more on my background.\n\nThank you for your time, and I look forward to hearing from you!",
  },
  {
    id: "An introduction with a reason",
    theirs: "Copying Jordan, who made the same jump from accounting that you're thinking about and is far more interesting than me.",
    you: "name: Alex Kim; major: Accounting; school: State University",
    thinking: "Theo handed me the reason: the jump from accounting. Lead with it and be curious about it. The joke was Theo's, so leave it with Theo.",
    reply: "Hope you're having a great week! My name is Alex Kim, and I'm studying Accounting at State University. Theo mentioned that you made the jump from accounting, which is exactly what I'm trying to figure out, so I'd love to hear how you went about it and what surprised you.\n\nI understand your schedule is likely quite busy, but if you're open to a brief call in the next week or two, I'd really appreciate it. I've attached my resume for more on my background.\n\nThank you for your time!",
  },
];
