# The first versions

20 to 22 December 2026

**Goal:** a chat assistant with a voice that needs no account.

## Decisions

| Decision | Reason | Instead of |
|---|---|---|
| Everything runs on one computer | Voices, photos and questions stay private, and nothing costs money per question | A cloud service |
| Plain HTML, CSS and JavaScript | Nothing to build, and every file can be read as it is | A framework |
| SQLite for chats | One file that is easy to copy or delete | A database server |
| Black and white | Calm, and easy to keep consistent | A colour theme |
| One example business, a campus print desk | Small enough to finish, and the answers can be checked | A general assistant for everything |

## What went wrong

- The n8n workflow existed, but fixed rules made most decisions. The model had little to do.
- The page showed many things that explained the technology and few that helped a person.

## Checked

Automated tests for the server, the chat list and the workflow.

## Left open

A workflow in which a model really chooses its tools, and a way to stop it from making things up.
