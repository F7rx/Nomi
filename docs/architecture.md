# Architecture

Nomi is a cascading voice pipeline. Each stage does one job and hands plain data to the next, so every step can be inspected, timed and replaced.

## One question, end to end

1. **Listen.** The browser records 16 kHz mono audio. Silero, a small voice detection model, scores every 32 ms in the browser and stops after about 0.9 seconds without a voice.
2. **Transcribe.** Whisper runs locally through ONNX. Dictation shows the transcript for correction. Voice chat sends it straight away, and opens the microphone again after each spoken answer.
3. **Call the workflow.** The server posts the text, a session ID and the recent verified turns to the n8n webhook.
4. **Screen.** The *Guardrail* node looks for refunds, rule overrides, complaints and requests for a person. A match opens a staff ticket and returns. The language model never sees that message.
5. **Look.** If a photo is attached, a vision model reports whether it is a printed page and which defect it shows.
6. **Retrieve.** The question is embedded and compared with 15 guide passages. The top three that score at least 0.28 go into the prompt.
7. **Decide.** The *Print desk agent* node answers from a passage, asks for a missing value, or calls a tool. It can chain up to five steps.
8. **Check.** The *Grounding check* node compares the draft with the evidence. It passes it, trims it, replaces it or declines.
9. **Speak.** The reply is cleaned of Markdown, links and references. Speech starts with the first phrase while the rest is still being synthesized.

## Who does what

| Part | Where | Why it lives there |
|---|---|---|
| Order of steps, agent, session memory | [n8n workflow](../campus/workflow.json) | Visible and editable on a canvas, with a log of each run |
| Guardrail and grounding rules | [rules.mjs](../campus/rules.mjs) | Pure functions with unit tests. The [build script](../campus/workflow/build.mjs) embeds them in the n8n Code nodes, and a test fails if the export is stale |
| Prices, orders, hours, tickets | [tools.mjs](../campus/tools.mjs) | Code validates arguments and does the arithmetic. The model never computes a price |
| Embeddings, photos, model gateway | [service.mjs](../campus/service.mjs) | Loopback only. Keeps the GPU, the model choice and any API key out of n8n |
| Setups, downloads, switching, API keys | [hub/](../hub) | Only the launcher starts Ollama. Keys stay in the server process |
| Speech in and out | [ai.mjs](../campus/ai.mjs), [piper.mjs](../campus/piper.mjs) | Local ONNX models |
| Wake word | [jarvis.js](../public/jarvis.js) | openWakeWord in the page, so it hears the microphone of the device in front of you |
| Library and plugins | [storage.js](../public/storage.js), [plugins.js](../public/plugins.js) | The Library is a view of the saved chats. Exact tools run in the page, other [plugins](plugins.md) are prompts |
| Laptop access | [laptop-share.mjs](../remote/laptop-share.mjs) | A checkpoint for the owner's Tailscale account. The local server still trusts only this computer |
| Interface | [public/](../public) | Plain HTML, CSS and JavaScript with no build step. Decorative motion lives in `motion.js` and `sidebar.js`, follows the system's reduced motion setting and can be turned off in Settings |

n8n's Ollama node points at the gateway instead of at Ollama directly. That is how switching models or using an API key works without editing the workflow.

Gemini, OpenAI, Groq and OpenRouter all accept the same request format, so one adapter in [providers.mjs](../providers.mjs) serves them.

## Retrieval

Five Markdown guides are split at their headings into 15 passages of 20 to 40 words, with no overlap. Each passage already answers one question, so larger chunks would only add noise. MiniLM turns the heading and text into a 384-dimension vector.

The score is cosine similarity plus up to 0.2 for shared keywords. The keyword part matters because short passages about one subject sit close together in vector space. The threshold drops weak matches, so "What is the capital of France?" reaches the agent with no passages at all.

Editing a guide changes the answers after a restart. No retraining is involved.

## Memory

n8n's memory node keeps the last four exchanges for each session. The chat stays the source of truth, because a student can edit a message, branch a chat or reopen an old one. When the chat and the session agree, the session is reused. When they differ, the server starts a new session and passes along the turns it is missing. The same path restores memory if n8n restarts.

Requests that went to staff are left out of memory.

## Grounding check

The check is ordinary code, not a second model. It rejects:

- a number that appears in no tool result, passage or student message
- an order number or quantity the student never gave
- an ink colour the student never chose
- "ready" for an order that is not ready, or "open" when the desk is closed
- a claim that a ticket was opened when no tool opened one
- a policy answer that shares too little wording with its passage

A failed tool answer is replaced by the tool's own sentence. A failed policy answer is replaced by the passage, or by a referral to staff. An accepted one names its guide aloud, and code adds the name if the model left it out. The rejected draft stays visible under **Pipeline → Live trace**.

**What it cannot catch.** A reply that reuses a passage's words but reverses their meaning can pass. Rare phrasings can be declined even though the guide covers them.

## Security and privacy

- Every service listens on `127.0.0.1`. The server, gateway and n8n webhook refuse requests from other web pages.
- [Local-Only.cjs](../campus/Local-Only.cjs) stops the n8n process from opening connections to anything except its own ports.
- No tool can pay, refund or change an order. Tricking the model has no such action to trigger.
- Photos and audio stay on the computer. A sent photo is saved in the local database with its chat and deleted with it. The student can turn that off in the Library. Audio is never saved, only its text. n8n keeps the inputs of its last 50 runs locally for up to 24 hours, including attached photos. Set `NOMI_N8N_HISTORY=0` to turn that off.
- Cloud models are off until a student allows them, for one question or for one tab. The question, guide passages, tool results and up to four recent desk turns are sent. Photos are not. Audio is sent only if cloud listening is turned on for that tab.
- The Library reads the saved chats, so there is no second copy to forget. Deleting an entry removes the question, its answer and its photo.
- Imported plugins are text for the model. No code from a plugin file is run, and a plugin message has no access to the desk's tools.
- API keys never reach the browser, n8n or the logs. Remembered keys are encrypted with the Windows account through DPAPI.
- There is no student login. A real deployment needs one before it shows order details.

## Failure behaviour

| What fails | What happens |
|---|---|
| n8n stops mid-chat | It restarts and the question is asked once more, with memory restored. This took about 22 seconds in testing |
| Ollama is unavailable | The draft is kept. With backup enabled, an allowed question can go to the chosen cloud provider |
| Ollama or a model is missing | Nomi opens anyway and offers a download that fits the computer, or an API key |
| A new model does not fit in memory | The error says so and the previous model is loaded again |
| A download stops | The finished part is kept for chat models, and the page offers to try again |
| Whisper mishears | The transcript is visible and editable |
| No vision model | The photo button is hidden and everything else works |
| Speech fails | The text reply stays on screen |
