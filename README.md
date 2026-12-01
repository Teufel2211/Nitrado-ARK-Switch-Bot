# Nitrado ARK Switch Bot

Discord-Bot zur automatischen Überwachung deiner Nitrado-Services – mit Discord Components V2.

## Einrichtung

1. Discord-Bot-Token in die Umgebungsvariable `DISCORD_TOKEN` eintragen.
2. Bot starten und ihm die Scopes `bot` und `applications.commands` sowie die unten genannten Rechte geben.
3. In Discord den einzigen Befehl `/nitrado token` ausführen und den Nitrado-Langzeit-API-Token in das Eingabefeld einfügen.
4. Der Bot prüft den Token direkt bei der Nitrado-API. Nur bei erfolgreicher Prüfung wird er lokal gespeichert und die Überwachung gestartet.

Der Nitrado-Token wird nicht in einer öffentlichen Nachricht angezeigt. Die Antwort auf den Befehl ist nur für dich sichtbar. Der Token wird in `data/nitrado-token.json` gespeichert; der gesamte Ordner `data/` ist durch `.gitignore` vom Git-Commit ausgeschlossen.

## Automatische Funktionen

Nach erfolgreicher Token-Prüfung erledigt der Bot automatisch:
- alle über die Nitrado-API erreichbaren Services erkennen (keine Service-IDs erforderlich)
- Slash-Commands auf jedem Discord-Server registrieren, auf dem der Bot installiert ist
- pro Discord-Server einen Kanal namens #nitrado-status erstellen
- Status-, Spiel-, Plattform-, IP- und Portänderungen überwachen
- Statusmeldungen als Discord Components V2 senden
- erkannte Serverzustände lokal in `data/state.json` speichern

Die Überwachung läuft standardmäßig alle 60 Sekunden.

## Voraussetzungen und Discord-Rechte

- Node.js 24 oder neuer
- Discord-Bot-Anwendung mit den Scopes `bot` und `applications.commands`
- Discord-Bot-Token als Umgebungsvariable `DISCORD_TOKEN`
- Bot-Berechtigungen: Kanäle verwalten, Kanäle ansehen, Nachrichten senden und Nachrichtenverlauf anzeigen

Ein Nitrado-Token kann keinen Discord-Bot authentifizieren. Deshalb wird der Discord-Bot-Token weiterhin einmalig in KataBump bzw. in der lokalen `.env` benötigt. Der Nitrado-Langzeit-Token wird anschließend direkt über Discord eingegeben.

## KataBump-Installation

1. Repository als ZIP herunterladen oder die Dateien per SFTP/Web-Dateimanager in das Server-Hauptverzeichnis hochladen.
2. ZIP im Hauptverzeichnis entpacken. `package.json` und `index.js` müssen direkt im Hauptverzeichnis liegen.
3. In KataBump unter **Startup** Node.js **24 oder neuer** auswählen.
4. Unter **Startup → JS FILE** exakt `index.js` eintragen.
5. Unter **Environment Variables** nur `DISCORD_TOKEN` anlegen.
6. Speichern und den Server über **Console → Start** starten.
7. In Discord `/nitrado token` ausführen und den Nitrado-Langzeit-Token eingeben.

KataBump installiert die Abhängigkeiten anhand der `package.json` automatisch. Der Root-Einstiegspunkt `index.js` lädt die Anwendung aus `src/index.js`.

## Windows-Installation

1. Repository herunterladen und entpacken.
2. `setup.bat` ausführen.
3. In der geöffneten `.env` nur `DISCORD_TOKEN` eintragen.
4. `start.bat` ausführen.
5. In Discord `/nitrado token` ausführen und den Nitrado-Langzeit-Token eingeben.

## Einziger Slash-Command

- `/nitrado token` – Nitrado-Langzeit-Token eingeben, durch die API prüfen lassen und sicher lokal speichern.

Die Eingabe und Antwort des Commands sind ephemer (nur für den ausführenden Nutzer sichtbar). Der Bot gibt den Token nicht in Logs oder Nachrichten aus.

## Optionale Einstellungen

| Variable | Standard | Bedeutung |
|---|---:|---|
| `NITRADO_SERVICE_IDS` | leer | Optional auf bestimmte Service-IDs begrenzen; leer = alle Services |
| `POLL_INTERVAL_SECONDS` | 60 | Prüfintervall; mindestens 30 Sekunden |
| `STATUS_CHANNEL_NAME` | nitrado-status | Name des automatisch erstellten Kanals |
| `ARK_PLATFORM_OVERRIDE` | auto | switch, other oder auto |

## Plattform-Erkennung

Die Erkennung nutzt die Metadaten, die Nitrado tatsächlich über die API liefert. Wenn die API keinen eindeutigen Plattformwert bereitstellt, zeigt der Bot „Nicht eindeutig erkannt“ an. Mit `ARK_PLATFORM_OVERRIDE=switch` lässt sich die Klassifizierung erzwingen.

## Sicherheit und lokale Daten

- `.env` enthält nur den Discord-Bot-Token und ist durch `.gitignore` vom Commit ausgeschlossen.
- Der Nitrado-Token liegt in `data/nitrado-token.json`; `data/` ist vollständig von Git ausgeschlossen.
- Die Token-Datei wird mit restriktiven Dateirechten angelegt, soweit das Betriebssystem dies unterstützt.
- KataBump muss das Server-Dateisystem zwischen Neustarts erhalten, damit der gespeicherte Token bestehen bleibt.
- Tokens niemals in GitHub hochladen oder öffentlich teilen.

## API

- GET https://api.nitrado.net/services
- GET https://api.nitrado.net/services/{serviceId}/gameservers

Authentifizierung über `Authorization: Bearer <token>`.
Nitrado API-Dokumentation: https://developers.nitrado.net/
