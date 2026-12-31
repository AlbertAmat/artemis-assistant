# Personal assistant (Node 20+)

Pending: test against the real services; music on the Echo; Wazuh.

Rules:
- Deleting, sending or downloading requires a confirmation checked in code, never by the LLM.
- Tools that return third-party content carry `untrusted: true`.
- No shell and no Docker socket. A single container, no compose.
- Everything persistent is encrypted with the master key; every action is logged.
- `npm test` before calling anything done.
- Code, comments and docs are in English. Spoken phrases live in `src/i18n.js` and `src/commands/` (Spanish, Catalan, English).
