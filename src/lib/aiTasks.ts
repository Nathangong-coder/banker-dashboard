/**
 * What each AI call was for (owner, 2026-12-13: "split it between tasks… a pie chart based on task category"). Each
 * caller names its task (`callApi(…, { task })` → `x-ai-task`); calls that don't fall back to their route's default.
 * Sending an email uses no AI: only drafting does. Pure.
 */

export const AI_CATEGORIES = ["drafting", "reading", "prep", "people", "applications", "templates", "agent", "other"] as const;
export type AiCategory = (typeof AI_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<AiCategory, string> = {
  drafting: "Email drafting",
  reading: "Reading email",
  prep: "Chat prep",
  people: "Finding people",
  applications: "Applications",
  templates: "Templates & lab",
  agent: "Browser agent",
  other: "Other",
};

export const AI_TASKS: Record<string, { label: string; category: AiCategory }> = {
  "draft.first": { label: "First emails", category: "drafting" },
  "draft.followup": { label: "Follow-ups", category: "drafting" },
  "draft.thanks": { label: "Thank-yous", category: "drafting" },
  "draft.checkin": { label: "Check-ins", category: "drafting" },
  "draft.reply": { label: "Scheduling replies", category: "drafting" },
  "draft.suggest": { label: "Suggested replies", category: "drafting" },
  "apply.cover": { label: "Cover letters", category: "drafting" },
  "read.replies": { label: "Reading replies", category: "reading" },
  "read.triage": { label: "Noise filter", category: "reading" },
  "read.availability": { label: "Reading availability", category: "reading" },
  "read.appEmails": { label: "Application emails", category: "reading" },
  "prep.chat": { label: "Coffee chat prep", category: "prep" },
  "prep.bank": { label: "Bank briefs", category: "prep" },
  "prep.grade": { label: "Grading chats", category: "prep" },
  "people.screen": { label: "Screening people", category: "people" },
  "people.keywords": { label: "LinkedIn keywords", category: "people" },
  "people.capture": { label: "Info-session captures", category: "people" },
  "apply.answer": { label: "Application answers", category: "applications" },
  "jobs.review": { label: "Job review", category: "applications" },
  "templates.import": { label: "Importing templates", category: "templates" },
  "templates.generate": { label: "Email lab: new angles", category: "templates" },
  "agent.gmail": { label: "Gmail scheduling (agent)", category: "agent" },
  "agent.apply": { label: "Application autofill (agent)", category: "agent" },
  "keys.test": { label: "Testing keys", category: "other" },
  other: { label: "Other", category: "other" },
};

const ROUTE_TASK: Record<string, string> = {
  "/api/draft": "draft.first",
  "/api/prep": "prep.chat",
  "/api/prep/bank": "prep.bank",
  "/api/prep/grade": "prep.grade",
  "/api/prospect/filter": "people.screen",
  "/api/people/keywords": "people.keywords",
  "/api/infosessions/extract": "people.capture",
  "/api/replies/classify": "read.replies",
  "/api/replies/suggest": "draft.suggest",
  "/api/think/triage": "read.triage",
  "/api/scheduling/parse": "read.availability",
  "/api/apply/emails": "read.appEmails",
  "/api/apply/answer": "apply.answer",
  "/api/apply/choose": "apply.answer",
  "/api/apply/cover": "apply.cover",
  "/api/jobs/review": "jobs.review",
  "/api/templates/organize": "templates.import",
  "/api/templates/generate": "templates.generate",
  "/api/keys/test": "keys.test",
  "/agent": "agent.gmail",
};

/** The task a route's calls count as when the caller didn't say. */
export const taskForRoute = (route: string): string => ROUTE_TASK[route] ?? "other";
export const isTask = (t: unknown): t is string => typeof t === "string" && Object.prototype.hasOwnProperty.call(AI_TASKS, t);
export const categoryOf = (task: string): AiCategory => (isTask(task) ? AI_TASKS[task].category : "other");
export const taskLabel = (task: string) => (isTask(task) ? AI_TASKS[task].label : task);
