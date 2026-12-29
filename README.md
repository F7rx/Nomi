<p align="center">
  <img src="docs/images/banner.png" alt="Nomi, a voice assistant that runs on your own computer" width="100%">
</p>

<p align="center">
  <a href="https://github.com/F7rx/Nomi/actions/workflows/test.yml"><img src="https://github.com/F7rx/Nomi/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <a href="LICENSE"><img src="docs/images/badge-license.svg" alt="MIT license"></a>
  <img src="docs/images/badge-local.svg" alt="Runs fully on your own computer">
  <img src="docs/images/badge-node.svg" alt="Requires Node.js 24">
  <img src="docs/images/badge-n8n.svg" alt="Built on an n8n AI agent">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#talk-to-it">Voice</a> ·
  <a href="#give-it-a-desk">Desks</a> ·
  <a href="#make-it-look-like-yours">Themes</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="docs/evaluation.md">Evaluation</a> ·
  <a href="docs/journal/README.md">Journal</a>
</p>

Nomi is a chat and voice assistant for Windows that runs on your own computer. Say "Hey Nomi", hear a short "Mhm?", and ask. It can also stand at a **desk**: give it your guides and your price list, and it answers your customers from those files only.

No account or API key is needed. If you prefer a cloud model, bring your own key.

<p align="center"><img src="docs/images/start.jpg" alt="The start page of Nomi" width="100%"></p>

## What it does

| | |
|---|---|
| **Chat** | Highlighted code with copy, wrap, download and a safe HTML preview. Tables that export to CSV. It recognizes code, errors, tables, emails and documents that you paste or drop, and offers fitting next steps |
| **Voice** | Works like a phone call: talk, listen, interrupt. Wake it with "Hey Jarvis", "Hey Nomi" or a phrase of your own |
| **Desks** | Answers prices, orders, opening hours and questions for a small business. Edit everything in the app |
| **Your style** | Themes, colours, background, opacity, blur, fonts, text size, spacing and corners. A switch for every animation, with speed |
| **Your data** | Chats, pictures and memories stay in one folder on your computer. The Library lists all of it |

## Quick start

You need Windows 10 or 11, [Node.js 24](https://nodejs.org/), [Ollama](https://ollama.com/download/windows) and Chrome or Edge.

1. Download this repository into a short path. Without Git, choose **Code**, then **Download ZIP**.

   ```powershell
   git clone https://github.com/F7rx/Nomi.git C:\Nomi
   ```

2. Open `Start Nomi.cmd`. The first time, it downloads several GB of packages and speech models. After that it starts right away.

If you have no chat model yet, Nomi looks at your computer and offers one that fits. [Setup](docs/setup.md) covers settings, API keys and problems.

## Talk to it

Press the round button and talk. Nomi answers aloud and keeps listening until you press the red button or say "That's all".

To call it by name, turn on the wake word at the bottom of the sidebar. Choose the phrase under **Settings**, then **Voice**.

| Phrase | How it is recognized |
|---|---|
| "Hey Jarvis" | A small model trained for this phrase. The most reliable choice |
| "Hey Nomi" | The smallest Whisper model reads each short remark |
| Your own, such as "Hey Luna" | The same way. Two to four words |

When you call, a recording of a real person answers "Mhm?". There are four to choose from, a chime, or silence. You can also ask in one breath: "Hey Nomi, how much is a large latte?" [More about the wake word](docs/wake.md)

<p align="center"><img src="docs/images/voice.jpg" alt="Nomi is awake and listening" width="100%"></p>

## Give it a desk

A desk is a small business that Nomi answers for. Two examples are included: a café and a campus print shop. Open **Desks** to change them or to make your own.

<p align="center"><img src="docs/images/desk.jpg" alt="The café desk answers with an itemized price" width="100%"></p>

- **Code works out every price.** The model never does the sum. If it says a number that no tool or guide produced, the answer is replaced before you hear it.
- **Every answer shows its source.** Click the line under an answer to see the guide, the tool, the time each step took, and any draft that was rejected.
- **Some things go to a person.** Refunds, complaints and attempts to override the rules become a ticket without reaching the model.

[How to make a desk](docs/desks.md)

## Make it look like yours

Black and white is the default. Everything under **Settings**, then **Appearance** applies at once, and a look can be saved as a file and shared.

**Animations** has its own page. Set the speed, change the strength, size, distance and colour of the moving dots, and switch each effect on or off. **Calm** keeps the quiet ones and **Still** stops all of them.

<p align="center"><img src="docs/images/themes.jpg" alt="Four looks: light, ocean, forest and sunset" width="100%"></p>

## How it works

```mermaid
flowchart LR
  YOU([You]) -->|voice| STT[Whisper<br/>speech to text]
  YOU -->|text, file, photo| MODE
  STT --> MODE{Chat or desk?}
  MODE -->|chat| LLM[Local model<br/>on Ollama]
  MODE -->|desk| GUARD
  subgraph N8N [n8n workflow]
    GUARD{Needs a<br/>person?} -->|no| FIND[Find guides]
    FIND --> AGENT[AI agent]
    AGENT <--> TOOLS[Price · Look up<br/>Hours · Ticket]
    AGENT --> CHECK[Check the answer]
  end
  GUARD -->|yes| TICKET[Ticket for staff]
  LLM --> TTS
  CHECK --> TTS[Piper or Kokoro<br/>text to speech]
  TICKET --> TTS
  TTS --> OUT([Answer])
```

| Part | Technology |
|---|---|
| Listening | Whisper, with Silero to tell a voice from noise |
| Thinking | Qwen 3.5 on Ollama, any other Ollama model, or your key for Gemini, OpenAI, Groq or OpenRouter |
| Desk | An n8n workflow with an AI agent, four tools, retrieval and a check in plain code |
| Speaking | Piper by default, Kokoro as an option |
| App | Node.js, SQLite, and plain HTML, CSS and JavaScript without a build step |

[Architecture](docs/architecture.md) follows one question from start to end. [Decisions](docs/decisions.md) explains why it is built this way.

## Results

| Test on a gaming PC with an RTX 4070 SUPER | Result |
|---|---|
| Questions to the café desk | 47 of 48 right |
| Questions to the print shop desk | 93 of 94 right |
| Time until a desk answers, median | 0.7 to 1.0 seconds |
| "Hey Nomi" with four computer voices | Woke up 22 of 24 times |

These questions were also used while building Nomi. On 21 new questions that nobody had tuned for, an earlier version got 17 right.

[Evaluation](docs/evaluation.md) lists the misses and what is still untested.

## Limits

- **It can be wrong.** An answer that uses the words of a guide but changes their meaning can pass the check. Unusual wording can lead to a refusal.
- **Voices differ.** The speech tests used computer voices and a simulated microphone. Expect accents and noisy rooms to do worse.
- **One person at a time.** One graphics card answers one question at a time.
- **No login.** Anyone who can open the page can ask about any order. Do not connect real customer data yet. All data in this repository is made up.

## Find your way

| Folder | Contents |
|---|---|
| [`src/`](src/README.md) | Everything that runs on the computer: server, launcher, models, speech, desk, workflow |
| [`web/`](web/README.md) | The page |
| [`desks/`](desks/README.md) | The example desks, as plain files |
| `test/` | Automated tests. They need no graphics card, Ollama or n8n |
| `tools/` | Scored evaluation, release check, voice samples |
| `desktop/` | An optional Windows launcher with a tray icon |
| `docs/` | Guides, decisions and the [development journal](docs/journal/README.md) |

[AGENTS.md](AGENTS.md) is a one-page map for people and tools that change the code. [CONTRIBUTING.md](CONTRIBUTING.md) explains the tests.

## Credits and licenses

The code is under the [MIT License](LICENSE). Models and packages keep their own licenses. Two matter if you reuse this project: the eSpeak NG package behind the Piper voices is GPL-3.0, and the "Hey Jarvis" model from [openWakeWord](https://github.com/dscripka/openWakeWord) is for noncommercial use only.

The "Mhm" recordings are CC0 from Wikimedia Commons: [Nl-mhm.ogg](https://commons.wikimedia.org/wiki/File:Nl-mhm.ogg) by Marcel coenders (warm, and bright at a higher pitch), and recordings by the Lingua Libre speakers Olaf (quick) and Wodencafe (calm).

Company logos come from [Lobe Icons](https://github.com/lobehub/lobe-icons) (MIT) and [Simple Icons](https://simpleicons.org) (CC0). They are trademarks of their owners and only show whose product a row is about.
