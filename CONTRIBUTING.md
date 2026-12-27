# Contributing

Thanks for helping. Small, focused pull requests are easiest to review.

## Run the tests

```powershell
npm ci --ignore-scripts
npm ci --prefix campus --ignore-scripts
node campus/models.mjs --encoder-only
npm test
```

These need no GPU, Ollama or n8n. After changing the agent, prompt, rules or guides, also run `npm run evaluate` on a computer with the full setup and include the summary in your pull request.

## Common changes

**Edit or add a guide.** Edit a file in `campus/data/`. Each `##` section becomes one passage, so keep it to one topic and under about 50 words. A new file also needs its name in the list at the top of `campus/ai.mjs`. Add a retrieval test for a question it should answer.

**Add a tool.** Write a function in `campus/tools.mjs` that checks its own input and returns a `say` sentence. Register it in `campus/service.mjs`, describe it in `campus/workflow/build.mjs`, and run `npm run workflow`. Say in the description when *not* to use it.

**Change the workflow.** Edit `campus/workflow/build.mjs`, not `workflow.json`. A test fails if the two disagree.

## Please keep

- No real names, orders or student data
- No keys in code, tests or the n8n export. Run `npm run check:release` before you commit
- No tool that moves money or changes an order
