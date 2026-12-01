# Nitrado ARK Switch Bot

Öffentlicher Discord-Bot für die private Nitrado-Serverüberwachung mehrerer Nutzer. Jeder Discord-Nutzer verbindet seinen eigenen Nitrado-Account. Tokens und Serverdaten werden nicht zwischen Nutzern geteilt.

## Für Discord-Nutzer

1. Lade den Bot auf deinen Discord-Server ein.
2. Führe `/nitrado token` aus.
3. Es öffnet sich ein privates Eingabefenster. Füge dort deinen persönlichen Nitrado-Langzeit-Token ein.
4. Der Bot prüft den Token bei Nitrado und speichert ihn verschlüsselt.
5. Deine Serverübersicht erscheint nur als private Antwort. Statusänderungen erhältst du per Direktnachricht.

Du kannst denselben Befehl jederzeit erneut ausführen, um deinen gespeicherten Token zu ersetzen. Der Token wird nicht als Slash-Command-Option in den öffentlichen Chat geschrieben.

## Datenschutz und Mehrbenutzerbetrieb

- Jeder Token ist über die Discord-User-ID einem einzelnen Nutzer zugeordnet.
- Tokens werden mit AES-256-GCM verschlüsselt in `data/user-tokens.json` gespeichert.
- Der Verschlüsselungsschlüssel liegt ausschließlich in der Server-Umgebung als `TOKEN_ENCRYPTION_KEY`.
- Serverzustände werden pro Discord-Nutzer getrennt in `data/state.json` gespeichert.
- Statusänderungen werden ausschließlich dem jeweiligen Kontoinhaber per DM geschickt.
- Der Bot erstellt keine gemeinsamen Statuskanäle und veröffentlicht keine Server-IP-Adressen oder Nitrado-Details in Guild-Kanälen.
- Der Bot protokolliert keine eingegebenen Nitrado-Tokens.
- Jeder Nutzer kann nur seinen eigenen Token verbinden oder ersetzen; es gibt keinen globalen Nitrado-Token.

Direktnachrichten müssen beim Nutzer zugelassen sein, damit Statusmeldungen zugestellt werden können.

## Voraussetzungen für den Betreiber

- Node.js 24 oder neuer
- Discord-Bot-Token als `DISCORD_TOKEN`
- Zufälliger 32-Byte-AES-Schlüssel als Base64 in `TOKEN_ENCRYPTION_KEY`
- Persistenter Schreibzugriff auf das Verzeichnis `data/`

Schlüssel lokal generieren:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Den ausgegebenen Wert als `TOKEN_ENCRYPTION_KEY` in KataBump eintragen. Schlüssel sicher aufbewahren und nicht ins Repository committen. Bei Verlust oder Änderung des Schlüssels können bereits gespeicherte Nitrado-Tokens nicht mehr entschlüsselt werden.

## KataBump-Installation

1. Repository als ZIP herunterladen oder Dateien per SFTP/Web-Dateimanager in das Server-Hauptverzeichnis hochladen.
2. Im Hauptverzeichnis entpacken. `package.json` und `index.js` müssen direkt dort liegen.
3. In **Startup** Node.js **24 oder neuer** auswählen.
4. Unter **Startup → JS FILE** exakt `index.js` eintragen.
5. Unter **Environment Variables** `DISCORD_TOKEN` und `TOKEN_ENCRYPTION_KEY` eintragen.
6. Speichern und den Bot starten.
7. In Discord den Bot mit den Scopes `bot` und `applications.commands` einladen.

KataBump installiert die Abhängigkeiten über `package.json`. Das Datenverzeichnis `data/` muss Neustarts und Reinstalls überstehen; sichere es regelmäßig.

## Discord Developer Portal: öffentlicher Bot

Damit andere Server den Bot hinzufügen können:

1. Öffne deine Anwendung im Discord Developer Portal.
2. Aktiviere unter **Bot** die Option **Public Bot**.
3. Aktiviere unter **Installation** die **Guild Install**-Methode.
4. Lege als Guild-Install-Scopes `bot` und `applications.commands` fest.
5. Erstelle den Install-Link und veröffentliche ihn.

Der Bot benötigt keine Kanalverwaltungs- oder Nachrichtenrechte in Discord-Servern. Die Registrierung erfolgt global. Globale Slash-Commands können nach dem Start etwas Zeit brauchen, bis sie überall sichtbar sind.

## Einziger Slash-Command

- `/nitrado token` — öffnet ein privates Eingabefenster zum Verbinden oder Ersetzen des eigenen Nitrado-Langzeit-Tokens.

Es gibt absichtlich keine öffentlichen Status-, Scan- oder Admin-Commands. Die Überwachung läuft automatisch für alle verbundenen Nutzer.

## Optionale Einstellungen

| Variable | Standard | Bedeutung |
|---|---:|---|
| `POLL_INTERVAL_SECONDS` | 60 | Prüfintervall; mindestens 30 Sekunden |
| `ARK_PLATFORM_OVERRIDE` | auto | Plattform-Zuordnung: `switch`, `other` oder `auto` |

## Plattform-Erkennung

Die Erkennung nutzt die Metadaten, die Nitrado über die API liefert. Wenn die API keinen eindeutigen Plattformwert bereitstellt, zeigt der Bot „Nicht eindeutig erkannt“ an. Der Betreiber kann mit `ARK_PLATFORM_OVERRIDE=switch` die Klassifizierung global erzwingen.

## Nitrado API

- GET https://api.nitrado.net/services
- GET https://api.nitrado.net/services/{serviceId}/gameservers

Authentifizierung über `Authorization: Bearer <token>`.
Nitrado API-Dokumentation: https://developers.nitrado.net/
