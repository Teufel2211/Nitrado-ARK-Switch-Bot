# Nitrado ARK Switch Bot

Discord-Bot für Nitrado mit:
- automatischer Erkennung von Nitrado-Diensten über die Nitrado API
- Erkennung von ARK Nintendo-Switch-Servern, soweit die API Plattform-Metadaten liefert
- `/nitrado scan`, `/nitrado status`, `/nitrado switch`
- regelmäßiger Überwachung von Status- und Spieländerungen
- Meldung von Game-/Serverwechseln (z. B. wenn ein Nitrado-Service auf ein anderes Spiel umgestellt wird)
- konfigurierbarer Plattform-Override für Switch-Server, falls Nitrado die Plattform nicht eindeutig in den API-Daten ausweist

## Voraussetzungen
- Node.js 24+
- Discord-Bot-Anwendung mit `bot` und `applications.commands` scopes
- Nitrado API-Token mit Zugriff auf die gewünschten Services

## Installation (Windows)
1. ZIP entpacken.
2. Im Projektordner `npm install` ausführen.
3. `.env.example` in `.env` kopieren.
4. Discord- und Nitrado-Zugangsdaten in `.env` eintragen.
5. `npm start` ausführen.

## Konfiguration
`NITRADO_SERVICE_IDS` ist optional. Leer = alle über die API sichtbaren Dienste scannen.
`STATUS_CHANNEL_ID` ist optional. Wenn gesetzt, sendet der Bot erkannte Status-/Spielwechsel in diesen Kanal.
`POLL_INTERVAL_SECONDS` ist standardmäßig 60 Sekunden (Minimum 30).
`ARK_PLATFORM_OVERRIDE=switch` erzwingt die Switch-Klassifizierung, wenn die API den Plattformtyp nicht liefert.

Für abweichende Plattformen einzelner Services kann `state.platformOverrides` in `data/state.json` verwendet werden, z. B.:
```json
{
  "platformOverrides": {
    "1234567": "switch",
    "7654321": "other"
  }
}
```

## Wichtiger Hinweis zur Erkennung
Nitrado bietet ARK: Survival Evolved Server für Nintendo Switch an. Die Switch-Version ist nicht mit PlayStation- oder anderen ARK-Servern crossplayfähig. ARK: Survival Ascended unterstützt laut Nitrado derzeit PC, Xbox und PlayStation 5, nicht Nintendo Switch.
Die Nitrado API muss bei einem konkreten Service ein Plattform-/Produktmerkmal liefern, damit die automatische Erkennung eindeutig ist. Falls dieses Feld fehlt, bleibt der Status bewusst „Nicht eindeutig erkannt“; nutze dann den Override, statt eine falsche Plattform zu behaupten.

## API
Verwendet `GET https://api.nitrado.net/services` und `GET https://api.nitrado.net/services/{serviceId}/gameservers` mit `Authorization: Bearer <token>`.
Nitrado API-Dokumentation: https://developers.nitrado.net/
