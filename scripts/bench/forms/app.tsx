/**
 * Made-up job applications for the autofill benchmark (scripts/bench/autofill.mjs), built the way the real systems
 * build theirs: Greenhouse = react-select dropdowns + a searched School box, Workday = button dropdowns whose list is
 * fetched, one page after another, Lever = plain inputs and radio cards, and one form the rules can't finish.
 * Nothing here can be submitted: Submit only counts presses (it must stay 0).
 */
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import Select from "react-select";
import AsyncSelect from "react-select/async";

type Values = Record<string, unknown>;
declare global {
  interface Window {
    __values: Values;
    __submits: number;
    __times: Record<string, number>;
  }
}
window.__values = {};
window.__submits = 0;
window.__times = {};
const keep = (k: string, v: unknown) => {
  window.__values[k] = v;
  window.__times[k] = Date.now();
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const Text = ({ id, label, long, required }: { id: string; label: string; long?: boolean; required?: boolean }) => {
  const [v, set] = useState("");
  const p = { id, value: v, "aria-required": required, onChange: (e: { target: { value: string } }) => (set(e.target.value), keep(id, e.target.value)) };
  return (
    <div className="field">
      <label htmlFor={id}>{label}{required ? " *" : ""}</label>
      {long ? <textarea {...p} rows={5} /> : <input type="text" {...p} />}
    </div>
  );
};
const Upload = ({ id, label }: { id: string; label: string }) => (
  <div className="field">
    <label htmlFor={id}>{label}</label>
    <input id={id} type="file" onChange={(e) => keep(id, e.target.files?.[0]?.name)} />
  </div>
);
const opts = (a: string[]) => a.map((x, i) => ({ value: String(i), label: x }));
const COUNTRIES = ["United States", "Afghanistan", "Albania", "Algeria", "Argentina", "Australia", "Austria", "Belgium", "Brazil", "Canada", "Chile", "China", "Colombia", "Denmark", "Egypt", "Finland", "France", "Germany", "Greece", "Hong Kong", "India", "Indonesia", "Ireland", "Israel", "Italy", "Japan", "Kenya", "Korea", "Mexico", "Netherlands", "New Zealand", "Nigeria", "Norway", "Peru", "Poland", "Portugal", "Singapore", "Spain", "Sweden", "Switzerland", "Taiwan", "Thailand", "Turkey", "Ukraine", "United Kingdom", "Vietnam"];
const SCHOOLS = ["University of California, Berkeley", "University of California, Los Angeles", "University of California, San Diego", "University of Southern California", "University of Michigan", "Stanford University"];

const Pick = ({ id, label, options, required }: { id: string; label: string; options: string[]; required?: boolean }) => (
  <div className="field">
    <label id={`${id}-label`} htmlFor={id}>{label}{required ? " *" : ""}</label>
    <Select inputId={id} instanceId={id} classNamePrefix="select" aria-labelledby={`${id}-label`} options={opts(options)} onChange={(o) => keep(id, o?.label)} />
  </div>
);

function Greenhouse() {
  return (
    <form id="application-form" onSubmit={(e) => (e.preventDefault(), window.__submits++)}>
      <h1>2028 Investment Banking Summer Analyst</h1>
      <p>Harbor Bank · New York. Apply for this job.</p>
      <Text id="first_name" label="First Name" required />
      <Text id="last_name" label="Last Name" required />
      <Text id="preferred_name" label="Preferred First Name" />
      <Text id="email" label="Email" required />
      <Text id="phone" label="Phone" required />
      <Pick id="country" label="Country" options={COUNTRIES} required />
      <Upload id="resume" label="Resume/CV" />
      <Upload id="cover_letter" label="Cover Letter" />
      <div className="field">
        <label id="school--0-label" htmlFor="school--0">School *</label>
        <AsyncSelect
          inputId="school--0" instanceId="school--0" classNamePrefix="select" aria-labelledby="school--0-label"
          loadOptions={async (q: string) => (await wait(300), opts(SCHOOLS.filter((s) => s.toLowerCase().includes(q.toLowerCase()))))}
          onChange={(o) => keep("school--0", o?.label)}
        />
      </div>
      <Pick id="degree--0" label="Degree" options={["High School", "Associate's Degree", "Bachelor's Degree", "Master's Degree"]} required />
      <Pick id="discipline--0" label="Discipline" options={["Accounting", "Biology", "Economics", "Finance", "Mathematics"]} required />
      <Text id="q_linkedin" label="LinkedIn Profile" />
      <Text id="q_gpa" label="Cumulative GPA" required />
      <Pick id="q_auth" label="Are you legally authorized to work in the United States?" options={["Yes", "No"]} required />
      <Pick id="q_sponsor" label="Will you now or in the future require sponsorship for employment visa status?" options={["Yes", "No"]} required />
      <Pick id="q_18" label="Are you at least 18 years of age?" options={["Yes", "No"]} required />
      <Pick id="q_heard" label="How did you hear about this job?" options={["LinkedIn", "Company website", "Campus event", "Referral", "Other"]} required />
      <Pick id="q_office" label="Which office would you prefer?" options={["New York", "San Francisco", "Chicago", "Houston"]} required />
      <Text id="q_why" label="Why do you want to work at Harbor Bank?" long required />
      <Text id="q_deal" label="Describe a time you worked on a team under a tight deadline." long required />
      <Pick id="gender" label="Gender" options={["Male", "Female", "Decline To Self Identify"]} />
      <Pick id="hispanic_ethnicity" label="Are you Hispanic/Latino?" options={["Yes", "No", "Decline To Self Identify"]} />
      <Pick id="veteran_status" label="Veteran Status" options={["I am not a protected veteran", "I identify as one or more of the classifications of a protected veteran", "I don't wish to answer"]} />
      <Pick id="disability_status" label="Disability Status" options={["Yes, I have a disability, or have had one in the past", "No, I do not have a disability and have not had one in the past", "I do not want to answer"]} />
      <button type="submit">Submit application</button>
    </form>
  );
}

/** Workday's "Select One": a button; its list is fetched, then shown in a popup at the end of the page. */
function WdSelect({ id, label, options }: { id: string; label: string; options: string[] }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<string[]>([]);
  const [v, set] = useState("");
  const toggle = async () => {
    if (open) return setOpen(false);
    setOpen(true);
    setList([]);
    await wait(120);
    setList(options);
  };
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);
  return (
    <div className="field" data-automation-id={`formField-${id}`}>
      <label htmlFor={id}>{label} *</label>
      <button id={id} type="button" aria-haspopup="listbox" aria-expanded={open} aria-required="true" onClick={() => void toggle()}>{v || "Select One"}</button>
      {open && (
        <ul role="listbox" className="pop">
          {list.map((o) => (
            <li key={o} role="option" aria-selected={o === v} onClick={() => (set(o), keep(id, o), setOpen(false))}>{o}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
const YN = ["Yes", "No"];
function Workday() {
  const [page, setPage] = useState(-2);
  const [busy, setBusy] = useState(false);
  const [parsed, setParsed] = useState(false);
  const go = async (n: number, ms = 500) => {
    setBusy(true);
    await wait(ms);
    setPage(n);
    setBusy(false);
    window.__times[`page${n}`] = Date.now();
  };
  const titles = ["My Information", "My Experience", "Application Questions", "Voluntary Disclosures", "Review"];
  if (busy) return <main><div aria-busy="true" data-automation-id="loading">Loading</div></main>;
  if (page === -2) return <main><h2>2028 Investment Banking Summer Analyst</h2><p>Harbor Securities, New York</p><button data-automation-id="adventureButton" onClick={() => setPage(-1)}>Apply</button></main>;
  if (page === -1) return <main><h2>Start Your Application</h2><button data-automation-id="applyManually" onClick={() => void go(0)}>Apply Manually</button></main>;
  return (
    <main>
      <h2 data-automation-id="pageHeader">{titles[page]}</h2>
      {page === 0 && (
        <div key="0">
          <WdSelect id="source" label="How Did You Hear About Us?" options={["LinkedIn", "Company website", "Campus event", "Referral"]} />
          <WdSelect id="country" label="Country" options={COUNTRIES} />
          <Text id="firstName" label="First Name" required />
          <Text id="lastName" label="Last Name" required />
          <Text id="address1" label="Address Line 1" required />
          <Text id="city" label="City" required />
          <WdSelect id="state" label="State" options={["Alabama", "Arizona", "California", "New York", "Texas", "Washington"]} />
          <Text id="zip" label="Postal Code" required />
          <Text id="phone" label="Phone Number" required />
        </div>
      )}
      {page === 1 && (
        <div key="1">
          <div className="field"><label htmlFor="resume">Resume/CV</label><input id="resume" type="file" onChange={(e) => { keep("resume", e.target.files?.[0]?.name); setParsed(true); }} /></div>
          <Parse on={parsed} />
          <Text id="school" label="School or University" required />
          <WdSelect id="degree" label="Degree" options={["Associate's", "Bachelor's", "Master's", "PhD"]} />
          <Text id="gpa" label="Overall Result (GPA)" />
          <Text id="linkedin" label="LinkedIn" />
        </div>
      )}
      {page === 2 && (
        <div key="2">
          <WdSelect id="auth" label="Are you legally authorized to work in the United States?" options={YN} />
          <WdSelect id="sponsor" label="Will you require sponsorship now or in the future?" options={YN} />
          <WdSelect id="over18" label="Are you at least 18 years old?" options={YN} />
          <WdSelect id="relocate" label="Are you willing to relocate?" options={YN} />
          <WdSelect id="office" label="Which group are you most interested in?" options={["Technology", "Healthcare", "Industrials"]} />
          <Text id="why" label="Why are you interested in this role?" long required />
        </div>
      )}
      {page === 3 && (
        <div key="3">
          <WdSelect id="gender" label="Gender" options={["Male", "Female", "I do not wish to answer"]} />
          <WdSelect id="hispanic" label="Are you Hispanic or Latino?" options={YN} />
          <WdSelect id="veteran" label="Veteran Status" options={["I am not a protected veteran", "I am a protected veteran", "I do not wish to self-identify"]} />
        </div>
      )}
      {page === 4 && <p>Review your answers.</p>}
      {page < 4 ? <button data-automation-id="pageFooterNextButton" onClick={() => void go(page + 1)}>Save and Continue</button> : <button onClick={() => window.__submits++}>Submit</button>}
    </main>
  );
}
/** Workday reads the uploaded resume for about 1.5 s, with a spinner. */
function Parse({ on }: { on: boolean }) {
  const [busy, set] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) return void (first.current = false);
    set(true);
    const t = setTimeout(() => set(false), 1500);
    return () => clearTimeout(t);
  }, [on]);
  return busy ? <div aria-busy="true" data-automation-id="loading">Reading your resume</div> : null;
}

function Native({ id, label, options }: { id: string; label: string; options: string[] }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} defaultValue="" onChange={(e) => keep(id, e.target.value)}><option value="">Select...</option>{options.map((o) => <option key={o}>{o}</option>)}</select>
    </div>
  );
}
function Radios({ id, label, options }: { id: string; label: string; options: string[] }) {
  return (
    <fieldset className="field"><legend>{label}</legend>{options.map((o) => <label key={o}><input type="radio" name={id} value={o} onChange={() => keep(id, o)} /> {o}</label>)}</fieldset>
  );
}
function Lever({ odd }: { odd?: boolean }) {
  return (
    <form onSubmit={(e) => (e.preventDefault(), window.__submits++)}>
      <h1>Summer Analyst 2028, {odd ? "Cove Partners" : "Pier Partners"}</h1>
      <Upload id="resume" label="Resume/CV" />
      <Text id="name" label="Full name" required />
      <Text id="email" label="Email" required />
      <Text id="phone" label="Phone" required />
      <Text id="org" label="LinkedIn URL" />
      <Text id="school" label="School" required />
      <Text id="major" label="Major" required />
      <Radios id="auth" label="Are you legally authorized to work in the United States?" options={YN} />
      <Radios id="sponsor" label="Do you require visa sponsorship?" options={YN} />
      <Native id="heard" label="How did you hear about us?" options={["LinkedIn", "Friend", "Other"]} />
      <Native id="gender" label="Gender" options={["Male", "Female", "Decline to self-identify"]} />
      {odd ? [1, 2, 3].map((n) => <Text key={n} id={`odd${n}`} label={["Preferred start term", "Desk code from the posting", "Favorite lunch order"][n - 1]} required />) : null}
      <button type="submit">Submit application</button>
    </form>
  );
}

const kind = document.body.dataset.form;
createRoot(document.getElementById("root")!).render(kind === "greenhouse" ? <Greenhouse /> : kind === "workday" ? <Workday /> : <Lever odd={kind === "agent"} />);
