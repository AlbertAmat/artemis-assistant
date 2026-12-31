# Contributing

Thanks for helping people have a voice assistant that stays at home. You can help without owning a speaker: the web chat runs every command by text.

## Ways to help

- **Try it on a real speaker** (any ESPHome voice satellite) and tell us what happened. This is what the project needs most.
- **Report a phrasing that is not understood.** Include the language and the exact text shown under **Activity**.
- **Test an integration** against your own service.
- **Add a language** or an integration.

## Development

```bash
git clone https://github.com/AlbertAmat/artemis-assistant
cd artemis-assistant
npm ci
npm test
MASTER_KEY=$(openssl rand -hex 32) DATA_DIR=./data npm start
```

Node 20 or later. No build step.

## Rules

1. Deleting, sending or downloading needs a confirmation checked in code, never by the model.
2. Tools that return third-party content are marked `untrusted: true`.
3. No shell and no Docker socket. A single container.
4. Everything stored is encrypted and every action is logged.
5. Code, comments and docs are in English. Spoken sentences go in `src/i18n.js` and `src/commands/`.

## Adding a command

Add the pattern to the intent in **all three** of `src/commands/en.js`, `es.js` and `ca.js`. Patterns are matched against lowercase text without accents. Add a case to `test/commands.test.js`.

## Adding a language

Add a lexicon next to the existing ones and register it in `src/commands/index.js`, then add its sentences to `src/i18n.js`, its confirmation words to `src/confirm.js` and a Piper voice to `src/voice/voices.js`.

## Adding an integration

**A self-hosted service** that is mostly read: add one `service(...)` entry in `src/services/` with its settings, phrases in Spanish, Catalan and English, one example each, and the function that reads it. Add a sample reply to `test/services.test.js`. The web card, settings and server wiring come from the entry. Anything that changes, deletes or sends something must go through `ctx.confirmations`.

**Something bigger** (alerts, background checks, several actions): create a file in `src/tools/` that returns no tools when it is not configured, add it in `src/server.js`, and add its settings in `src/config.js`, `src/settings.js` and `src/web/app.js`.

## Pull requests

Keep them small, make sure `npm test` passes and say what you could not test. Never include real tokens, addresses or personal data.

## Security issues

Do not open a public issue with details. Use **Security → Report a vulnerability** on GitHub.
