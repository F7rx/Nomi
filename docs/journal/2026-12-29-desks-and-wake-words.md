# Desks, wake words and a new page

29 December 2026

**Goal:** something that other people can use for their own business, with a page that feels familiar.

## Decisions

| Decision | Reason | Instead of |
|---|---|---|
| A desk is a folder with one settings file, guides and two tables | Anyone can write a list of prices. Nobody has to read code | Prices and guides inside the program |
| Four general tools: price, look up, hours, ticket | They cover a café, a print shop and most counters | Tools made for printing |
| A café as the first example | Everybody understands a café. The print shop stays as the second | Print jobs only |
| Chat and desk are two clear modes | People could not tell when an answer came from the guides | Guessing from the question |
| "Hey Nomi" and own phrases through Whisper | No training is needed, and a phrase can be changed in a second | Training a model for each phrase |
| A recorded "Mhm" from real people | The speech model read it letter by letter: "em, aitch, em" | Other spellings such as "mm-hmm" |
| ChatGPT's text size and answer layout: 16 px text with 28 px lines, 768 px wide | Long answers are easy to read | Our own sizes |
| The black page with moving dots stays, and every animation has a switch | It is what makes Nomi recognizable. Who finds it too much can slow it down or stop it | A plain page that looks like every other chat app |
| Every colour is a variable | One file decides the look, and a theme is only a few values | Separate style sheets for each theme |
| Typed questions are answered silently, spoken ones aloud | Reading code aloud helps nobody | Always reading aloud |
| One file to open: `Start Nomi.cmd` installs what is missing and then starts | Nobody has to know which of four files comes first | A separate setup file and two for the tray program |
| Removed: calendar, flashcards, focus timer, guided tests, a second wake word system in Python | They belonged to a school project and made the page hard to learn | Keeping every feature |

The folder layout follows two ideas from other projects. [Folder-Structure-Conventions](https://github.com/kriasoft/Folder-Structure-Conventions) suggests short, common names at the top level. [icm-architect](https://github.com/RinDig/icm-architect) suggests folders that explain themselves, one map at the top and entries that all have the same shape. That is why each folder has a short README, [AGENTS.md](../../AGENTS.md) points down to them, and this journal uses one form.

## What went wrong

- n8n froze once during an evaluation: no error, no work, no answer. Every later question then waited two minutes and failed. Nomi now checks whether n8n still responds, restarts it and asks again.
- "I would like a sandwich" was priced as a cheese sandwich. The café has two kinds, so the tool now asks which one.
- "Two large lattes" at the print desk led to a question about ink, because the price list had only one item. The tool now says that lattes are not on the list.
- Nomi opened a ticket that nobody had agreed to. The tool now refuses without a request or a yes. The first version of that rule also stopped complaints and allergy questions from reaching the staff, and the evaluation caught it.
- The first redesign copied too much. It took the quiet grey page along with the text size, and Nomi lost its own look. The original page came back the same day, and only the answers kept the new form.
- While Nomi was shown on a laptop, its server disappeared in the middle of a voice chat, without any message. The launcher did not notice, so the page stayed red until somebody started Nomi again. The launcher now does that by itself and writes down the exit code.
- A copy on a slower computer closed during its first start. n8n needed more than the 90 seconds that Nomi allowed. Nomi now waits up to four and a half minutes.
- "Hey, not me" woke "Hey Nomi". The comparison is now a little stricter.

## Checked

- 47 of 48 questions at the café and 93 of 94 at the print shop, through the running system. The first run of the day had 45 and 89.
- "Hey Nomi", "Hey Jarvis", follow-ups, interruptions and "Stop" in Chrome, with a simulated microphone.
- The server was ended on purpose in the middle of a question. The page was green again after 1.8 seconds, could hear after 3.5, and answered the next question after 17.
- n8n was frozen on purpose twice. Nomi restarted it and still answered the question, after about 45 seconds.

The numbers are in [Evaluation](../evaluation.md).

## Left open

See [What comes next](README.md#what-comes-next). Why the server disappeared is unknown: a minute of overlapping speech and interruptions on three copies did not make it happen again. The microphone has not been tried with real people, and nobody outside the project has made a desk yet.
