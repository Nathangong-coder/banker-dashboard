# Benchmarks

How long Coverage takes, measured the same way every time. Run them again after touching autofill, Gmail scheduling, the
spreadsheet or the store, and add a row / file here when a number moves. Raw results: `docs/benchmarks/<date>.json`.

```bash
npm run build                                            # the ones that open a browser use the built app
npm run bench:autofill [-- --only greenhouse|workday|lever|agent|batch] [--rounds 3] [--json out.json]
npm run bench:gmail    [-- --json out.json]
npm run bench:ui       [-- --size owner|large] [--json out.json]
npm run bench:site     [-- --size owner|large] [--json out.json]
```

`--app ../other-checkout` (autofill, gmail) runs an older built version with the same forms, for a before / after. The
browser ones need Playwright.

**What they are not:** the forms and Gmail are made-up pages on this machine (Greenhouse with real react-select
dropdowns, Workday-like, Lever-like), and AI answers arrive after a fixed wait (cover letter 5 s, written answers 5 s, Jev
0.7 s, agent 1.5 s a step). They compare Coverage with itself. Real sites add their own loading time, and real AI models
vary.

## 2026-12-22 (extension 1.24.1 → 1.25.0)

| Autofill, from "Fill selected" to done | Before | After | Fields right |
|---|---|---|---|
| Greenhouse-like, with a cover letter and 2 written answers | 71.4 s | **5.7 s** (first field 0.6 s) | 23/23 → 23/23 |
| Workday-like, 4 pages, custom dropdowns, 1 written answer | 40.0 s | **15.2 s** (first field 1.2 s) | 20/23 → 23/23 |
| Lever-like, no written answers | 7.8 s | **0.6 s** | 11/11 → 11/11 |
| Lever-like with 3 odd fields for the AI agent | 16.8 s | **4.7 s** | 14/14 → 14/14 |
| Three applications in one go | 72.1 s | **15.7 s** | 54/57 → 57/57 |

| Scheduling in Gmail | Before | After |
|---|---|---|
| 1 email | 7.3 s | **3.9 s** (1.7 s when Gmail was already opening, as from the Schedule button) |
| 5 emails | 38.3 s | **11.2 s** |

| In the browser, ms | Owner-size before | after | 2,000 people before | after |
|---|---|---|---|---|
| Finish editing a cell | 464 | 54 | 1934 | 135 |
| Open the spreadsheet | 605 | 416 | 2175 | 796 |
| Open Process | 235 | 62 | 1229 | 62 |
| Open Follow-ups | 448 | 171 | 3213 | 431 |
| Open Bank coverage | 229 | 108 | 1219 | 155 |
| Open Home | 187 | 66 | 1522 | 87 |
| Page memory on the spreadsheet, MB | 11 | 12 | 18 | 33 |

Page memory went UP a little: unchanged work is now kept instead of redone. (The 33 MB was read in the middle of a save;
it settles at about 23.) A Workday tab takes several hundred MB, so what frees memory in practice is that application tabs
are done sooner, and "1 at a time" in the extension's Options.

## Other tools (Simplify, Claude in Chrome)

**Not measured yet.** Neither can run on the build machine: Simplify needs an account and Claude in Chrome needs your
signed-in browser. To measure them on the same pages:

1. Open a blank application (or Gmail with drafts ready). Extension popup → **Time a tool here** → pick the tool → Start.
2. Press that tool's own button (or ask Claude). It counts fields filled, or Gmail's "Send scheduled" notes.
3. Save. Applications → **Speed & benchmark** compares the tools per field and per email. Coverage's Gmail runs are added
   by themselves.

Use the same blank form for each tool (reload it in between), three times each, on Greenhouse, Lever and Workday.

What others have published (their numbers, not ours, and not the same forms):

- Simplify: no published fill time found. One review site that tried 23 applications reports roughly 85–90% of fields right on
  Greenhouse / Lever and about 70% filled on Workday ([jobhire.ai](https://jobhire.ai/blog/simplify-jobs-review)).
- Claude in Chrome: Anthropic says it can be slower than doing the task by hand and suggests it for background work
  ([support article](https://support.claude.com/en/articles/12431227-simplify-your-browsing-experience-with-claude-for-chrome)). A hands-on test had one form take 50 minutes
  ([DataCamp](https://www.datacamp.com/tutorial/claude-for-chrome-ai-powered-browser-assistance-automation)). No Gmail timings found.

Simplify and Coverage can share a form: Coverage leaves a field that already has a value alone.

## When a site changes its pages

- Each step has a slower way behind it: dropdowns are read and set through the page's own component, else by clicking;
  Gmail's fixed steps, else the AI agent (test build).
- Applications → Speed & benchmark warns when a site's last 3 fills are clearly slower than before: usually the first sign.
- Waits are for something on the page to change, with an upper limit, not a fixed number of seconds.
