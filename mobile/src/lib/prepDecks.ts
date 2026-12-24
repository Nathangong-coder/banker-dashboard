/**
 * Interview prep decks: the questions IB interviews actually ask, each with the points a strong answer covers (an
 * outline to say in your own words, not a script). Behavioral answers need your story, so they're prompts.
 */
export interface Card {
  q: string;
  a: string;
}
export interface Deck {
  id: string;
  title: string;
  blurb: string;
  icon: "person" | "calculator" | "trending-up" | "git-merge" | "briefcase";
  cards: Card[];
}

export const DECKS: Deck[] = [
  {
    id: "story",
    title: "Your story",
    blurb: "Resume walk-through, why banking, why this firm",
    icon: "person",
    cards: [
      { q: "Walk me through your resume.", a: "90 seconds, in order: where you're from and why your school / major → each experience as one decision and what you learned → what pulled you to banking → why you're talking to them now. End on the role, not on a detail." },
      { q: "Why investment banking?", a: "Two or three reasons tied to your own experiences (a deal you saw, a project, a person you talked to), not prestige or money. Show you know the job: long hours, analysis, client work, learning fast." },
      { q: "Why our firm?", a: "Specific: a person you spoke with and what they said, a deal or group the firm is known for, the culture or analyst structure. Name the people you've networked with." },
      { q: "Tell me about a time you worked on a team under pressure.", a: "STAR: situation in one line, your task, the actions YOU took (two or three), the result with a number if you have one, and what you'd do again." },
      { q: "What's a weakness?", a: "A real one that doesn't kill the job, what you've done about it, and evidence it's getting better." },
      { q: "Tell me about a deal you've followed.", a: "Who bought whom, the price and multiple if you know it, why the buyer did it (strategic fit, synergies, growth), how it was paid for, and your own view of whether it made sense." },
    ],
  },
  {
    id: "accounting",
    title: "Accounting",
    blurb: "Three statements, how they connect",
    icon: "calculator",
    cards: [
      { q: "Walk me through the three financial statements.", a: "Income statement: revenue down to net income over a period. Balance sheet: assets = liabilities + equity at a point in time. Cash flow statement: starts from net income, adjusts for non-cash items and working capital, then investing and financing, ending in the change in cash." },
      { q: "How do the three statements link?", a: "Net income flows to the top of the cash flow statement and into retained earnings. Non-cash items (depreciation) are added back. The ending cash on the cash flow statement becomes cash on the balance sheet. Changes in balance sheet items drive the working capital, investing and financing lines." },
      { q: "Depreciation goes up by $10. Walk me through the statements (40% tax rate).", a: "IS: operating income −10, net income −6. CFS: net income −6, add back +10 depreciation, cash +4. BS: PP&E −10, cash +4 → assets −6; retained earnings −6 → equity −6. Balanced." },
      { q: "What's working capital?", a: "Current assets minus current liabilities (in valuation, usually without cash and debt). An increase uses cash, a decrease frees it." },
      { q: "If you could use only one statement to judge a company, which?", a: "Usually the cash flow statement: it shows the real cash the business makes and spends, which is harder to dress up than earnings." },
    ],
  },
  {
    id: "valuation",
    title: "Valuation & DCF",
    blurb: "EV vs equity value, comps, DCF",
    icon: "trending-up",
    cards: [
      { q: "Enterprise value vs equity value?", a: "Equity value = what the shares are worth. Enterprise value = the whole business to all capital providers: equity value + debt + preferred + minority interest − cash." },
      { q: "What are the main ways to value a company?", a: "Comparable companies (trading multiples), precedent transactions (multiples paid in past deals, usually higher because of control premiums) and the DCF (intrinsic value). For a buyout, an LBO shows what a sponsor could pay." },
      { q: "Walk me through a DCF.", a: "Project unlevered free cash flow for 5–10 years, find a terminal value (perpetuity growth or exit multiple), discount both to today at the WACC, add them up for enterprise value, then bridge to equity value and divide by diluted shares." },
      { q: "What's WACC?", a: "The blended cost of the company's capital: cost of equity × equity weight + after-tax cost of debt × debt weight. Cost of equity usually from CAPM: risk-free rate + beta × equity risk premium." },
      { q: "Why might two companies trade at different EV/EBITDA multiples?", a: "Growth, margins, risk, size, how predictable their cash flows are, and capital intensity. Faster-growing, less risky businesses earn higher multiples." },
    ],
  },
  {
    id: "deals",
    title: "M&A and LBOs",
    blurb: "Accretion / dilution, how an LBO works",
    icon: "git-merge",
    cards: [
      { q: "Is a deal accretive or dilutive?", a: "Compare the buyer's EPS after the deal with before. Quick test for an all-stock deal: if the buyer's P/E is higher than the target's (at the price paid), it's usually accretive. With cash or debt, compare the target's earnings yield to the after-tax cost of the cash or debt used." },
      { q: "Why would a company buy another?", a: "Growth it can't build fast enough, cost or revenue synergies, new products or markets, talent or technology, scale, or taking out a competitor." },
      { q: "Walk me through an LBO.", a: "A sponsor buys the company with mostly debt and some equity, uses the company's cash flow to pay down debt, grows EBITDA, and sells in 3–7 years. Returns come from EBITDA growth, debt paydown and any multiple expansion." },
      { q: "What makes a good LBO candidate?", a: "Steady, predictable cash flows, low capital needs, a strong market position, room to cut costs or grow, and a realistic exit." },
    ],
  },
];
