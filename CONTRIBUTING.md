# Contributing

Thanks for helping. Small, focused pull requests are easiest to review. [AGENTS.md](AGENTS.md) shows where things are.

## Run the tests

```powershell
npm ci --ignore-scripts
node src/speech/packs.mjs --encoder-only
npm test
```

They need no graphics card, Ollama or n8n. After a change to a desk, the prompt, the tools or the rules, also run `npm run evaluate` on a computer with the full setup and put the summary in your pull request.

## Common changes

**Improve a desk.** Edit the files in `desks/<name>/`. Each `##` heading in a guide becomes one passage, so keep it to one topic. Add a question for it in `tools/questions/<name>.mjs`.

**Add a tool.** Write a function in `src/desk/tools.mjs` that checks its own input and returns a `say` sentence. Register it in `src/desk/service.mjs`, describe it in `src/workflow/build.mjs` and run `npm run workflow`. Say in the description when *not* to use it.

**Change the workflow.** Edit `src/workflow/build.mjs`, not `workflow.json`. A test fails if the two disagree.

**Change the page.** Use the variables in `web/css/tokens.css` for every colour. Look at your change in light, dark and one coloured theme, on a narrow window, and with **Animations** turned off.

## Check by hand

Tests cannot judge a microphone, a speaker or a room. Before a release, try these on a real computer:

- A voice chat with three questions, one interruption and "That's all"
- The wake word from two metres away, with some noise
- A long code answer, a wide table, a PDF and a pasted error
- Every page with the keyboard only
- `Start Nomi.cmd` in a fresh folder

## Please keep

- No real names, orders or customer data
- No keys in code, tests or the n8n export. Run `npm run check:release` before you commit
- No tool that moves money or changes a record
- An entry in the [journal](docs/journal/README.md) for a decision that somebody might question later
