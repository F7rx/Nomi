# Why Nomi is built this way

Short answers to the design questions people ask most. Read [Architecture](architecture.md) for how the parts fit together.

## How does the LLM decide when to call a tool?
The agent node sends the model the system prompt, the retrieved passages, the recent turns and a description of each tool with its parameters. The model replies with either text or a structured tool call. n8n runs the call, returns the result and asks the model again, for up to five steps. The tool descriptions do most of the work. For example, `quote` says it is for cost questions only, because the model once used it for "How long does an 80-page job take?"

## What if it picks the wrong tool or invents an argument?
Tools validate their input and refuse bad values. The grounding check then compares the tool arguments with what the person actually said. If the model assumed "large", Nomi asks instead of quoting.

## How is memory handled?
n8n's memory node stores the last four exchanges under a session ID. If a person edits or branches a chat, the server opens a new session and sends the missing turns. Four is enough for follow-ups and keeps the prompt short. Handoffs are left out.

## How does RAG work here?
The guides of a desk are split at headings into passages. MiniLM embeds each one. The question is embedded the same way, and passages are ranked by cosine similarity plus a small lift for shared keywords. The top three above 0.28 go into the prompt. The agent must answer from them, and code checks that it did.

## Why RAG instead of retraining the model?
The rules of a business change often. With RAG, staff edit a text and the next answer uses it, and every answer can show the passage it came from. Retraining needs many examples and GPU time, has to be repeated for each change, and still gives no source.

## Why split at headings instead of every 500 tokens?
Each section already answers one question in a few sentences. Fixed-size chunks would mix two rules in one passage and make the citation vague.

## Why no vector database?
A desk has a few dozen passages. A search takes a few milliseconds. A store such as Qdrant becomes useful at thousands of passages, and only the search function would change.

## How do you stop hallucinations?
Three layers: a threshold so weak matches never reach the prompt, a system prompt that tells the agent to decline, and a code check that rejects unsupported numbers and claims. The rejected draft stays visible in the trace.

## What stops prompt injection?
Known override phrases go to staff before the model sees them. The stronger protection is that no tool can refund, pay or change an order, so a phrase that slips through still has nothing to trigger.

## Why Ollama instead of Gemini or NVIDIA NIM?
Privacy, cost and reliability. Questions, voices and photos stay on the computer, there is no bill or rate limit, and it works without Wi-Fi. The price is hardware: it needs a good GPU and serves one person at a time. A cloud model is larger and needs no GPU, but it adds network delay, quotas and a third party that sees the text.

## What if my computer is slower?
Nomi reads the graphics card and memory and suggests a matching setup. In an earlier version with one desk, the 9B model passed 100 of 101 questions, the 4B 94 and the 2B 79. Most of the 2B misses were refusals, because it skips the price tool and the check stops any price that no tool produced. Without a graphics card the 2B still answered in about four seconds on this processor.

## Why a cascading pipeline instead of a speech-to-speech model?
Each stage can be inspected, tested and replaced, and business rules can sit between them. The cost is latency, because the stages add up.

## How did you reduce latency?
Speech starts after the first phrase instead of the whole reply. The default English voice is Piper, which makes a short phrase in about 0.2 seconds. Kokoro takes about 0.35 seconds on the CPU, since switching from its quantized file to full precision made it more than three times faster. Whisper starts transcribing during the pause that ends a question, so part of its work is done before the turn closes. Starting with `npm run present` loads the models and asks one desk question before anyone arrives, and the prompt stays under a few hundred words.

## What does voice activity detection do?
It tells a voice apart from other sound and ends the turn after about 0.9 seconds without one. Nomi uses Silero, a small neural network that runs in the browser and scores every 32 ms. The first version only measured loudness, so typing on a keyboard counted as speech. If the Silero file is missing, Nomi falls back to loudness. A shorter pause would cut people off. A longer one would feel slow. After 0.34 seconds Nomi already transcribes a draft. If you go on talking, the draft is thrown away.

## How does the wake word trigger and go back to sleep?
For "Hey Jarvis", openWakeWord runs inside the page and takes the microphone in pieces of 80 ms. Three small ONNX models work in a row: the first turns sound into a spectrogram, the second into speech features, and the third scores the last 1.3 seconds for "Hey Jarvis". Two scores in a row above 0.5 wake Nomi. Until then no sound is sent to Whisper or stored. Once awake, Nomi works like a call, so follow-ups need no name. After about seven seconds of silence, or "That's all", it goes back to sleep and only the wake word models listen. An eight-second cooldown prevents double triggers.

## How can a laptop show Nomi when it runs on a desktop?
The models, n8n and files stay on the desktop. Tailscale makes an encrypted private connection between your own devices and gives the page an HTTPS address, which browsers require for the microphone. A checkpoint on the desktop accepts only your Tailscale account. The laptop records and plays sound, and the desktop does the rest.

## How does barge-in work, and why does Nomi not interrupt itself?
During a reply the microphone stays open. When it detects a voice, playback pauses at once while Whisper transcribes. If the words are different from what Nomi is saying, the reply ends and the new question is sent. If they match, it was only the speaker echo and playback continues from the same word. After two echoes, only a louder voice pauses it straight away. Headphones make this more reliable.

## How do you make guide answers sound natural?
The model writes one or two short sentences without Markdown. Code then makes sure the reply names its source, as in "According to our Visitor guide", while the exact passage and its ID appear only on screen.

## How do you know it works?
Unit tests cover the rules and tools. A live suite sends real questions through n8n and scores each reply, and a second set was written after tuning. The results, including the misses, are in [Evaluation](evaluation.md).

## What are the plugins, and can one break something?
A plugin adds a command such as `/calc`. Some are small tools written in code, so the answer is exact. The others are instructions that go to the local model together with the message. Anyone can write or import one, but an imported plugin is text only and Nomi never runs code from it. A plugin message never goes to a desk. It has no access to prices, orders or tickets, so it cannot change them.

## What does Nomi keep about me?
The chats and sent photos, in a SQLite file on this computer. The Library lists all of it and can export or delete it. A recording is turned into text and thrown away. In presentation mode everything stays in the browser tab and disappears with it.

## What would break in real use?
Accents and background noise, questions the guides do not cover, and the missing login. One graphics card also answers one person at a time.

## Why is "Hey Nomi" recognized by Whisper and not by its own model?
Training a wake word model takes thousands of recordings for each phrase. Whisper is already installed and can read any phrase, so people can choose their own. It costs about 0.3 seconds of work after each remark and makes more mistakes, which is why the trained "Hey Jarvis" stays available. See [Wake word](wake.md).

## Why is the "Mhm" a recording?
Speech models learn from written sentences. They read "Mhm" as three letters. A real person needs half a second and sounds right.

## Why can the model not simply pick one of two sandwiches?
Because the person would pay for the wrong one. When a word fits several items on the price list, the tool asks which one was meant.

## What would you do next?
The list is in the [journal](journal/README.md#what-comes-next).
