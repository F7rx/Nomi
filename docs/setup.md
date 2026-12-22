# Installation and privacy

## Local classroom setup

Use Windows x64, Node 24, npm, Ollama and a recent Chrome or Edge. Keep the path short because n8n installs a large dependency tree. Run [Setup-Nomi.cmd](../Setup-Nomi.cmd) once from an extracted source folder with internet access. It installs packages using the lockfiles, checks a Windows SQLite binary, downloads local models, publishes the workflow and prepares fixed voice clips. Setup can take several minutes. Re-running setup reinstalls dependencies. Close all Nomi sessions first.

- **npm.cmd start** opens normal chat. Select **Campus desk** for the print workflow. **Study desk** and ordinary chat are separate.
- **npm.cmd run present** prepares n8n before opening the print interface. It uses a fresh in-memory database and disables calendar identity. Close other Nomi sessions first. Use the address printed in the console if needed. Press Enter there to stop the session.
- **npm.cmd run verify** tests the local stack with an in-memory test database. The resulting `evaluation.json` contains only the fictional test run. Test results vary by model. Close Nomi before starting this command.
- **npm.cmd run samples** recreates the five bundled fictional WAV inputs with local Kokoro Michael and transcribes them with both Whisper models. It replaces those samples.
- **[Optional wake word](wake.md)** uses Python 3.12 and separate models. The usual chat and microphone need no Python. Run the checks in that guide first.

The app listens on loopback, usually port 13219. The production webhook is `POST http://127.0.0.1:5689/webhook/nomi-campus`. The local n8n broker uses 5690 and the four callback stages share 13221. The [workflow](../campus/workflow.json) is inactive at rest. [Automation](../campus/automation.mjs) imports it, publishes it and confirms the active export on first setup or change. Use **Pipeline → n8n ready** and send a real question to verify the entire route. Direct calls without an active job ticket fail by design.

## Models and storage

Run `ollama list` or `ollama pull qwen3:4b` with the regular Ollama service running. Nomi starts a separate, cloud-disabled Ollama process. At startup it lists eligible installed text tags. Select a model in the top-left menu. Use a model that supports chat and JSON. The demo's `nomi-qwen3.5:9b` tag is a custom import. If you have a compatible, licensed `Qwen3.5-9B-Q4_K_M.gguf`, place it beside [Modelfile](../Modelfile) and run `ollama create nomi-qwen3.5:9b -f Modelfile`. Other local chat tags work without this file.

An installation with its own `models` directory uses that store. To change it, set `OLLAMA_MODELS` in the project root's `.env` to the absolute directory containing the Ollama blobs and manifests. The environment of the running process takes precedence over the file. Set `OLLAMA_MODEL` to choose a startup tag. The browser remembers a manually selected available tag. Use `node remote/rehearse.mjs --open --cpu` to force CPU execution. Switching models on a busy GPU can take much longer than a warm reply.

For normal chats, Nomi uses an unencrypted SQLite file in `data/`. A temporary chat skips saved chats and memories. Browser preferences remain local. Transcription decodes files locally and posts only mono PCM to the loopback server. English recordings may be up to 30 seconds and 8 MB. The microphone needs browser permission. A built-in sample is available if the room is noisy. Keep campus guide changes fictional and restart after editing. New guide topics also need routing, policy rules and tests.

## Optional Gemini

1. Copy [.env.example](../.env.example) to `.env` only if that file does not already exist. Use a local editor. Never paste an API key into a chat, screenshot or workflow.
2. Set `GEMINI_API_KEY` using a [Google AI Studio key](https://ai.google.dev/gemini-api/docs/api-key) and select a supported text model in `GEMINI_MODEL`. Restart. For a cloud-only text backend run `npm.cmd run hybrid`, open `http://127.0.0.1:3211`, and use Ctrl+C to stop.
3. With a local model running, open **Models & voice → Provider** and choose **Gemini** to test the cloud, or **Local + Gemini backup**. Each cloud-capable question requires confirmation. Backup can retry a failed local generation before its response is presented. It cannot repair an n8n outage, missing microphone or interrupted stream. Restore **Local only** to turn cloud access off.

The server uses the [Interactions API](https://ai.google.dev/gemini-api/docs/text-generation) with [storage disabled for the interaction](https://ai.google.dev/gemini-api/docs/interactions). Google still processes submitted text. Check provider data terms, cost and limits before use. Only use fictional data. The cloud prompt includes the current question and system instructions. On campus requests it can also include relevant guide passages and the last valid print quantity and ink. General cloud chat has no history. Audio, document attachments, calendar, stored instructions, and raw chat history stay local. Sensitive-word checks are incomplete. Do not depend on them to anonymize input.

## Preparing a public repository

Keep the private repository private until review. Bring the files from the clean source ZIP into a branch of your own repository. Preserve the repository's existing history and review any differences before merging. Inspect the entire history for secrets and confirm you have permission to release all code, logos, samples and models. Choose your license before inviting redistribution. The optional wake-word weights have separate noncommercial terms.

Run `git status --short`, review `git diff --cached` and run `npm.cmd run check:release` after staging. The audit checks tracked files for common secrets, local runtime files and missing deliverables. It cannot detect every secret or inspect older commits. Never upload the installed runtime or a real database. The source excludes local model weights, Python environments, npm dependencies, private keys, pairing files and runtime n8n data.
