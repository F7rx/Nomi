# src

Everything that runs on the computer. The page is in [`web/`](../web/README.md).

| Folder | Job | Start reading at |
|---|---|---|
| `launcher/` | Starts Ollama, the gateway and the server, starts the server again if it crashes, and stops everything. Shares the page with your own laptop | `start.mjs` |
| `server/` | The web server: chats, pictures, settings and the files of the page | `main.mjs` |
| `models/` | What this computer can run, downloads, switching, API keys and talking to a chat model | `chat.mjs` |
| `speech/` | Whisper, Piper, Kokoro and the embedding model, all without Ollama | `ai.mjs` |
| `desk/` | One business: reading its files, search, the four tools, the rules and the check | `service.mjs` |
| `workflow/` | The n8n workflow, its generator, and a private n8n with its own packages in `engine/` | `build.mjs` |

`ports.mjs` lists every local port. `NOMI_PORT_OFFSET=100` moves them all, so a second copy can run beside the first.
