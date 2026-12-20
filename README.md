# Nomi

Single-user local chat prototype. Use Node.js 24. From PowerShell in the extracted folder run

```powershell
npm.cmd ci
npm.cmd start
```

Open http://localhost:3211 and keep the terminal running. Ctrl+C stops a terminal launch. Use `npm.cmd test` for database, HTTP access and WebSocket tests.

## Try it

Choose Study plan, finish the question and press Enter. Shift+Enter adds a line. In Demo, replies use examples and keyword rules. Summarize extracts the first two sentences from notes after a line break. The plus button reads TXT, CSV and Markdown files up to 64,000 bytes. Their contents become part of the conversation.

Use Ctrl+I for a new chat and Ctrl+K to search. Each conversation menu can rename, export or delete a thread. Chats are saved after each response in data/nomi.sqlite. The database is unencrypted. Keep this server on loopback and use only on a trusted computer. Local processes can access the app. To transfer history privately, copy the data directory with the server stopped.

## Main PC

Copy .env.example to .env on a fresh installation. Restart after making changes.

- **Text** — Install Ollama, run `ollama pull qwen3:4b` or set OLLAMA_MODEL to an installed tag. Start Ollama on 127.0.0.1 port 11434. Choose the model in Nomi's top menu. Each request sends the current thread to local /api/chat and streams the reply. The demo needs no weights.
- **Calendar** — Use an authorized Microsoft Entra app registration for organizational accounts. Configure a single-page application redirect URI of http://localhost:3211/ and delegated Microsoft Graph Calendars.ReadBasic permission. Set MS_CLIENT_ID to the application ID and SCHOOL_EMAIL to the school address. Never add a password or client secret. Choose Calendar and sign in. School approval may be necessary. Nomi displays up to 50 events over seven days. Events are separate from chat and sign-in tokens stay in memory.
- **Voice** — The microphone dictates a draft. The waveform sends one spoken turn and reads the reply. Stop, Escape or the mic can interrupt playback. Browser speech support varies and recognition may use an external service. For offline operation replace listen() and speak() in public/app.js with local transcription and speech synthesis. Continuous speech interruption still needs voice activity detection and echo handling.
- **Wake** — Enable voice wake under Settings for this tab only. A visible tab with no draft or open dialog accepts a text frame containing `wake` from another client via ws://127.0.0.1:3211/wake. The server relays signals only. Any local process can send one. Leave disabled when unused. For openWakeWord, run a separate local microphone listener on the main PC with a trained wake model and send this frame once per detection with a cooldown. No detector or model is bundled.

To simulate the wake signal with the tab visible and permission enabled, run this in a separate terminal. This can activate the microphone.

```powershell
node -e "const s=new WebSocket('ws://127.0.0.1:3211/wake'); s.onopen=()=>{s.send('wake');s.close()}"
```

## Files

- public/index.html and style.css contain the responsive interface and both supplied logos.
- public/app.js handles chat, browser voice, Microsoft sign-in and WebSocket events.
- server.js serves the app, persists chats in SQLite and forwards local model requests.
- server.test.js uses an isolated in-memory database on port 13211.

Keep .env and data out of source control. The portable archive excludes both.
