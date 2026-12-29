# Map of Nomi

Start here before you change something. Each folder can be understood without reading the others.

## Where to go

| To change | Go to | Then check with |
|---|---|---|
| What a desk knows or costs | `desks/<name>/` | `npm run evaluate -- --desk=<name>` |
| How a desk answers | `src/desk/` and `src/workflow/build.mjs` | `npm run workflow`, `npm test`, `npm run evaluate` |
| Chat models, downloads, API keys | `src/models/` | `npm test` |
| Listening and speaking | `src/speech/`, `web/js/voice/` | `npm test` |
| Starting and stopping | `src/launcher/` | `node src/launcher/start.mjs --check-only` |
| The page | `web/` | `npm test`, then look at it in light, dark and on a narrow window |
| Colours and sizes | `web/css/tokens.css`, `web/js/shared/appearance.js` | The same |

## How a question travels

1. `web/js/chat/send.js` sends it to `/generate`.
2. `src/server/main.mjs` passes a chat to `src/models/chat.mjs`, and a desk question to `src/desk/service.mjs`.
3. `src/workflow/workflow.json` runs in n8n. It calls back to `src/desk/service.mjs` for guides, tools and the model.
4. `src/desk/rules.mjs` checks the answer. `web/js/chat/desk-cards.js` shows what it is based on.

## Rules

- Code calculates prices. The model never does.
- No tool moves money or changes a record.
- Servers listen on `127.0.0.1` only. Sound and photos never leave the computer unless the person turned that on.
- `workflow.json` is generated. Edit `src/workflow/build.mjs` and run `npm run workflow`.
- Private things live in `data/`, which Git ignores. Run `npm run check:release` before a commit.
- No build step. Each file says in its first lines what it is for.
- Files ending in `-facts.js`, and `content.js`, `phrase.js` and `context.js`, do not touch the page, so tests can run them.

Record a decision that someone might question later in [docs/journal/](docs/journal/README.md).
