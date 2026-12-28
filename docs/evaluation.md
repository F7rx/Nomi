# Evaluation

Measured on 27 December 2026, and again on 28 December after the model page was added, with the same scores. The tests used the public `qwen3.5:9b` model on a Windows 11 PC with an RTX 4070 SUPER (12 GB). Every question goes through the running system: n8n, the agent, retrieval, tools and the grounding check. Five of them start as audio and go through Whisper. All data is fictional.

## Results

| Set | Passed |
|---|---|
| Questions used while building the rules | 91 of 93 |
| Questions kept aside from tuning | **17 of 21** |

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
| 4 | 17 of 21 | Listed above. None of these misses was tuned for |

After set 4, one more rule was added: code now names the guide in a policy answer when the model leaves it out. That took spoken citations from 13 of 24 guide answers to 24 of 24. Both sets were run again afterwards and scored the same.

The scoring script first gave set 2 17 points, because it compared tool results and not spoken words. It gave set 3 15 points, because it could not read "34 dirhams and 65 centimes". Both mistakes are fixed, and the table shows the corrected scores. Set 1 ran with a different build of the same 9B model.

## Photos

Photo handling was tested with one synthetic picture of a streaked page. The first version named the streaks but sometimes asked the student to describe them. After a prompt change that affects only messages with a photo, six of six questions about the picture got the right defect. A picture that was not a printed page was referred to staff. Real phone photos and other defects are untested.

## Smaller models

The same questions, on the same computer, with the models that the lighter setups use.

| Model | Regular set | Unseen set | Workflow reply, median |
|---|---|---|---|
| `qwen3.5:9b` | 91 of 93 | 17 of 21 | 1.0 s |
| `qwen3.5:4b` | 88 of 93 | 18 of 21 | 0.5 s |
| `qwen3.5:2b` | 78 of 93 | 16 of 21 | 0.4 s |
| `qwen3.5:2b`, processor only | Not run | 16 of 21 | 4.2 s |

The 2B model never spoke a wrong price. It often does the sum itself instead of calling the price tool, and the grounding check stops any price that no tool produced. That blocked an invented 380 MAD for one page, and also some correct sums. The student then hears a refusal or the guide passage, which is most of what it lost. It also called the streaked test photo fine, so use a larger model for photos.

The 4B model came close to the 9B one and read the test photo correctly. Its extra misses were spoken order numbers, such as "ten forty two", and questions about how long a job takes. With so few questions, a difference of one or two means little.

The 27B model in the Max setup was not tested, because it does not fit on this graphics card.

## Speed

Median of the 93-question run, with models already loaded:

| Stage | Time |
|---|---|
| Speech to text, for a clip of 2 to 3.5 seconds | 559 ms |
| Guide search | 2 ms |
| Language model, all calls in a turn | 953 ms |
| Full reply from the workflow | 932 ms |

Speech starts after the first phrase. In recorded browser sessions, first audio came 1.4 to 2.3 seconds after sending, about 0.2 seconds after the first text. A refund handoff took 0.2 seconds, because no model is called. The first question after startup used to take about 4.6 seconds. `npm run present` now asks one desk question while it starts, which brings the first answer down to about 0.8 seconds.

## Automated tests

| Suite | Result |
|---|---|
| Node.js tests for rules, tools, workflow, server, privacy, models and interface | 170 of 170 |
| Same tests in a fresh clone | 170 of 170 |
| openWakeWord listener, including real detection on recordings | 4 of 4 |

## Models and API keys

Each check was run in the browser against the running app.

| Check | Result |
|---|---|
| Start without Ollama, and without any model | Nomi opens and suggests what to install |
| Download, cancel and resume a chat model and a listener | Works |
| Switch between two models and back | Under 3 seconds, and the old one leaves graphics memory |
| Wrong API key | Refused, nothing saved |
| Print desk question through a cloud model | Same workflow, tools and grounding check |
| Personal question with a cloud model selected | Stays on the computer |
| Provider limit reached | Clear message, and the question is kept |

The cloud checks used a simulated provider on this computer, not a live key.

## Hands-free voice

Recorded speech was played into a virtual audio cable, which Windows treats as a real microphone. Chrome and the unmodified openWakeWord listener both recorded from it.

| Check | Result |
|---|---|
| Voice chat stops recording by itself and sends the question | Yes |
| A new question during a reply stops playback and gets answered | Yes |
| Speech without the wake word | Ignored |
| "Hey Jarvis", then a question | One answer, then asleep again |
| "Hey Jarvis", then silence | Asleep again after 6.6 seconds, nothing sent |

Each check ran once, with clean synthetic voices.

## Not tested

- A person speaking into a physical microphone, with an accent, room noise or speaker echo.
- Any cloud provider with a live key. The tests use simulated replies.
- The Max setup with a 27B model.
- Computers other than the one above.

## Run it yourself

Close Nomi first, then:

```powershell
npm test
npm run evaluate
npm run evaluate -- --held-out
```

Each run writes its replies to `evaluation.json` or `evaluation-held-out.json`. Scores vary slightly between runs because the model does not always choose the same words.
