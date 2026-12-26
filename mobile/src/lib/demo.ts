import { DEMO_REPLIES } from "./reply";

/** Made-up people and sessions for "Try it with sample data" (nothing is saved or sent). */
const now = Date.now();
const iso = (hoursFromNow: number) => new Date(now + hoursFromNow * 3_600_000).toISOString();

export const DEMO_DOCS: Record<string, unknown> = {
  "s:settings": {
    profile: { name: "Sample Student", school: "State University", year: "2029", major: "Economics", email: "you@example.edu", phone: "555-010-0199", linkedin: "linkedin.com/in/sample" },
  },
  "c:d1": { id: "d1", name: "Maya Okafor", bank: "Goldman Sachs", position: "Analyst", region: "SF", team: "Tech", sentAt: iso(-24 * 10), email: "maya.okafor@example.com", status: "call_scheduled", call: { at: iso(-20) }, lastEmailedAt: iso(-72) },
  "c:d2": { id: "d2", name: "Priya Raman", bank: "Evercore", position: "Associate", region: "SF", team: "Tech", sentAt: iso(-24 * 12), email: "priya.raman@example.com", status: "call_scheduled", call: { at: iso(30) }, prep: { brief: "Associate in Evercore's tech M&A group in San Francisco. Joined after two years as an analyst at a middle-market bank.", commonGround: ["Same major (Economics)", "Both grew up on the West Coast"], intro: "I'm an Economics student at State University, and my internship this summer got me interested in tech deals…", tailored: [{ question: "What drew you to move from a middle-market bank to Evercore?", why: "Her path" }, { question: "How do deal teams in tech M&A split the work at the associate level?", why: "Her group" }] } },
  "c:d3": { id: "d3", name: "Daniel Kim", bank: "Lazard", position: "Analyst", region: "NY", team: "Generalist", sentAt: iso(-24 * 6), lastEmailedAt: iso(-24 * 6), email: "daniel.kim@example.com", status: "replied", lastHeardAt: iso(-30), lastReply: { at: iso(-30), messageId: "sample-d3", text: DEMO_REPLIES.d3.text } },
  "c:d4": { id: "d4", name: "Grace Liu", bank: "Morgan Stanley", position: "Analyst", region: "SF", team: "Tech", email: "grace.liu@example.com", status: "sent", sentAt: iso(-120) },
  "c:d5": { id: "d5", name: "Omar Haddad", bank: "Qatalyst Partners", position: "Analyst", region: "SF", team: "Tech", sentAt: iso(-24 * 9), email: "omar.haddad@example.com", status: "call_scheduled", call: { at: iso(-50) }, lastEmailedAt: iso(-60) },
  "c:d6": { id: "d6", name: "Ethan Brooks", bank: "Robert W. Baird", position: "Analyst", email: "ethan.brooks@example.com", region: "NY", team: "Generalist", status: "sent", sentAt: iso(-24 * 9), followUps: 0 },
  "c:d7": { id: "d7", name: "Sofia Martinez", bank: "Robert W. Baird", position: "Associate", email: "sofia.martinez@example.com", region: "NY", team: "Generalist", status: "followed_up", sentAt: iso(-24 * 18), lastTouchAt: iso(-24 * 8), followUps: 1 },
  "c:d8": { id: "d8", name: "Liam Chen", bank: "Stifel", position: "Analyst", email: "liam.chen@example.com", region: "SF", team: "Tech", status: "sent", sentAt: iso(-24 * 7), followUps: 0 },
  "c:d9": { id: "d9", name: "Ava Patel", bank: "Stifel", position: "Analyst", email: "ava.patel@example.com", region: "SF", team: "Tech", status: "sent", sentAt: iso(-24 * 12), followUps: 0 },
  "c:d10": { id: "d10", name: "Noah Bennett", bank: "UBS", position: "Analyst", email: "noah.bennett@example.com", region: "SF", team: "Tech", status: "sent", sentAt: iso(-24 * 5), followUps: 0 },
  "c:d11": { id: "d11", name: "Chloe Nguyen", bank: "Jefferies", position: "Associate", email: "chloe.nguyen@example.com", region: "SF", team: "Tech", status: "sent", sentAt: iso(-24 * 6), followUps: 0 },
  "c:d12": { id: "d12", name: "Lucas Rivera", bank: "Houlihan Lokey", position: "Analyst", region: "LA", team: "Generalist", status: "new" },
  "c:d13": { id: "d13", name: "Hannah Scott", bank: "Houlihan Lokey", position: "Analyst", email: "hannah.scott@example.com", region: "LA", team: "Generalist", status: "new" },
  "c:d14": { id: "d14", name: "Ben Turner", bank: "PJT Partners", position: "Analyst", email: "ben.turner@example.com", region: "NY", team: "Generalist", status: "ignored", sentAt: iso(-24 * 30), followUps: 2 },
  "c:d15": { id: "d15", name: "Ruby Lane", bank: "Piper Sandler", position: "Associate", email: "ruby.lane@example.com", region: "SF", team: "Tech", status: "replied", sentAt: iso(-24 * 8), lastEmailedAt: iso(-24 * 8), lastHeardAt: iso(-5), lastReply: { at: iso(-5), messageId: "sample-d15", text: DEMO_REPLIES.d15.text } },
  "o:contacts": ["d1", "d2", "d3", "d4", "d5", "d6", "d7", "d8", "d9", "d10", "d11", "d12", "d13", "d14", "d15"],
  "cm:processAt\u0000goldmansachs": "first",
  "cm:processAt\u0000evercore": "applied",
  "is:man_demo1": { id: "man_demo1", title: "Moelis 2028 SA Diversity Info Session (must go)", firm: "Moelis", start: iso(-3), end: iso(-2), allDay: false, source: "manual", people: [], pending: [{ name: "Jordan Lee", firm: "Moelis", title: "Associate", note: "how small deal teams give analysts more responsibility" }], notes: "Generalist program, analysts staff across sectors the first year." },
  "is:man_demo2": { id: "man_demo2", title: "Centerview Partners Info Session", firm: "Centerview Partners", start: iso(50), end: iso(51), allDay: false, source: "manual", people: [], pending: [] },
};
