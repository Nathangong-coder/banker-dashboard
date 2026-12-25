/**
 * The slices of the website's saved state the app reads and writes (the full shapes are src/lib/types.ts on the
 * website; account sync stores them as JSON docs: `c:<id>` per contact, `is:<id>` per info session, `s:<field>`).
 * Unknown fields are kept untouched when the app writes a doc back.
 */
export interface Contact {
  id: string;
  name: string;
  firstName?: string;
  lastName?: string;
  bank: string;
  position?: string;
  email?: string;
  linkedin?: string;
  region?: string;
  team?: string;
  status?: string;
  comment?: string;
  sentAt?: string;
  lastEmailedAt?: string;
  lastHeardAt?: string;
  repliedAt?: string;
  handledAt?: string;
  lastTouchAt?: string;
  followUps?: number;
  location?: string;
  metAt?: { sessionId: string; at: string }[];
  call?: { at: string; eventId?: string; link?: string };
  chats?: { id: string; at: string; kind?: string; notes?: string }[];
  prep?: CoffeePrep;
  referral?: { at: string };
  [k: string]: unknown;
}

export interface CoffeePrep {
  brief?: string;
  path?: { role: string; org: string; when: string }[];
  commonGround?: string[];
  intro?: string;
  tailored?: { question: string; why: string }[];
  asked?: string[];
  notes?: string;
}

export interface SessionPerson {
  name: string;
  title?: string;
  firm?: string;
  email?: string;
  linkedin?: string;
  note?: string;
  [k: string]: unknown;
}

export interface InfoSession {
  id: string;
  title: string;
  firm: string;
  start: string;
  end: string;
  allDay: boolean;
  source: "calendar" | "manual";
  attended?: boolean;
  people: string[];
  pending?: SessionPerson[];
  notes?: string;
  [k: string]: unknown;
}

export interface Profile {
  name?: string;
  school?: string;
  year?: string;
  major?: string;
  email?: string;
  phone?: string;
  linkedin?: string;
  signature?: string;
}

export interface Template {
  id: string;
  name: string;
  subject: string;
  body: string;
}
