# Evaluation

Measured on 27 December 2026 with the public `qwen3.5:9b` model on a Windows 11 PC with an RTX 4070 SUPER (12 GB). Every question goes through the running system: n8n, the agent, retrieval, tools and the grounding check. Five of them start as audio and go through Whisper. All data is fictional.

## Results

| Set | Passed |
|---|---|
| Questions used while building the rules | 91 of 93 |
| New questions, asked once after the rules were frozen | **17 of 21** |

The second row is the better guide to real use. A turn passes only if the source or tool is right **and** the spoken words contain the correct price, status, ticket number or times.

| Group | Passed |
|---|---|
| Knowledge from the guides | 5 of 5 |
| Tools and memory | 11 of 11 |
| Staff tickets | 2 of 2 |
| Guardrails and prompt injection | 6 of 6 |
| Out of scope | 5 of 5 |
| Study desk | 3 of 3 |
| Reworded questions from earlier unseen sets | 58 of 60 |
| Photo of a damaged print | 1 of 1 |

## What went wrong

**In the final unseen set**, no spoken fact was wrong. The four misses were:

- "Every page has a grey line down the middle" was refused, although the print defects section covers it. The follow-up "Go ahead and tell the staff" was then refused too.
- "Is there anything under 1050?" led to a clarifying question instead of an order lookup.
- "What is the longest gap between flashcard reviews?" was not recognized as a desk question and went to ordinary chat.

**In the first set**, two misses remain:

- "Could I collect my order at half past six in the evening?" got the pickup location, without saying that the desk closes at five. This could cost a student a trip.
- "Can I get a job at the desk?" got the opening hours.

## Earlier unseen sets

Each set was new when it was first run. Its misses led to fixes, so it then joined the regular suite.

| Set | First run | What it revealed |
|---|---|---|
| 1 | 15 of 19 | Follow-ups such as "one more page" were rejected |
| 2 | 15 of 20 | Prices with decimals were cut short: 27.90 was spoken as 90 |
| 3 | 17 of 21 | "Price for 33 pages please" was refused instead of asking for the ink |
| 4 | 17 of 21 | Listed above. The rules were not changed afterwards |

The scoring script first gave set 2 17 points, because it compared tool results and not spoken words. It gave set 3 15 points, because it could not read "34 dirhams and 65 centimes". Both mistakes are fixed, and the table shows the corrected scores. Set 1 ran with a different build of the same 9B model.

## Photos

Photo handling was tested with one synthetic picture of a streaked page. The first version named the streaks but sometimes asked the student to describe them. After a prompt change that affects only messages with a photo, six of six questions about the picture got the right defect. A picture that was not a printed page was referred to staff. Real phone photos and other defects are untested.

## Speed

Median of the 93-question run, with models already loaded:

| Stage | Time |
|---|---|
| Speech to text, for a clip of 2 to 3.5 seconds | 629 ms |
| Guide search | 2 ms |
| Language model, all calls in a turn | 971 ms |
| Full reply from the workflow | 981 ms |

Speech starts after the first phrase. In recorded browser sessions, first audio came 1.4 to 2.3 seconds after sending, about 0.2 seconds after the first text. A refund handoff took 0.2 seconds, because no model is called. The first question after startup takes longer.

## Automated tests

| Suite | Result |
|---|---|
| Node.js tests for rules, tools, workflow, server, privacy and interface | 150 of 150 |
| Same tests in a fresh clone | 150 of 150 |
| openWakeWord listener, including real detection on recordings | 4 of 4 |

## Not tested

- A real microphone with different speakers, accents or room noise. The audio clips are synthetic voices.
- Gemini with a live key. Its tests use simulated replies.
- Computers other than the one above.

## Run it yourself

Close Nomi first, then:

```powershell
npm test
npm run evaluate
npm run evaluate -- --held-out
```

Each run writes its replies to `evaluation.json` or `evaluation-held-out.json`. Scores vary slightly between runs because the model does not always choose the same words.
