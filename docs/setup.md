# Setup, settings and privacy

## Requirements

| | |
|---|---|
| System | Windows 10 or 11, x64 |
| Software | [Node.js 24](https://nodejs.org/), [Ollama](https://ollama.com/download/windows), Chrome or Edge |
| Disk | About 7 GB for the recommended chat model, plus several GB for packages and speech models |
| GPU | Tested on an RTX 4070 SUPER with 12 GB. A smaller model or `--cpu` also runs, more slowly |

Clone to a short path such as `C:\Nomi`, because n8n installs a deep folder tree.

## Commands

| Command | What it does |
|---|---|
| `Setup-Nomi.cmd` | Installs locked packages, downloads speech and embedding models, imports the n8n workflow and runs the tests |
| `npm start` | Opens Nomi with saved chats |
| `npm run present` | Opens the print desk with a temporary database, for demos |
| `npm test` | Runs the unit and integration tests |
| `npm run evaluate` | Scores the live system. Add `-- --held-out` for the second question set. Close Nomi first |
| `npm run workflow` | Rebuilds `campus/workflow.json` after a change to the rules or the build script |
| `npm run hybrid` | Runs with Gemini only, without Ollama |
| `npm run check:release` | Looks for secrets and private files in the staged Git files |

Press Enter in the console to stop Nomi. If PowerShell refuses to run `npm`, type `npm.cmd` instead.

## Settings

Copy [.env.example](../.env.example) to `.env`. Every value is optional.

| Setting | Default |
|---|---|
| `OLLAMA_MODEL` | `qwen3.5:9b` if installed, then any local chat model |
| `VISION_MODEL` | The first installed model that can see. Without one, the photo button is hidden |
| `OLLAMA_MODELS` | `./models` if it exists, then Ollama's own folder |
| `NOMI_N8N_HISTORY` | `1`. Set `0` to stop n8n from keeping its last 50 runs |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Off |

The chat model must support tool calling. Check with `ollama show <name>`.

More voices and languages are optional. Run `node campus/models.mjs --multilingual` for French and Arabic, or add `--turbo` for the larger Whisper model.

## Open the workflow in n8n

While Nomi runs, open `http://127.0.0.1:5689/workflow/NomiCampusDesk01`. The first visit asks you to create a local owner account, which stays on your computer. **Executions** shows each node's input and output for recent questions.

To use the workflow in another n8n, import [campus/workflow.json](../campus/workflow.json) and create an Ollama credential with the base URL `http://127.0.0.1:13221/llm`. Nomi must be running, because the tools and retrieval live there.

## Gemini

1. Create a key in [Google AI Studio](https://ai.google.dev/gemini-api/docs/api-key) and set `GEMINI_API_KEY` in `.env`. Restart Nomi.
2. Open **Models & voice** and choose **Gemini** or **Local + Gemini backup**.
3. Confirm each cloud question when asked.

This path is covered by tests with simulated replies. It has not been run with a live key.

## What stays on the computer

| Data | Where it goes |
|---|---|
| Audio and photos | Local models only. Never sent to Gemini and never saved in a chat |
| Saved chats | An unencrypted SQLite file in `data/`. Temporary chats are not saved |
| Staff tickets | `data/tickets.json`, or memory only in presentation mode |
| n8n runs | The last 50, for up to 24 hours, in `campus/.runtime/`. They include any attached photo |
| Confirmed Gemini questions | The question, guide passages, tool results and up to four recent desk turns go to Google |

The filter that blocks sensitive words in cloud questions is incomplete. Use fictional information only.

## Extras

These came from earlier versions and are not needed for the print desk.

- [Wake word](wake.md): say "Hey Jarvis" to start a hands-free turn.
- [extras/](../extras): use a desktop's GPU from a laptop over a private connection, or chat through Telegram.
- [desktop/](../desktop): build a small Windows launcher with a tray icon.
