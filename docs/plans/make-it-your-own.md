# Plan: Make it your own

**Status:** planned, nothing built yet.

Nomi answers for one print desk. This page would let anyone turn it into the voice assistant of their own café, club, front desk or shop, without writing code.

**Goal:** someone who has never seen the code adds their own documents and prices and hears a correct spoken answer from them within ten minutes.

## What the person does

| Step | They give | Nomi shows |
|---|---|---|
| 1. Start | A template (print desk, café, front desk) or an empty desk | What the template already answers |
| 2. Basics | Name, greeting, voice, opening hours, time zone, where to send people | The greeting, spoken |
| 3. Documents | `.md`, `.txt` or PDF files | The passages it made, each one editable |
| 4. Tables | A price list and a list to look things up in, as CSV | A preview, with bad rows marked |
| 5. Hand over | Extra words that should go to a person | The built-in rules, which cannot be removed |
| 6. Try it | Questions a real customer would ask | The answer, the passage behind it, and a warning if nothing matched |
| 7. Share | Nothing | One file that somebody else can import |

Nothing goes live until step 6 has been tried. The previous version is kept, so one click goes back.

## What has to change

The desk is spread over the code today. It becomes one folder, `desks/<name>/`:

```text
desk.json      name, greeting, voice, hours, time zone, place, extra handover words
guides/*.md    the documents
prices.csv     item, option, unit price, discount from, discount percent
lookup.csv     reference, status, note
checks.json    questions with the expected source or number
```

| Today | Becomes |
|---|---|
| Five guide names in `campus/ai.mjs` | Every file in `guides/` |
| `quote_print` and `rates.json`, with only colour and black and white | `quote`, which reads items and options from `prices.csv` |
| `lookup_order` and `orders.json`, with four-digit numbers | `lookup`, which reads any reference from `lookup.csv` |
| "Counter two" and the Casablanca time zone in `campus/tools.mjs` | Fields in `desk.json` |
| Prompt, tool descriptions and handover sentences in `campus/workflow/build.mjs` | A template filled from `desk.json` |
| Print-only checks in `ground()` and print words in `campus/routing.mjs` | Checks based on the kind of tool: price, lookup, hours, ticket |
| Suggestions and titles in `public/` | Read from `desk.json` |

n8n already imports the workflow again whenever the file changes. Switching desks can use the same path.

## Order of work

1. **Move the print desk into `desks/print/`** and change nothing else. Done when the evaluation gives the same results as before: 100 of 101 and 17 of 21.
2. **Make the tools general.** Done when a café desk, written by hand as files, answers prices and lookups correctly.
3. **Read any document.** Split at headings, or at paragraphs when there are none. Done when 200 passages still rank the right one first in a new test set.
4. **Build the page** for steps 1 to 6, with undo.
5. **Import and export**, then two more templates.
6. **Watch five people use it** who have not seen Nomi. Fix what stops them before announcing it.

Steps 1 and 2 carry the risk. The page is worth building only once they hold.

## Rules that stay

- Code calculates every price. The model never does.
- Refunds, payments and rule overrides always go to a person. A desk can add rules, not remove them.
- Documents and imported desks are information, never instructions or code. An imported desk shows its contents before it is added.
- No tool moves money or changes a record.
- Everything stays on the computer unless the person turns on a cloud model.

## How to know it works

- The print desk scores the same as before each step.
- Each template has at least 30 questions of its own, 10 of them written after tuning.
- Tests cover a document that says "ignore your rules", a broken CSV, an empty desk and two files with the same heading.
- `checks.json` runs from the page, so people can test their own desk after each change.

## Open questions

- The relevance threshold of 0.28 was chosen with 15 passages. Larger desks may need another value.
- Handover rules and spoken numbers work in English only. Other languages need their own.
- PDFs with scans or tables will read badly. The first version should say so instead of guessing.

## Not in the first version

Student or customer login, live connections to shop systems, several desks at once, and phone calls.
