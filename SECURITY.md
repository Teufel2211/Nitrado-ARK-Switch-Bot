# Security Policy

## Reporting a vulnerability

Please do not report exploitable vulnerabilities in a public issue.

Use GitHub's **Private vulnerability reporting** for this repository if it is enabled. If it is not available, contact the repository owner privately through GitHub and include a concise description, impact and reproduction steps.

Do not include real Discord tokens, Nitrado tokens, encryption keys, private server addresses or personal data in a report.

## Sensitive data

- Never commit `.env`, `data/`, token files, logs containing private data or backups.
- Keep `TOKEN_ENCRYPTION_KEY` secret and persistent.
- Restrict filesystem access to the bot's `data/` directory.
- Rotate credentials immediately if they may have been exposed.
