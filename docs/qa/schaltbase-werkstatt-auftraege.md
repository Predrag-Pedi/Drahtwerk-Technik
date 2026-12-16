# SchaltBase · Werkstatt, Aufträge und Zeichnen

## Was sich im Alltag ändert

| Bereich | Bedienung und geprüftes Ergebnis |
| --- | --- |
| Schienenrechner | Eine Stückzahl muss ganz und mindestens null sein. Bei 1.5, 1,5, 0.5, −1 und 1e2 erscheinen ein Hinweis und keine verwertbare Summe. Druck und CSV bleiben bis zur Korrektur gesperrt. Bei zwei Schienen à 1’760 mm stehen in der CSV 3’520 mm. |
| Technische Tabellen | In beiden Litzenabfragen führen 0 A und negative Ströme zu einem Hinweis. Positive Dezimalwerte bleiben zulässig. Die Tabelle für normale Litzen ergibt bei 16 A den Eintrag 2,5 mm² und bei 16,5 A den nächsten Eintrag 4 mm². |
| Kundenstamm | Die Firmenzeile enthält Name, Kundennummer, Ort und Anzahl Kontakte. Die Suche findet weiterhin Kontaktpersonen. Ein Klick auf die Firma zeigt die Mitarbeitenden. |
| Aufträge | «Zum Auftrag» führt je nach Berechtigung zur Ausgangsofferte, den zugeordneten Regierapporten, Schema und Dispo sowie Wärmeberechnungen. Eine eigene Projektübersicht entfällt. |
| Regierapporte | Direkt beim Auftrag einen Rapport erstellen oder im Entwurf eine Auftragsnummer auswählen. Bei abweichenden Kundendaten erscheint vor der Übernahme eine Rückfrage. «Ohne Auftrag» lässt die Zuordnung offen. Die Rapportnummer entsteht weiterhin separat. Unterschriebene Rapporte behalten ihre Zuordnung. |
| Schema und Dispo | Die Werkzeugleiste bündelt Zeichenfunktionen. Der Fokusmodus vergrössert die Arbeitsfläche. Die Auswahl lässt sich um genaue X- und Y-Werte verschieben. Ein Test mit 10,5 mm in einer Dispo im Massstab 1∶10 ergab im gespeicherten Modell genau 10,5 mm Versatz. Rückgängig stellte die Ausgangslage wieder her. Auch 3D-Ansicht und dreiseitiger PDF-Export wurden geprüft. |
| Aufbauabstände | Neue Betriebe beginnen leer. Im Test liessen sich ein Bild und ein PDF gemeinsam speichern und nach erneutem Öffnen verwenden. Die bisherige Standardvorlage eines bestehenden Betriebs zeigte weiterhin zwei Bilder und einen leeren Ordner. |
| EW-Vorschriften | Der Hinweis erscheint vor der Auswahl und beim Lesen. Der Test öffnete ein vorhandenes EW-Dokument. Die Bibliothek und die Firmen-Uploads bleiben erhalten. |

## So werden Projekte gefunden

Rapporte werden über die interne Zuordnung zum Auftrag gefunden. Alte Rapporte ohne Zuordnung bleiben selbständig. Für die Planung müssen die vollständigen Auftragsnummern übereinstimmen. Bei «AU-00001» erscheint ein Projekt mit «AU-00001», keines mit «AU-000010». Es gibt keine automatische Zuordnung allein anhand des Firmennamens.

| Tastenkürzel im Zeichenbereich | Funktion |
| --- | --- |
| Umschalt + F | Fokusmodus ein- oder ausschalten |
| M | Auswahl exakt in Millimetern verschieben. Im Schema gilt das Blattmass, in der Dispo das tatsächliche Mass. |
| Z | Auswahl einpassen |
| F | Ganzes Blatt einpassen |

## Prüfrahmen

Die Funktionsprüfungen liefen mit Node.js 24, separaten Testbetrieben und Chromium. Die automatisierten Tests laufen mit `npm test`. Sie prüfen unter anderem Berechtigungen, getrennte Firmendaten, paralleles Speichern, Offerten, Lager, Aufträge und die Dateiverwaltung. Der Browserlauf prüfte 17 Ansichten mit Breiten zwischen 320 und 1’920 Pixeln. Die bestehende Weiterleitung nach dem Login blieb unverändert.

Vor der Freigabe auf einem iPhone und einem Tablet insbesondere die virtuelle Tastatur, das Verschieben im CAD, das Öffnen eines PDFs und die Unterschrift prüfen. Die Tests mit verschiedenen Fenstergrössen ersetzen diese Geräteprüfung nur teilweise. Die fachliche Gültigkeit einzelner EW-Vorschriften und elektrotechnischer Tabellen war nicht Gegenstand der Softwaretests.

## Empfehlungen

1. **EW-Unterlagen nachvollziehbar halten.** Je Dokument den Herausgeber, den offiziellen Link, die Ausgabe und das letzte Prüfdatum erfassen. Die zuständige Person der Kundenfirma sollte vor der Verwendung die gültige Fassung beim EW prüfen und die Prüfung beim Auftrag dokumentieren. Für eine zentrale Sammlung vorab die Weitergaberechte klären und die Aufgabenverteilung im Vertrag rechtlich prüfen lassen. Ein Hinweis allein regelt die Haftung nicht.
2. **Fehler beim Verknüpfen reduzieren.** Als nächsten Schritt in Schema, Dispo und Wärmeberechnung dieselbe freiwillige Auftragsauswahl wie im Regierapport anbieten. Das verhindert Zahlendreher. Bestehende freie Nummern bei der Umstellung erhalten.
3. **CAD mit echten Arbeitsabläufen testen.** Einen Betrieb dieselbe Verteilung am PC und am Tablet planen lassen. Festhalten, welche Handgriffe beim Ausrichten, Kopieren und Beschriften Zeit kosten. Daraus die nächsten Verbesserungen an Fangpunkten und Massketten ableiten.

## Bereitstellung

Vor dem Update den vorhandenen Datenbestand sichern. Nach dem Merge im bisherigen Infomaniak-Checkout auf `main` den Befehl `git pull --ff-only origin main` ausführen. Anschliessend die Node.js-Anwendung neu starten und die Seiten neu laden. Es ist keine manuelle Datenbankmigration erforderlich. Mit einem bestehenden Betrieb die Ordner und mit einem neuen Testbetrieb den leeren Start prüfen.
