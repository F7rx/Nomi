# Architecture

Nomi is a cascading voice pipeline. Each stage does one job and hands plain data to the next, so every step can be inspected, timed and replaced.

## One question at a desk, end to end

1. **Listen.** The browser records 16 kHz mono sound. Silero, a small voice detection model, scores every 32 ms in the page and stops after about 0.9 seconds without a voice.
2. **Transcribe.** Whisper runs on this computer through ONNX. Dictation shows the text for correction. A voice chat sends it straight away.
3. **Prepare.** The server decides whether the question changes the last price or completes a question that Nomi asked. "Is ten forty two ready?" becomes "Is 1042 ready?" if that order exists.
4. **Call the workflow.** The question, a session ID and the recent checked turns go to the n8n webhook.
5. **Screen.** The *Guardrail* node looks for refunds, rule overrides, complaints, requests for a person, and the words that the desk added. A match opens a ticket and returns. The language model never sees that message.
6. **Look.** If a photo is attached, a vision model reports what it shows and which problem it has.
7. **Search.** The question is compared with the passages of the desk. The best three that score at least 0.28 go into the prompt.
8. **Decide.** The *Desk agent* node answers from a passage, asks for a missing value, or calls a tool. It can chain up to five steps.
9. **Check.** The *Check the reply* node compares the draft with the evidence. It passes it, trims it, replaces it or declines.
10. **Speak.** Markdown, links and references are removed. Speech starts with the first phrase while the rest is still being made.

An ordinary chat skips steps 3 to 9 and goes straight to the model.

## Who does what

| Part | Where | Why it lives there |
|---|---|---|
| Order of steps, agent, session memory | [workflow.json](../src/workflow/workflow.json) | Visible on the n8n canvas, with a log of each run |
| Guardrail and check | [rules.mjs](../src/desk/rules.mjs) | Pure functions with unit tests. The [generator](../src/workflow/build.mjs) puts them into the n8n Code nodes, and a test fails if the export is old |
| Prices, look up, hours, tickets | [tools.mjs](../src/desk/tools.mjs) | Code checks the input and does the arithmetic. The model never calculates a price |
| Files of a desk | [desk.mjs](../src/desk/desk.mjs) | One place reads, checks and saves them. n8n asks for the current desk on every turn, so switching needs no restart |
| Search, photos, model gateway | [service.mjs](../src/desk/service.mjs) | On this computer only. Keeps the graphics card, the model choice and any API key out of n8n |
| Setups, downloads, switching, keys | [src/models/](../src/models) | Only the launcher starts Ollama. Keys stay in the server process |
| Speech in and out | [src/speech/](../src/speech) | Local ONNX models |
| Wake words | [web/js/voice/](../web/js/voice) | In the page, so they hear the microphone of the device in front of you |
| Look | [appearance.js](../web/js/shared/appearance.js), [tokens.css](../web/css/tokens.css) | Every choice becomes a CSS variable, so no other file knows about colours |
| Recognizing content | [content.js](../web/js/chat/content.js) | Plain rules, because it has to be instant. It decides the suggestions for a draft and the width of an answer |
| Starting again after a crash | [keep.mjs](../src/launcher/keep.mjs) | The speech models run inside the server, so a crash in one of them ends it. The launcher is a separate process and survives |
| Laptop access | [laptop.mjs](../src/launcher/laptop.mjs) | A checkpoint for the owner's Tailscale account |

The Ollama node of n8n points at the gateway instead of at Ollama. That is how switching models or using an API key works without editing the workflow.

## Search

Guides are split at their `##` headings. A long section is split again at paragraphs. MiniLM turns each heading and text into 384 numbers.

The score is cosine similarity plus up to 0.2 for shared words. The words matter because short passages about one business are all similar in meaning. The threshold drops weak matches, so "What is the capital of France?" reaches the agent with no passage at all.

Editing a guide changes the answers at once. Nothing has to be trained.

## Memory

The memory node of n8n keeps the last four exchanges for each session. The chat stays the source of truth, because a person can edit a message, branch a chat or reopen an old one. When the two agree, the session is reused. When they differ, the server starts a new session and passes along the turns it is missing. The same path restores memory if n8n restarts.

Requests that went to staff are left out of memory.

## The check

The check is ordinary code, not a second model. It rejects:

- a number that appears in no tool result, passage or message of the person
- a reference, quantity or option that nobody said
- "ready" for an order that is not ready, or "open" when the desk is closed
- a claim that a ticket was opened when no tool opened one
- an answer that shares too little wording with its passage

A failed tool answer is replaced by the tool's own sentence. A failed guide answer is replaced by the passage, or by a referral to staff. An accepted one names its guide aloud, and code adds the name if the model left it out. The rejected draft stays visible when you click the line under the answer.

A ticket is an action, so the tool refuses until the person asks for it or says yes.

**What it cannot catch.** A reply that uses the words of a passage but reverses their meaning can pass. Unusual wording can be declined even though a guide covers it.

## Security and privacy

- Every service listens on `127.0.0.1`. The server, gateway and n8n webhook refuse requests from other web pages.
- [local-only.cjs](../src/workflow/local-only.cjs) stops the n8n process from opening connections to anything except its own ports.
- No tool can pay, refund or change an order. Tricking the model has no such action to trigger.
- Photos and audio stay on the computer. A sent photo is saved in the local database with its chat and deleted with it. You can turn that off in the Library. Audio is never saved, only its text. n8n keeps the inputs of its last 50 runs locally for up to 24 hours, including attached photos. Set `NOMI_N8N_HISTORY=0` to turn that off.
- Cloud models are off until you allow them, for one question or for one tab. The question, guide passages, tool results and up to four recent desk turns are sent. Photos are not. Audio is sent only if cloud listening is turned on for that tab.
- The Library reads the saved chats, so there is no second copy to forget. Deleting an entry removes the question, its answer and its photo.
- Imported plugins are text for the model. No code from a plugin file is run, and a plugin message has no access to the desk's tools.
- API keys never reach the browser, n8n or the logs. Remembered keys are encrypted with the Windows account through DPAPI.
- HTML previews of code run in a sandbox without access to the page, the network of Nomi or your chats.
- There is no login. A real business needs one before it shows order details.

## Failure behaviour

| What fails | What happens |
|---|---|
| n8n stops | It restarts and the question is asked once more, with memory restored. This took about 22 seconds in testing |
| n8n freezes | Nomi notices after four missed health checks and does the same. This took about 45 seconds in testing |
| Ollama is unavailable | The draft is kept. With backup enabled, an allowed question can go to the chosen cloud provider |
| Ollama or a model is missing | Nomi opens anyway and offers a download that fits the computer, or an API key |
| A new model does not fit in memory | The error says so and the previous model is loaded again |
| A download stops | The finished part is kept for chat models, and the page offers to try again |
| Whisper mishears | The transcript is visible and editable |
| No vision model | Photos are not offered and everything else works |
| Speech fails | The text reply stays on screen |
