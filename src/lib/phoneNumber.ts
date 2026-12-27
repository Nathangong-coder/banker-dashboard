/**
 * The phone Coverage's shared number may ring (owner, 2026-12-27: one number for everyone, you only type yours). Pure;
 * `npm run check:replyalert`. US and Canada only: Coverage pays for the calls, and the Caribbean and premium numbers that
 * also start with +1 cost 10 to 50 times more (the usual way these forms are abused).
 */
const NOT_US_CA = new Set(
  // Caribbean, Bermuda, Pacific territories, Puerto Rico; then toll-free and premium.
  "242 246 264 268 284 340 345 441 473 649 658 664 670 671 684 721 758 767 784 787 809 829 849 868 869 876 939 500 521 522 533 544 566 577 588 700 710 800 822 833 844 855 866 877 888 900".split(" "),
);

/** What you typed → "+14255550123", or why it can't be called. */
export function callable(typed: string): { phone: string } | { error: string } {
  const plus = typed.trim().startsWith("+");
  const d = typed.replace(/\D/g, "");
  if (plus && !d.startsWith("1")) return { error: "Coverage can only call US and Canadian numbers for now." };
  const n = d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
  if (n.length !== 10) return { error: "Type your 10-digit phone number, area code first." };
  const area = n.slice(0, 3);
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(n) || /^.11/.test(area) || n.slice(3, 6) === "976") return { error: "That isn't a phone number Coverage can call. Check the digits." };
  if (NOT_US_CA.has(area)) return { error: "Coverage can only call regular US and Canadian numbers for now." };
  return { phone: `+1${n}` };
}

/** "+14255550123" → "(425) 555-0123". Anything else as it is. */
export const phoneLabel = (e164: string) => e164.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3");

/** How a code is read out: each digit on its own, twice. */
export function codeScript(code: string): string[] {
  const digits = `${code.split("").join(", ")}.`;
  return ["Hi, this is Coverage. Here is your code.", digits, "Once more.", digits, "If you didn't ask for this, you can hang up. Goodbye."];
}
