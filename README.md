# Nitrado ARK Switch Bot

Discord-Bot für Nitrado mit:
- automatischer Erkennung von Nitrado-Diensten über die Nitrado API
- Erkennung von ARK Nintendo-Switch-Servern, soweit die API Plattform-Metadaten liefert
- Slash-Commands: `/nitrado scan`, `/nitrado status`, `/nitrado switch`, `/nitrado watch`
- regelmäßiger Überwachung von Status- und Spieländerungen
- Meldung von Game-/Serverwechseln (z. B. wenn ein Nitrado-Service auf ein anderes Spiel umgestellt wird)
- konfigurierbarer Plattform-Override für Switch-Server
- **Discord Components V2** für Serverkarten, Statusmeldungen und Antworten

## Discord Components V2

Der Bot verwendet für seine Nachrichten das neue Discord-Komponentenlayout statt klassischer Embeds:
- Container mit farbigem Akzent
- strukturierte Textanzeigen mit Markdown
- getrennte Karten für die einzelnen Server
- V2-Statusmeldungen im konfigurierten Statuskanal

Die verwendete `discord.js`-Version (`^14.22.1`) unterstützt Components V2. V2-Nachrichten verwenden `MessageFlags.IsComponentsV2`; deshalb werden sichtbare Texte als Komponenten ausgegeben und nicht zusammen mit dem V2-Flag über `content` oder `embeds` gesendet.

## Voraussetzungen

- Node.js 24+
- Discord-Bot-Anwendung mit `bot` und `applications.commands` scopes
- Nitrado API-Token mit Zugriff auf die gewünschten Services

## Installation (Windows)

1. ZIP/Repository herunterladen und entpacken.
2. Im Projektordner `npm install` ausführen.
3. `.env.example` in `.env` kopieren.
4. Discord- und Nitrado-Zugangsdaten in `.env` eintragen.
5. `npm start` ausführen.

## Konfiguration

`NITRADO_SERVICE_IDS` ist optional. Leer = alle über die API sichtbaren Dienste scannen.
`STATUS_CHANNEL_ID` ist optional. Wenn gesetzt, sendet der Bot erkannte Status-/Spielwechsel in diesen Kanal. Alternativ kann `/nitrado watch` den aktuellen Kanal als Ziel speichern.
`POLL_INTERVAL_SECONDS` ist standardmäßig 60 Sekunden (Minimum 30).
`ARK_PLATFORM_OVERRIDE=switch` erzwingt die Switch-Klassifizierung, wenn die API den Plattformtyp nicht liefert.

Für abweichende Plattformen einzelner Services kann `platformOverrides` in `data/state.json` verwendet werden, z. B.:

```json
{
  "platformOverrides": {
    "1234567": "switch",
    "7654321": "other"
  }
}
```

## Wichtiger Hinweis zur Erkennung

Die Nitrado API muss bei einem konkreten Service ein Plattform-/Produktmerkmal liefern, damit die automatische Erkennung eindeutig ist. Falls dieses Feld fehlt, bleibt der Status bewusst „Nicht eindeutig erkannt“; nutze dann den Override, statt eine falsche Plattform zu behaupten. Die Switch-Erkennung ist daher von den tatsächlich gelieferten API-Metadaten abhängig.

## API

Verwendet:
- `GET https://api.nitrado.net/services`
- `GET https://api.nitrado.net/services/{serviceId}/gameservers`

Authentifizierung über `Authorization: Bearer <token>`.

Nitrado API-Dokumentation: https://developers.nitrado.net/
