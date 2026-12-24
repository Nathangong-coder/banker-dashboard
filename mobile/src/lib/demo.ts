/** Made-up people and sessions for "Try it with sample data" (nothing is saved or sent). */
const now = Date.now();
const iso = (hoursFromNow: number) => new Date(now + hoursFromNow * 3_600_000).toISOString();

export const DEMO_DOCS: Record<string, unknown> = {
  "s:settings": {
    profile: { name: "Sample Student", school: "State University", year: "2029", major: "Economics", email: "you@example.edu", phone: "555-010-0199", linkedin: "linkedin.com/in/sample" },
  },
  "c:d1": { id: "d1", name: "Maya Okafor", bank: "Goldman Sachs", position: "Analyst", email: "maya.okafor@example.com", status: "call_scheduled", call: { at: iso(-20) }, lastEmailedAt: iso(-72) },
  "c:d2": { id: "d2", name: "Priya Raman", bank: "Evercore", position: "Associate", email: "priya.raman@example.com", status: "call_scheduled", call: { at: iso(30) }, prep: { brief: "Associate in Evercore's tech M&A group in San Francisco. Joined after two years as an analyst at a middle-market bank.", commonGround: ["Same major (Economics)", "Both grew up on the West Coast"], intro: "I'm an Economics student at State University, and my internship this summer got me interested in tech deals…", tailored: [{ question: "What drew you to move from a middle-market bank to Evercore?", why: "Her path" }, { question: "How do deal teams in tech M&A split the work at the associate level?", why: "Her group" }] } },
  "c:d3": { id: "d3", name: "Daniel Kim", bank: "Lazard", position: "Analyst", email: "daniel.kim@example.com", status: "replied", lastHeardAt: iso(-30) },
  "c:d4": { id: "d4", name: "Grace Liu", bank: "Morgan Stanley", position: "Analyst", email: "grace.liu@example.com", status: "sent", sentAt: iso(-120) },
  "c:d5": { id: "d5", name: "Omar Haddad", bank: "Qatalyst Partners", position: "Analyst", email: "omar.haddad@example.com", status: "call_scheduled", call: { at: iso(-50) }, lastEmailedAt: iso(-60) },
  "o:contacts": ["d1", "d2", "d3", "d4", "d5"],
  "is:man_demo1": { id: "man_demo1", title: "Moelis Info Session", firm: "Moelis", start: iso(-3), end: iso(-2), allDay: false, source: "manual", people: [], pending: [{ name: "Jordan Lee", firm: "Moelis", title: "Associate", note: "how small deal teams give analysts more responsibility" }], notes: "Generalist program, analysts staff across sectors the first year." },
  "is:man_demo2": { id: "man_demo2", title: "Centerview Partners Info Session", firm: "Centerview Partners", start: iso(50), end: iso(51), allDay: false, source: "manual", people: [], pending: [] },
};
