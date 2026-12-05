import type { Region } from "./types";

const STATES =
  "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia";
const STATE_CODES = "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC";
/** A US state, by name or as ", XX" (codes are upper case only: ", in" isn't Indiana). */
const STATE_NAME = new RegExp(`\\b(${STATES})\\b`, "i");
const STATE_CODE = new RegExp(`,\\s*(${STATE_CODES})\\b`);
const US_COUNTRY = /\b(United States|USA|U\.S\.A?\.?)\b/i;
/** Places that are clearly the US whatever else the text says (the offices you recruit for). */
const US_CITY = /\b(New York|Manhattan|Brooklyn|Chicago|Los Angeles|San Francisco|Bay Area|Silicon Valley|Palo Alto|Menlo Park|Santa Monica|Century City|Beverly Hills)\b|\b(NYC|SF)\b/;

/**
 * Countries and the big non-US finance cities (owner, 2026-12-04: Find people kept bankers in London, Hong Kong…).
 * LinkedIn writes "London, England, United Kingdom", "London Area, United Kingdom", "Hong Kong SAR", "Singapore".
 */
const FOREIGN = new RegExp(
  "\\b(" +
    [
      "United Kingdom|U\\.K\\.|England|Scotland|Wales|Northern Ireland|Ireland|London|Manchester|Birmingham|Edinburgh|Glasgow|Leeds|Bristol|Dublin",
      "France|Paris|Germany|Deutschland|Frankfurt|Munich|München|Berlin|Hamburg|Düsseldorf|Dusseldorf|Spain|Madrid|Barcelona|Italy|Milan|Milano|Rome",
      "Netherlands|Amsterdam|Belgium|Brussels|Luxembourg|Switzerland|Zurich|Zürich|Geneva|Austria|Vienna|Sweden|Stockholm|Norway|Oslo|Denmark|Copenhagen",
      "Finland|Helsinki|Poland|Warsaw|Portugal|Lisbon|Greece|Athens|Turkey|Türkiye|Istanbul|Czechia|Czech Republic|Prague|Hungary|Budapest|Romania|Bucharest",
      "Israel|Tel Aviv|United Arab Emirates|UAE|Dubai|Abu Dhabi|Saudi Arabia|Riyadh|Qatar|Doha|Bahrain|Kuwait|Egypt|Cairo",
      "India|Mumbai|Bengaluru|Bangalore|New Delhi|Delhi|Gurugram|Gurgaon|Noida|Pune|Hyderabad|Chennai|Kolkata|Pakistan|Karachi|Bangladesh|Sri Lanka",
      "China|Beijing|Shanghai|Shenzhen|Hong Kong|Macau|Singapore|Japan|Tokyo|Osaka|South Korea|Korea|Seoul|Taiwan|Taipei|Philippines|Manila|Indonesia|Jakarta",
      "Malaysia|Kuala Lumpur|Thailand|Bangkok|Vietnam|Australia|Sydney|Melbourne|Brisbane|New Zealand|Auckland",
      "Canada|Toronto|Montreal|Montréal|Vancouver|Calgary|Ontario|Quebec|Québec|British Columbia|Alberta",
      "Mexico|Brazil|São Paulo|Sao Paulo|Rio de Janeiro|Argentina|Buenos Aires|Chile|Colombia|Bogotá|Bogota|Peru|South Africa|Johannesburg|Cape Town|Nigeria|Lagos|Kenya|Nairobi",
    ].join("|") +
    ")\\b",
  "i",
);

/** The text if it's a place outside the US ("London, England, United Kingdom", "Hong Kong SAR"), else undefined. */
export function abroad(place: string | undefined): string | undefined {
  const t = place?.trim();
  if (!t) return undefined;
  if (US_COUNTRY.test(t) || STATE_NAME.test(t) || STATE_CODE.test(t) || US_CITY.test(t)) return undefined;
  return FOREIGN.test(t) ? t : undefined;
}

/** A US state named in the text ("Charlotte, North Carolina, United States" → North Carolina), else undefined. */
export function usStateIn(place: string | undefined): string | undefined {
  const t = place?.trim() ?? "";
  return t.match(STATE_NAME)?.[1] ?? t.match(STATE_CODE)?.[1];
}

/** Region from any location text. Shared by the browser (sheet parsing) and server routes (enrichment checks). */
export function detectRegion(...hints: (string | undefined)[]): Region {
  const text = hints.filter(Boolean).join(" ");
  // Abroad first: "Irvine, Scotland" isn't Irvine CA, "San José, Costa Rica" isn't the Bay Area.
  if (abroad(text)) return "Other";
  // "Manhattan Beach, California" is LA, not New York.
  if (/\b(NY|NYC|New York|Manhattan(?!\s+Beach)|Brooklyn)\b/i.test(text)) return "NY";
  if (/\b(Chicago|CHI)\b/i.test(text)) return "CHI";
  // LA before SF: "Los Angeles, California" is LA, not the Bay Area. "LA" only in capitals ("La Jolla" isn't LA).
  if (/\b(LA|L\.A\.)\b/.test(text) || /\b(Los Angeles|Century City|Santa Monica|Beverly Hills|Manhattan Beach|El Segundo|Culver City|Irvine|Newport Beach|Orange County|Pasadena)\b/i.test(text)) return "LA";
  if (/\b(SF|San Francisco|Menlo|Palo Alto|Bay Area|Silicon Valley|Burlingame|San Mateo|Redwood City|Mountain View|San Jose|California)\b/i.test(text))
    return "SF";
  return "Other";
}
