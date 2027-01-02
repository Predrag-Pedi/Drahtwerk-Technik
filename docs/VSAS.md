# Firmenkatalog über die VSAS-Schnittstelle

## Stand

Die Integration wurde mit einem simulierten Anbieter getestet. Die technische Spezifikation des VSAS-Zugangs steht noch aus. Es ist keine VSAS-Adresse voreingestellt. Ohne gültige Serverkonfiguration nimmt das Portal keine Zugangsdaten entgegen. Der CSV-Import und die eigenen Artikel funktionieren unabhängig davon.

Vor einem Pilotbetrieb mit Drahtwerk die folgenden Punkte mit VSAS klären.

- Welche Basisadresse, welche Anmeldemethode und welche Berechtigung gelten für diesen Betrieb?
- Wie lassen sich alle lizenzierten Artikel vollständig abrufen? Wie liefert die API Gesamtzahl, Folgeseiten und deaktivierte Artikel? Welche Grössen- und Frequenzgrenzen gelten?
- Welche Felder enthalten die unveränderliche VSAS-Nummer, Bestellnummer, Kurztext, Hersteller, Aktivstatus, Preis, Währung, Preiseinheit, ETIM-Klasse und Zeit? In welcher Einheit und für welche Stückzahl gilt die Zeit? Sind Preise netto in CHF?
- Ist das Speichern und tägliche Aktualisieren des Firmenbestands in einer gehosteten Anwendung vom Vertrag gedeckt? Jede Firma verwendet ihren eigenen Zugang. Ein Zugang von Drahtwerk darf keinem anderen Betrieb zugewiesen werden.

Die [öffentliche VSAS-Seite](https://www.vsas.ch/datenbank/) und die Folie nennen Funktionen und Datenfelder. Daraus ergibt sich noch kein verbindliches API-Format. Falls nur ein CSV-Gesamtabzug und ein Änderungsdienst angeboten werden, müssen Erstimport und Folgeläufe im Adapter entsprechend umgesetzt und getestet werden. Ein Änderungsdienst darf **nie** als Vollbestand konfiguriert werden.

## Einmalige Einrichtung auf dem SchaltBase-Server

Die folgenden Werte gehören ausschliesslich in die geschützte Laufzeitumgebung des Node-Dienstes. Keinen Schlüssel im Browser, in Git oder in einem öffentlichen Verzeichnis hinterlegen.

- `SCHALTBASE_VSAS_KEY` enthält genau 32 zufällige Bytes, Base64-codiert. Einmalig erzeugen, getrennt von Datenbank und Sicherungen aufbewahren und bei Neustarts beibehalten. Ohne den bisherigen Schlüssel muss der Zugang neu gespeichert werden.
- `SCHALTBASE_VSAS_FEED` enthält ein JSON-Objekt gemäss `server/vsas-rest.mjs`. Nur eine durch VSAS bestätigte HTTPS-Adresse ohne eingebettete Zugangsdaten verwenden. Der Server folgt keinen Weiterleitungen. Die Firmenverwaltung kann die Adresse nicht überschreiben.

Die folgende Konfiguration beschreibt **nur das Testformat**. Die Beispieldomain ist absichtlich ungültig. Den Adapter vor dem produktiven Einsatz mit einem anonymisierten, echten Antwortbeispiel abgleichen.

```json
{
  "url": "https://vendor.invalid/feed",
  "auth": "basic",
  "items": "result.rows",
  "total": "count",
  "next": "next",
  "cursor": "after",
  "timeUnit": "hoursPer100",
  "fields": {
    "VSASNR": "id",
    "TextD": "description",
    "StuekPreis": "chf",
    "Aktiv": "active",
    "Waehrung": "currency",
    "Zeit": "time",
    "Bestellnummer": "order",
    "Hersteller": "supplier.name",
    "Listenpreis": "list",
    "PreisMenge": "base"
  }
}
```

Der aktuelle Adapter verarbeitet GET-Antworten als UTF-8-JSON. `basic` nutzt Login und Passwort, `bearer` ein Zugriffstoken. `items` und `total` sind Feldpfade für die Artikelliste und die Gesamtzahl aller gelieferten Zeilen inklusive inaktiver Artikel. Für die Paginierung bezeichnen `next` und `cursor` das Feld mit dem nächsten Token und den Namen des Anfrageparameters. Für eine einzelne vollständige Antwort beide weglassen.

Die linke Seite der Zuordnung entspricht den internen Spaltennamen des bisherigen Importers in `offerten/vsas.mjs`. `minutes` und `hours` gelten pro Stück, `hoursPer100` rechnet Stunden je 100 Stück in Minuten pro Stück um. Der Stückpreis hat Vorrang. Falls er fehlt, werden Listenpreis und Preisbasis benötigt. Im automatischen Ablauf werden nur CHF-Preise übernommen. Keine stillschweigende Umrechnung. Ein aktiver Artikel in einer anderen Währung, eine doppelte Nummer, fehlende Seiten, ein ungültiger Preis oder ein leerer aktiver Katalog verhindern die Freigabe der gesamten Aktualisierung.

Grenzen des Adapters sind 16 MiB pro Seite, 2’000 Seiten, 500’000 Artikel, 45 Sekunden pro HTTP-Aufruf und 15 Minuten pro Abruf. Der veröffentlichte Stand zählt zum Speicher des Betriebs. Während des Abrufs muss zusätzlich Platz für eine neue Version vorhanden sein.

## Im Entwicklerkonto

1. **Betriebe & Lizenzen** öffnen. Beim richtigen Betrieb **VSAS-Katalog** wählen. Der Betrieb benötigt eine aktive Offertenlizenz.
2. Zugang im Dialog eintragen und **Speichern & abrufen** wählen. Das Portal zeigt den Zeitpunkt der letzten erfolgreichen Übernahme und die Artikelanzahl. Es gibt keine Passwortanzeige. Der Zugang wird mit AES-256-GCM an Betrieb und Zieladresse gebunden gespeichert.
3. Im Betrieb **Offerten → Artikelstamm → Quelle → VSAS · API** öffnen. Für den Pilotbetrieb mindestens drei Artikel einschliesslich eines Preises je 100 Stück mit der Originalquelle vergleichen. In einer Testofferte Betrag und Arbeitszeit prüfen.
4. Nach einer Preisänderung **Jetzt aktualisieren** testen. Bereits in einer Offerte gespeicherte Positionen behalten ihre Werte. Wird ein Angebot absichtlich geändert, gelten die gewählten neuen Positionen.

## Betrieb

Der laufende Node-Dienst prüft jede Minute, ob ein Abruf fällig ist. Der erste Lauf beginnt beim Speichern. Danach wird ab 04.00 Uhr Schweizer Zeit an jedem neuen Kalendertag aktualisiert. Der Dienst holt einen fälligen Abruf beim Start nach. Kein Browser und kein zusätzlicher Cronjob erforderlich. Netzfehler werden nach einer Stunde erneut versucht, andere Fehler nach 24 Stunden. Bei geänderter Adresse oder geändertem Schlüssel muss der Zugang neu eingegeben werden. Während eines ausgeschalteten oder abgelaufenen Abos pausiert der Abruf.

Eine neue Version wird erst nach vollständiger Prüfung sichtbar. Bei Fehlern bleibt der bisherige Katalog mit einem Hinweis verfügbar. Bereits geöffnete Register prüfen die Version beim Öffnen des Artikelstamms, bei Rückkehr ins Fenster und alle fünf Minuten im Vordergrund. Laufende Abrufe werden häufiger geprüft.

Solange der automatische Bestand verfügbar ist, ersetzt er in der Ansicht den bisherigen VSAS-CSV-Bestand einschliesslich inzwischen zurückgezogener Nummern. Eigene Artikel und andere importierte Listen bleiben sichtbar. **Verbindung trennen** löscht den Zugang und den automatischen Bestand aus der aktiven Datenbank. Die bisherige CSV wird wieder sichtbar. Bestehende Offerten und ältere Datenbanksicherungen bleiben erhalten.

`node --test tests/vsas*.test.mjs` prüft den Adapter, den Tageswechsel, die Trennung von Firmen, die Zugriffsrechte und die Übernahme von Artikeln mit synthetischen Daten.
