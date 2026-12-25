import { ThankYou } from "./thank-you";

/** Separate view's Info session email: a first email to someone you met there (your info-session template, resume attached). */
export default function SessionEmail() {
  return <ThankYou only="session" />;
}
