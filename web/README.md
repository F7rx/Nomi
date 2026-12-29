# web

The page, in plain HTML, CSS and JavaScript modules. The server sends these files as they are.

| Folder | Job | Start reading at |
|---|---|---|
| `js/chat/` | The message box, messages, code and tables, files, plugins, search and saved chats | `send.js` |
| `js/voice/` | Microphone, wake words, the "Mhm", voices, interruptions and the moving wave | `call.js` |
| `js/pages/` | Settings, desks, models, library, plugins and the trace panel | the page's own file |
| `js/shared/` | State, look, sidebar, logos and small helpers | `state.js` |
| `css/` | `tokens.css` holds every colour and size. The other files follow the parts of the page | `tokens.css` |
| `sounds/` | The recorded "Mhm" in four versions | |

`js/main.js` connects everything. `js/shared/start-look.js` runs first, so the page never flashes in the wrong colours.

The sizes follow what people know from other chat apps: a 260 px sidebar, 36 px rows, 16 px text with 28 px lines, and a conversation 768 px wide.
