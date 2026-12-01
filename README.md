# Nitrado ARK Switch Bot

Öffentlicher Discord-Bot für die private Nitrado-Serverüberwachung und -verwaltung mehrerer Nutzer. Jeder Discord-Nutzer verbindet seinen eigenen Nitrado-Account. Tokens, Serverdaten, Einstellungen und Benachrichtigungen werden strikt pro Nutzer getrennt gespeichert.

## Für Discord-Nutzer

1. Lade den Bot auf deinen Discord-Server ein.
2. Führe `/nitrado token` aus.
3. Füge deinen persönlichen Nitrado-Langzeit-Token in das private Eingabefenster ein.
4. Der Bot prüft den Token bei Nitrado und speichert ihn verschlüsselt.
5. Du erhältst die persönliche Steuerzentrale per Direktnachricht.

Der Token wird nicht als Slash-Command-Option in den öffentlichen Chat geschrieben. Jeder Nutzer kann nur seine eigenen Server steuern und seine eigenen Serverinformationen abrufen.

## Funktionen

### Serverüberwachung
- Automatische Erkennung aller Nitrado-Services und Gameserver eines Kontos.
- Statusüberwachung: online, offline, Neustart und API-Fehler.
- Erkennung von Status-, Spiel-, Plattform-, IP- und Portänderungen.
- Spielerzahlen, Spielerrekorde und – wenn Nitrado die Spielerliste liefert – Beitritte und Verlassen.
- Erkennung von Services, die nicht mehr in der Nitrado-API erscheinen.
- Automatische Wiederholungsversuche bei Nitrado-Verbindungsfehlern.

### Persönliche Discord-Steuerzentrale
Die Steuerzentrale wird per DM gesendet und enthält interaktive Buttons und Auswahllisten. Sie funktioniert ohne weitere Slash-Commands.

- Eigene Serverliste und manuelle Aktualisierung.
- Starten, Stoppen und Neustarten mit Bestätigungsabfrage.
- Nitrado-Servereinstellungen über Kategorie, Schlüssel und Wert ändern.
- Wartungsmodus pro Server: erwartete Ausfallmeldungen werden unterdrückt.
- Eigene Servergruppen wie PvP, PvE oder Cluster Alpha.
- Spieler-Grenzwert pro Server einstellen; beim Erreichen wird eine private Warnung gesendet.
- Benachrichtigungen je Ereignistyp aktivieren oder deaktivieren.
- 7-Tage-Uptime-Schätzung, Ausfallzeit und Spielerrekorde.
- Optionaler täglicher Serverbericht um 09:00 Uhr (Europe/Berlin).
- Deutsch/Englisch-Umschaltung für unterstützte Oberflächentexte.

### Discord-Sprachkanal-Status
- Direkt nach dem Verknüpfen des Nitrado-Tokens in einem Discord-Server kann optional ein Sprachkanal ausgewählt werden. Weitere Server können anschließend nacheinander verknüpft werden.
- Der Kanalname zeigt automatisch Status und Spielerzahl.
- Für die Verknüpfung müssen sowohl der Bot als auch der einrichtende Nutzer auf dem Discord-Server die Berechtigung **Kanäle verwalten** haben.
- Der Sprachkanal bleibt unverändert, wenn der Bot die nötigen Rechte verliert oder den Kanal nicht mehr findet.

### Monitoring und Statistiken
- Standardmäßiges Prüfintervall: 60 Sekunden (Minimum 30 Sekunden).
- Uptime und Ausfallzeiten werden aus den erfolgreichen Polling-Abfragen geschätzt.
- Tageswerte werden 31 Tage aufbewahrt.
- Spielerrekorde werden kumuliert gespeichert.
- Historische Messwerte beginnen erst mit dem ersten Monitoring-Lauf dieser Version; frühere Laufzeiten werden nicht rückwirkend ergänzt.

## Datenschutz und Mehrbenutzerbetrieb

- Jeder Nitrado-Token ist über die Discord-User-ID einem einzelnen Nutzer zugeordnet.
- Tokens werden mit AES-256-GCM in `data/user-tokens.json` verschlüsselt.
- Der Verschlüsselungsschlüssel liegt ausschließlich in der Server-Umgebung als `TOKEN_ENCRYPTION_KEY`.
- Serverzustände, Metriken und Einstellungen werden pro Discord-Nutzer getrennt in `data/state.json` gespeichert.
- Statusmeldungen und tägliche Berichte werden ausschließlich dem jeweiligen Kontoinhaber per DM geschickt.
- In Discord-Guild-Kanälen werden keine Server-IP-Adressen oder Nitrado-Details veröffentlicht.
- Der Bot protokolliert keine eingegebenen Nitrado-Tokens.
- Beim Upgrade von der alten Einzelkonto-Version wird die alte gemeinsame Datei `data/nitrado-token.json` entfernt; jeder Nutzer verbindet sein Konto anschließend neu.
- Der Bot benötigt keine Kanalverwaltungsrechte, außer wenn ein Nutzer ausdrücklich einen Sprachkanal-Status einrichten möchte.

Direktnachrichten müssen beim Nutzer zugelassen sein, damit Benachrichtigungen und die Steuerzentrale zugestellt werden können.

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

Globale Slash-Commands können nach dem Start etwas Zeit brauchen, bis sie überall sichtbar sind.

## Einziger Slash-Command

- `/nitrado token` — öffnet ein privates Eingabefenster zum Verbinden oder Ersetzen des eigenen Nitrado-Langzeit-Tokens.

Weitere Bedienung erfolgt über Buttons, Menüs und Modals in der privaten Steuerzentrale. Es gibt keine zusätzlichen Slash-Commands, kein Web-Dashboard und kein Premium-System.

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
- POST /services/{serviceId}/gameservers/games/start
- POST /services/{serviceId}/gameservers/stop
- POST /services/{serviceId}/gameservers/restart
- POST /services/{serviceId}/gameservers/settings

Authentifizierung über `Authorization: Bearer <token>`. Die Verfügbarkeit einzelner Aktionen hängt vom jeweiligen Nitrado-Service, Spiel und Token-Berechtigungen ab.
Nitrado API-Dokumentation: https://developers.nitrado.net/
