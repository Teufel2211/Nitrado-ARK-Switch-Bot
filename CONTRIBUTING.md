# Contributing to ARKNerthavo

Thank you for considering a contribution.

## Before you start

- Check existing issues and pull requests for related work.
- For larger changes, open an issue first so the intended behavior can be discussed.
- Do not submit real Discord tokens, Nitrado tokens, encryption keys, server IPs or private user data.

## Local setup

Requirements: Node.js 24 or newer.

```bash
npm install
npm run check
```

Create a local `.env` from `.env.example` and use test credentials only in a private development environment. Never commit `.env`, the `data/` directory or exported account data.

## Pull requests

- Keep changes focused and explain the user-visible impact.
- Preserve the one-command interface unless a change is explicitly discussed first.
- Keep account data isolated by Discord user ID.
- Do not log submitted Nitrado tokens or disclose private server details.
- Update the README when setup, configuration or behavior changes.
- Run `npm run check` before submitting.
- Include manual test steps for changes to Discord interactions or Nitrado API behavior.

## Scope

ARKNerthavo is an independent project. Contributions must not imply endorsement or affiliation by Nitrado, Studio Wildcard, Nintendo or Discord.
