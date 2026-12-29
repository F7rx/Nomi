# Setup, settings and privacy

## Requirements

| | |
|---|---|
| System | Windows 10 or 11, x64 |
| Software | [Node.js 24](https://nodejs.org/), [Ollama](https://ollama.com/download/windows), Chrome or Edge |
| Disk | 3 to 18 GB for a chat model, plus several GB for packages and speech models |
| GPU | Optional. Tested on an RTX 4070 SUPER with 12 GB, and on the processor alone with the smallest model |

Clone to a short path such as `C:\Nomi`, because n8n installs a deep folder tree.

## Commands

| Command | What it does |
|---|---|
| `Start Nomi.cmd` | The only file to open. It starts Nomi. When something is missing, it first installs the locked packages, downloads the speech and embedding models, imports the n8n workflow and runs the tests |
| `"Start Nomi.cmd" --setup` | Installs everything again |
| `npm start` | Opens Nomi with saved chats |
| `npm run present` | Opens Nomi with a temporary database, for demos. Nothing is saved |
| `npm run laptop` | The same, shown on your laptop through Tailscale. See [Use Nomi from a laptop](laptop.md) |
| `npm test` | Runs the unit and integration tests |
| `npm run evaluate` | Scores the café desk on the running system. Add `-- --desk=print` for the print desk. Close Nomi first |
| `npm run workflow` | Rebuilds `src/workflow/workflow.json` after a change to the rules or the build script |
| `npm run check:release` | Looks for secrets and private files in the staged Git files |

Press Enter in the console to stop Nomi. If PowerShell refuses to run `npm`, type `npm.cmd` instead.

## Choose models

Click the model name at the top left to open **Models**.

| Tab | What you can do |
|---|---|
| Setups | See what your computer can run and get a matching chat model, listener and voice in one step |
| Chat model | Switch models, measure their speed, download a suggested model or type any name from the [Ollama library](https://ollama.com/library) |
| Voice | Pick a listener and a voice, play samples and download French or Arabic |
| API keys | Connect Gemini, OpenAI, Groq or OpenRouter |

Models without tool support still chat, but they cannot use the tools of a desk. The page marks them.

If Nomi keeps its models in its own folder, models in Ollama's usual folder are listed too. Nomi opens them only when you choose one, and never changes or deletes them.

## Settings

Copy [.env.example](../.env.example) to `.env`. Every value is optional.

| Setting | Default |
|---|---|
| `OLLAMA_MODEL` | The model you last chose, then `qwen3.5:9b`, then any local chat model |
| `VISION_MODEL` | The first installed model that can see. Without one, the photo button is hidden |
| `OLLAMA_MODELS` | `./models` if it exists, then Ollama's own folder |
| `NOMI_N8N_HISTORY` | `1`. Set `0` to stop n8n from keeping its last 50 runs |
| `GEMINI_API_KEY`, `OPENAI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` | Off. You can also paste a key in the app |
| `GEMINI_MODEL` | The Gemini model that is selected first |

The model of a desk must support tool calling. Check with `ollama show <name>`.

More voices and languages are optional. Download them under **Models**, then **Voice**, or run `node src/speech/packs.mjs --multilingual` for French and Arabic, or add `--turbo` for the larger Whisper model.

## Open the workflow in n8n

While Nomi runs, open `http://127.0.0.1:5689/workflow/NomiDesk01`. The first visit asks you to create a local owner account, which stays on your computer. **Executions** shows each node's input and output for recent questions.

To use the workflow in another n8n, import [workflow.json](../src/workflow/workflow.json) and create an Ollama credential with the base URL `http://127.0.0.1:13221/llm`. Nomi must be running, because the tools and retrieval live there.

## Use an API key

1. Open **Models**, then **API keys**. **Get a key** opens the provider's page.
2. Paste the key and press **Connect**. Nomi checks it with the provider before accepting it.
3. Choose a model, then **Always use** or **Only as backup**, which asks the cloud only when the local model fails.
4. Allow one question at a time, or allow all of them until you close the tab.

A key is forgotten when Nomi closes. **Remember on this computer** keeps it in `data/keys.json`, encrypted by Windows for your account. Keys are never sent to the browser or to n8n. **Remove key** deletes it.

OpenAI and Groq can also turn speech into text. Turn that on under **Voice**. Replies are always spoken by a local voice.

This path was tested from the page to the answer with a simulated provider, and each provider's real address was checked with an invalid key. It has not been run with a paid or live key.

## What stays on the computer

| Data | Where it goes |
|---|---|
| Photos | Local models only, never a cloud provider. Saved with the chat in `data/` until you delete it. Turn off **Keep the photos I send** in the Library to stop that |
| Your desks | `data/desks/` |
| Theme and voice settings | The browser |
| Audio | Local models only, unless you turn on cloud listening for a tab. Never saved in a chat |
| API keys | Memory only, or encrypted in `data/keys.json` if you choose to remember them |
| Saved chats and memories | An unencrypted SQLite file in `data/`. Temporary chats are not saved. The **Library** shows everything in it and can export or delete it |
| Staff tickets | `data/tickets.json`, or memory only in presentation mode |
| n8n runs | The last 50, for up to 24 hours, in `data/n8n/`. They include any attached photo |
| Files you attach | Read inside the page. Their text is saved with the chat |
| Allowed cloud questions | The question, guide passages, tool results and up to four recent desk turns go to the provider you chose |

The filter that blocks sensitive words in cloud questions is incomplete. Use fictional information only.

## If something goes wrong

| What you see | What to do |
|---|---|
| "Another Nomi is open" | Choose to close it, or press Enter in its window |
| The model does not fit | Open **Models** and pick a smaller setup. Close games and other programs that use the graphics card |
| No wake word button | Close Nomi and open `Start Nomi.cmd` again. It installs missing files. The microphone also has to be allowed for this page |
| Nomi interrupts itself | Use headphones, or turn off **Let me interrupt** under **Settings**, **Voice** |
| The light turns red and then green again | The server stopped by itself and Nomi started it again. Press the voice button to go on. The time and the exit code are in `data/server-stops.txt` |
| The desk answers after half a minute | n8n stopped and Nomi restarted it. The next answers are quick again |
| Everything looks wrong after a theme | **Settings**, **Appearance**, **Reset** |

## Windows launcher

Run `npm run desktop` to build a small program with a tray icon that starts Nomi without a console window. It is optional.
