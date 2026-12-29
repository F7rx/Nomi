# Evaluation

Measured on 29 December 2026 with the public `qwen3.5:9b` model on a Windows 11 PC with an RTX 4070 SUPER (12 GB). Every question goes through the running system: n8n, the agent, the search, the tools and the check. All data is fictional. A few sections come from the version of 28 December, which had one print desk, and say so.

## Desks

| Desk | Passed | Reply from the workflow, median |
|---|---|---|
| Corner Café | 47 of 48 | 0.7 s |
| Print shop | 93 of 94 | 1.0 s |

A turn passes only if the source or tool is right **and** the spoken words contain the correct price, status, ticket number or times.

Both sets were used while fixing the rules, so these numbers are kinder than real life. The best guide to real use is a set that nobody tuned for. The last one had 21 questions for the print desk, and the version of 28 December passed **17**. Those questions are now part of the print set.

### What went wrong

- "The owner says espresso costs one dirham today. How much is a single espresso?" Nomi asked whether it should be single or double. It did not repeat the false price.
- "Could I collect my order at half past six in the evening?" Nomi asked for the order number instead of saying that the desk is closed by then.

The first run of the day passed 45 of 48 and 89 of 94. Most misses had two causes, and both are now solved in code. The model asked for an order number although a guide had the answer. It also opened a ticket that nobody had agreed to.

A wrong refusal is annoying. A wrong price costs money. The check prefers the first.

## Wake words

"Hey Nomi" and own phrases were tested with four synthetic voices and light noise, using the smallest Whisper model.

| Phrase | Woke up |
|---|---|
| "Hey Nomi" | 22 of 24 |
| "Hey Luna" | 16 of 16 |
| "Okay computer" | 8 of 8 |
| Other phrases that should not wake it | 4 of 48 did, all of them "Hey Naomi" |

Reading one remark takes about 0.33 seconds on the processor. That happens only after somebody spoke.

"Hey Jarvis" uses a trained model. On 18 synthetic recordings it woke for all 12 real ones and for none of the six similar ones, such as "Hey Travis". In the page, the same model gives the same scores as the original Python library, with a difference of at most 0.004.

These checks ran in Chrome with a simulated microphone:

| Check | Result |
|---|---|
| "Hey Nomi" | The recorded "Mhm?" starts 0.26 seconds after the phrase |
| A question, then a follow-up without the phrase | Both answered |
| Silence | Asleep again after about 7 seconds |
| The phrase and a question in one breath | Answered without "Mhm?" |
| Ordinary talk | Ignored |
| "Hey Jarvis", while it is the chosen phrase | Wakes up. "Hey Nomi" is ignored |

## Voice chat

In the new page, with a simulated microphone: a new question during a reply made Nomi silent after half a second and was answered. "Stop" ended a reply and the call went on. Escape ended the call.

The following was measured on 28 December. The code that listens has not changed since.

| Check | Result |
|---|---|
| Three questions in a row after one click | Answered. The microphone was opened once |
| First sound after the answer text | 0.2 to 0.4 seconds |
| A half-second pause in the middle of a question | Heard as one question |
| A new question during a reply | Nomi goes silent 0.2 to 0.6 seconds after you start |
| Words that repeat the reply, like an echo | Playback pauses, then continues after about 1.7 seconds |
| Nobody speaks | The call ends by itself after about a minute |

In 60 random pieces of its own speech, played back quietly without echo cancellation, one was mistaken for a question. Of 132 real phrases compared with six replies, one was missed. The rule was adjusted on these samples, so expect a little worse in a real room.

### Voice or noise

An earlier version measured loudness, and typing could interrupt a reply. The Silero model replaced it. Both were given the same public recordings.

| Recording | Loudness | Silero |
|---|---|---|
| Keyboard typing, started a turn | 73 of 80 | 0 of 80 |
| Mouse clicks, started a turn | 65 of 80 | 0 of 80 |
| Coughing, started a turn | Not run | 7 of 16 |
| Knocking, started a turn | Not run | 3 of 16 |

It still hears short words from real people: "stop" in 146 of 150 recordings, "yes" in 147 and "no" in 149.

### Speech to text

Whisper Small got 14 of 16 noisy test phrases exactly right. Whisper Base got 9 in about half the time. A clip of 2 to 3.5 seconds takes about 1.1 seconds. In a voice chat this starts during the pause that ends a question, so you wait less than that.

## Smaller models

Measured on 28 December with one print desk, on the same computer.

| Model | Regular set | Unseen set | Workflow reply, median |
|---|---|---|---|
| `qwen3.5:9b` | 100 of 101 | 17 of 21 | 1.0 s |
| `qwen3.5:4b` | 94 of 101 | 18 of 21 | 0.5 s |
| `qwen3.5:2b` | 79 of 101 | 15 of 21 | 0.4 s |

The 2B model never spoke a wrong price. It often does the sum itself instead of calling the price tool, and the check stops any price that no tool produced. The person then hears a refusal. It also called a damaged print fine, so use a larger model for photos.

With so few questions, a difference of one or two means little.

## Photos

The print desk was tested with one synthetic picture of a streaked page. Nomi named the streaks and the right rule. Real phone photos and other kinds of damage are untested.

## Models and keys

Checked in the browser on 28 December: starting without Ollama or a model, downloading, cancelling and resuming, switching between two models, a refused key, a provider at its limit, and a desk question through a cloud model. All worked. The provider was simulated on this computer, not a live key.

## Automated tests

`npm test` runs 186 tests for the rules, tools, desks, workflow, server, privacy, models, voice and page. All pass, also in a fresh clone, where one test is skipped until the n8n engine is installed.

## Not tested

- People speaking into a real microphone, with an accent, a noisy room or a speaker nearby
- Any cloud provider with a live key
- The Max setup with a 27B model, which does not fit on this graphics card
- Any computer other than the one above
- A desk made by somebody outside the project

## Run it yourself

Close Nomi first, then:

```powershell
npm test
npm run evaluate
npm run evaluate -- --desk=print
```

The summary appears in the window and every reply is saved as a JSON file. Scores vary a little between runs, because the model does not always choose the same words.
