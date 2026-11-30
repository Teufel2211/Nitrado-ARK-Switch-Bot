# Nitrado ARK Switch Bot

Discord-Bot zur automatischen Überwachung deiner Nitrado-Services – mit Discord Components V2.

## Automatische Einrichtung

Nach dem Eintragen der beiden Tokens und dem Start erledigt der Bot automatisch:
- alle über die Nitrado-API erreichbaren Services erkennen (keine Service-IDs erforderlich)
- Slash-Commands auf jedem Discord-Server registrieren, auf dem der Bot installiert ist
- pro Discord-Server einen Kanal namens #nitrado-status erstellen
- Status-, Spiel-, Plattform-, IP- und Portänderungen überwachen
- Statusmeldungen als Discord Components V2 senden
- erkannte Serverzustände lokal in data/state.json speichern

Für automatische Kanalerstellung benötigt der Bot die Berechtigung „Kanäle verwalten“. Zusätzlich braucht er „Kanäle ansehen“, „Nachrichten senden“ und „Nachrichtenverlauf anzeigen“. Ohne Kanalerstellungsrecht verwendet er einen vorhandenen Textkanal, sofern möglich.

## Einmalige Voraussetzungen

- Node.js 24 oder neuer
- Discord-Bot-Anwendung mit den Scopes bot und applications.commands
- Discord-Bot-Token
- Nitrado-Langzeit-API-Token mit Zugriff auf die gewünschten Services

Wichtig: Ein Nitrado-Token kann keinen Discord-Bot authentifizieren. Deshalb werden beide Tokens benötigt. Tokens niemals in GitHub hochladen oder öffentlich teilen.

## KataBump-Installation

Das Projekt ist für KataBump vorbereitet. Die Abhängigkeiten werden dort anhand der package.json automatisch installiert.

1. Repository als ZIP herunterladen oder die Dateien per SFTP/Web-Dateimanager in das Server-Hauptverzeichnis hochladen.
2. ZIP im Hauptverzeichnis entpacken. package.json und index.js müssen direkt im Hauptverzeichnis liegen – nicht in einem zusätzlichen Unterordner.
3. In KataBump unter **Startup** die Node.js-Version **24 oder neuer** auswählen.
4. Unter **Startup → JS FILE** exakt `index.js` eintragen.
5. Unter **Environment Variables** diese beiden Variablen anlegen:
   - `DISCORD_TOKEN` = Discord-Bot-Token
   - `NITRADO_TOKEN` = Nitrado-Langzeit-API-Token
6. Speichern und den Server über **Console → Start** starten.

KataBump installiert die in package.json aufgeführten Pakete automatisch. Der Startbefehl in package.json lautet zusätzlich `npm start`; der Root-Einstiegspunkt `index.js` lädt die eigentliche Anwendung aus `src/index.js`.

Alternativ kann lokal eine .env-Datei im Hauptverzeichnis verwendet werden. Nicht die Datei .env.example in .env umbenennen und mit echten Tokens ins öffentliche GitHub-Repository hochladen.

### Erforderliche Discord-Berechtigungen

Beim Einladen des Bots die Scopes `bot` und `applications.commands` auswählen und folgende Rechte geben:
- Kanäle verwalten
- Kanäle ansehen
- Nachrichten senden
- Nachrichtenverlauf anzeigen

## Windows-Installation

1. Repository herunterladen und entpacken.
2. setup.bat ausführen. Das Skript installiert die Abhängigkeiten und erstellt bei Bedarf die lokale .env.
3. .env öffnen und DISCORD_TOKEN sowie NITRADO_TOKEN eintragen.
4. start.bat ausführen.

Der Bot registriert danach die Slash-Commands und richtet die Statuskanäle selbstständig ein.

## Slash-Commands

- /nitrado status – alle erkannten Nitrado-Server anzeigen
- /nitrado scan – Nitrado-Services neu scannen
- /nitrado switch – erkannte Nintendo-Switch-ARK-Server anzeigen
- /nitrado watch – aktuellen Kanal als Meldungskanal festlegen

## Optionale Einstellungen

| Variable | Standard | Bedeutung |
|---|---:|---|
| NITRADO_SERVICE_IDS | leer | Optional auf bestimmte Service-IDs begrenzen; leer = alle Services |
| POLL_INTERVAL_SECONDS | 60 | Prüfintervall; mindestens 30 Sekunden |
| STATUS_CHANNEL_NAME | nitrado-status | Name des automatisch erstellten Kanals |
| ARK_PLATFORM_OVERRIDE | auto | switch, other oder auto |

## Plattform-Erkennung

Die Erkennung nutzt die Metadaten, die Nitrado tatsächlich über die API liefert. Wenn die API keinen eindeutigen Plattformwert bereitstellt, zeigt der Bot „Nicht eindeutig erkannt“ an. Mit ARK_PLATFORM_OVERRIDE=switch lässt sich die Klassifizierung erzwingen.

## Sicherheit und lokale Daten

- .env enthält geheime Tokens und ist durch .gitignore vom Commit ausgeschlossen.
- KataBump-Environment-Variablen können statt einer .env-Datei verwendet werden.
- data/state.json enthält erkannte Serverzustände und Discord-Kanal-IDs und bleibt im Server-Dateisystem.
- Der Bot gibt Tokens nicht in Logs oder Discord-Nachrichten aus.

## API

- GET https://api.nitrado.net/services
- GET https://api.nitrado.net/services/{serviceId}/gameservers

Authentifizierung über Authorization: Bearer <token>.
Nitrado API-Dokumentation: https://developers.nitrado.net/
