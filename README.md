# ARKCtrl

**Multi-user Nitrado ARK Discord bot with a private control center for every user.**

ARKCtrl is a public, multi-user Discord bot for monitoring and managing personal Nitrado game servers. Each Discord user connects their own Nitrado account. Tokens, server state, preferences, statistics and notifications are kept separate per Discord user.

ARKCtrl is an independent community project. It is not affiliated with, endorsed by, or sponsored by Nitrado, Studio Wildcard, Nintendo or Discord.

## For Discord users

1. Invite the bot to your Discord server.
2. Run `/nitrado token`.
3. Paste your personal Nitrado long-term token into the private modal.
4. ARKCtrl validates the token with Nitrado and stores it encrypted.
5. Your personal control center is sent to you by direct message.

The token is never entered as a public slash-command option. A user can only view and control servers connected to their own Discord account.

## Features

### Server monitoring

- Automatically discovers Nitrado services and game servers for each connected account.
- Tracks online, offline, restarting and API-error states.
- Detects changes to game, platform, IP address and port.
- Tracks player counts and player peaks; join/leave notifications are sent when Nitrado provides a player list.
- Notifies users when a previously visible service disappears from the current API response.
- Retries monitoring after Nitrado API failures.

### Personal Discord control center

The control center is delivered by DM and uses Discord Components V2, buttons, select menus and modals.

- View and manually refresh your own server list.
- Start, stop and restart a server with a confirmation step.
- Submit game-server setting changes to the Nitrado API.
- Enable maintenance mode per server to suppress expected downtime alerts.
- Organize servers into personal groups such as PvP, PvE or Cluster Alpha.
- Set a player threshold and receive a private alert when it is reached.
- Enable or disable individual notification types.
- View estimated 7-day uptime, downtime and player records.
- Receive an optional daily report at 09:00 (Europe/Berlin).
- Switch supported interface text between German and English.

The availability of actions and settings depends on the Nitrado service, game and token permissions.

### Optional Discord voice-channel status

- A user can link a voice channel to one of their own game servers.
- The channel name is updated with the server status and current player count.
- The bot and the configuring user both need the **Manage Channels** permission for the selected channel.
- If permissions are removed or the channel becomes unavailable, ARKCtrl leaves the channel unchanged.

### Monitoring defaults

- Default polling interval: 60 seconds; minimum: 30 seconds.
- Uptime and downtime are estimates based on successful polling intervals.
- Daily samples are retained for 31 days.
- Player records are cumulative.
- Historical measurements begin with the first monitoring run of this version; older uptime is not reconstructed.

## Privacy and multi-user isolation

- Each Nitrado token is associated with one Discord user ID.
- Tokens are encrypted with AES-256-GCM in `data/user-tokens.json`.
- The encryption key is supplied only through the server environment as `TOKEN_ENCRYPTION_KEY`.
- Server snapshots, metrics and preferences are stored per Discord user in `data/state.json`.
- Status alerts and daily reports are sent privately to the relevant account owner.
- Server IP addresses and Nitrado details are not posted to public Discord channels.
- The bot does not log submitted Nitrado tokens.
- On upgrade from the earlier single-account version, the legacy shared token file `data/nitrado-token.json` is removed. Each user must connect their own account again.
- The bot only requests the Discord Guilds intent. Manage Channels is needed only for the optional voice-channel feature.

**Important:** The `data/` directory contains sensitive account data. Keep it on persistent storage, restrict access to it and include it in secure backups. Never upload it to GitHub or share it with other users.

## Requirements

- Node.js 24 or newer
- A Discord application and bot token (`DISCORD_TOKEN`)
- A random 32-byte AES key encoded as Base64 (`TOKEN_ENCRYPTION_KEY`)
- Persistent read/write storage for the `data/` directory

Generate an encryption key:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Store the output as `TOKEN_ENCRYPTION_KEY` in your hosting provider's environment settings. Keep the key stable and back it up securely. If it is lost or changed, existing encrypted Nitrado tokens cannot be decrypted.

## KataBump installation

1. Download the repository ZIP or upload the project files to the server's application directory.
2. Extract the files so that `package.json` and `index.js` are in the root directory.
3. Select Node.js **24 or newer** in Startup.
4. Set **Startup → JS FILE** to `index.js`.
5. Add `DISCORD_TOKEN` and `TOKEN_ENCRYPTION_KEY` to Environment Variables.
6. Keep the `data/` directory on persistent storage.
7. Save and start the bot.

KataBump can install dependencies from `package.json`. Back up `data/` regularly and verify that it survives restarts and reinstalls on your selected hosting plan.

## Discord application setup

To make the bot installable by other Discord users:

1. Open the application in the Discord Developer Portal.
2. Enable **Public Bot** under **Bot**.
3. Enable **Guild Install** under **Installation**.
4. Configure the Guild Install scopes `bot` and `applications.commands`.
5. Create and share the installation link.

Global slash commands may take some time to appear after the bot starts.

## Commands

ARKCtrl intentionally exposes one slash-command:

- `/nitrado token` — opens a private modal to connect or replace the current user's Nitrado long-term token.

All other interaction takes place in the private control center. There is no web dashboard and no premium system.

## Environment variables

| Variable | Default | Description |
|---|---:|---|
| `DISCORD_TOKEN` | — | Discord bot token |
| `TOKEN_ENCRYPTION_KEY` | — | Base64-encoded random 32-byte AES key |
| `POLL_INTERVAL_SECONDS` | `60` | Monitoring interval; values below 30 are raised to 30 |
| `ARK_PLATFORM_OVERRIDE` | `auto` | Platform override: `switch`, `other` or `auto` |

## Platform detection

Platform detection uses metadata returned by the Nitrado API. If the API does not provide a clear platform value, ARKCtrl reports that the platform could not be determined. The operator can force a global classification with `ARK_PLATFORM_OVERRIDE=switch` or `ARK_PLATFORM_OVERRIDE=other`.

## Development

```bash
npm install
npm run check
npm start
```

The GitHub Actions workflow runs the JavaScript syntax check on pushes and pull requests. The current automated check validates syntax; it does not replace end-to-end testing against a real Discord application and Nitrado account.

Before opening a pull request, read [CONTRIBUTING.md](CONTRIBUTING.md). For security issues, follow [SECURITY.md](SECURITY.md).

## Nitrado API

The integration currently uses these API routes:

- `GET https://api.nitrado.net/services`
- `GET /services/{serviceId}/gameservers`
- `POST /services/{serviceId}/gameservers/games/start`
- `POST /services/{serviceId}/gameservers/stop`
- `POST /services/{serviceId}/gameservers/restart`
- `POST /services/{serviceId}/gameservers/settings`

Authentication uses `Authorization: Bearer <token>`. Individual actions depend on the service, game and token permissions. See the [Nitrado developer documentation](https://developers.nitrado.net/).

## Project name and licensing

ARKCtrl is the project name used for this independent community project. A public search is not legal trademark clearance; trademark rights and availability should be checked in the relevant markets before commercial use. The project is not currently accompanied by an open-source license: public visibility on GitHub alone does not grant permission to reuse, redistribute or publish the code. A license can be added once the project owner chooses the intended terms.
