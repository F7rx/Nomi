# Development journal

What was decided, what went wrong and what comes next. One file for each period of work, newest first.

| Date | Entry |
|---|---|
| 29 Dec 2026 | [Desks, wake words and a new page](2026-12-29-desks-and-wake-words.md) |
| 28 Dec 2026 | [Calls, models and the sidebar](2026-12-28-calls-and-models.md) |
| 27 Dec 2026 | [An agent that is checked](2026-12-27-checked-agent.md) |
| 20 Dec 2026 | [The first versions](2026-12-20-first-versions.md) |

## What comes next

Ordered by how much it would help somebody who uses Nomi for the first time.

| Idea | Why | Done when |
|---|---|---|
| Try the microphone with real people | All speech tests used computer voices | Ten people with different accents have asked ten questions each, and the results are in [Evaluation](../evaluation.md) |
| Speech models in a process of their own | A crash in one of them still ends the whole server for a few seconds | The page stays connected when a speech model is ended on purpose |
| Watch five people make a desk | Only its makers have used the editor | Each of them hears a correct answer from their own desk within ten minutes |
| Test questions inside the desk editor | A mistake in a guide shows only when a customer asks | The editor runs saved questions after each change and marks what broke |
| A desk with many guides | Search was tuned with about 15 passages | The right passage comes first in a new test set with 200 |
| Desks in other languages | Hand-over words and spoken numbers are English only | A French desk passes 30 questions of its own |
| Mac and Linux | Setup and the launcher are written for Windows | The tests and a voice chat work on both |
| Sign-in | Anyone can ask about any order | An order is shown only to the person it belongs to |
| A free wake word model for "Hey Nomi" | The trained "Hey Jarvis" model is for noncommercial use only | A trained model with an open license wakes more reliably than Whisper does |

## Write an entry

Copy this shape, so entries can be compared:

```markdown
# Title

**Goal:** one sentence.

## Decisions
| Decision | Reason | Instead of |

## What went wrong

## Checked

## Left open
```

Write down failures as well. They are the part that nobody can read in the code.
