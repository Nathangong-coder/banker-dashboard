import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { demoState } from "../demo";
import { serialize, toDocs } from "../syncDocs";
import { deleteUserData, pushDocs } from "./userData";
import { loadUser, saveUser, type User } from "./users";

/**
 * A test login for app reviewers (ChatGPT plugins, Claude's directory; both ask for an email + password account with
 * sample data and no two-step check, and Coverage itself only has Google sign-in). Off unless COVERAGE_REVIEW_EMAIL and
 * COVERAGE_REVIEW_PASSWORD (16+ characters) are set on the server. It opens one account holding the demo's made-up
 * people, refreshed at each sign-in; it has no Google connection, so nothing it does reaches anyone.
 */
const ID = "review:sample";
export const isReviewUser = (uid: string) => uid === ID;

const creds = () => {
  const email = process.env.COVERAGE_REVIEW_EMAIL?.trim().toLowerCase();
  const password = process.env.COVERAGE_REVIEW_PASSWORD;
  return email && password && password.length >= 16 ? { email, password } : null;
};
export const reviewLoginOn = () => !!creds();

const same = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

export async function reviewSignIn(email: string, password: string): Promise<User | null> {
  const c = creds();
  if (!c) return null;
  const ok = [same(email.trim().toLowerCase(), c.email), same(password, c.password)];
  if (!ok.every(Boolean)) return null;
  const now = new Date().toISOString();
  const u: User = { ...((await loadUser(ID)) ?? { id: ID, createdAt: now }), email: c.email, name: "Sample Reviewer", lastSignInAt: now };
  await saveUser(u);
  // The sample dates are relative to today, so start it over: a review weeks later still has things due.
  const state = demoState() as unknown as Record<string, unknown>;
  await deleteUserData(ID);
  await pushDocs(ID, serialize(toDocs(state)), []);
  return u;
}
