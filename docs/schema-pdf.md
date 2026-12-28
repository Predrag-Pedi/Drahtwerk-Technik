# Dispo aus einem Schema-PDF

## Ablauf

1. In **Schema & Dispo** auf **Dispo aus Schema-PDF** klicken. Bei einem bestehenden Projekt eine leere Verteilung anlegen und dort im Dispoblatt **Schema-PDF einlesen** wählen. Pro Verteilung ein PDF mit lesbarer Textebene verwenden.
2. Nach der Dateiauswahl öffnet sich direkt **Varianten vergleichen**. SchaltBase zeigt die errechneten Aufbauten und weist auf unsichere Zuordnungen, ausgelassene Positionen und Seiten ohne verwertbare Angaben hin. Ein neuer Entwurf startet mit einem Suchbereich von 3’000 × 2’200 mm und 20 % Gerätereserve.
3. Unter **Geräte prüfen** nach Betriebsmittelkennzeichen (BMK), Typ oder Hinweis suchen. Mit **Nur offene Punkte** die Auswahl eingrenzen. PDF-Seitennummern führen zur Fundstelle im Original. Bei Bedarf Kennzeichen, Typ, Strom, Polzahl, Neutralleiter, Sicherungsgrösse und übergeordnetes Zähler-BMK korrigieren. Zusätzliche Geräte lassen sich manuell ergänzen. **Geprüft** bestätigt eine Zuordnung nach Sichtkontrolle.
4. Bemessungsstrom der Verteilung und reale maximale Einbaumasse eingeben. **Varianten neu berechnen** zeigt die Auswirkungen. Bei der Schrankvariante folgt die Schrankausstattung. Eine Variante erst nach Prüfung übernehmen.
5. Im Projekt kann man den Aufbau verschieben, bearbeiten und erneut vergleichen. Die PDF-Geräteliste bleibt an dieser Verteilung gespeichert. Die Legende verweist auf die PDF-Seite. Eine leere Verteilung lässt sich nach dem Einlesen per **Rückgängig** wiederherstellen.

## Fachliche Grenzen

- Ein passender Aufbau bezieht sich auf die eingeplanten Geräte und die vorgegebenen Masse. Die Zuordnung ist ein Entwurf für die Fachprüfung. SchaltBase kann zusätzliche Positionen übersehen oder einen ungeeigneten Gerätetyp vorschlagen. Abmessungen der konkreten Fabrikate, Anschlussraum, Verdrahtung, Schutzkonzept, Reserven und Anforderungen des EW vor der Fertigung abgleichen.
- Ein BMK wird pro Verteilung nur einmal eingeplant. Wiederholungen kommen auch in Querverweisen und Kontaktplänen vor. Bei gleichen BMK in mehreren Anlagen die Schemablätter je Verteilung trennen.
- Seiten mit Dispo, Legenden und Listen werden anhand von Überschriften gefiltert. Der Import verknüpft Positionen und Beschriftungen im Blatt. Eine im Schaltplan eingebettete RSE-Legende bleibt berücksichtigt.
- Bei einem fehlenden Sicherungsstrom bleibt die Position offen. Den Bemessungsstrom der Gesamtanlage separat vorgeben. Die automatischen Einspeisblock-Vorlagen reichen bis 160 A. Bei grösseren Anlagen die Einspeisung separat planen.
- Geräte ohne passende Vorlage, etwa spezielle SPS-Baugruppen, Kompaktleistungsschalter oder Netzteile, brauchen eine manuelle Planung. Aus einem Bild ohne Text lässt sich keine Geräteliste ableiten. Für Scans zuerst eine Texterkennung durchführen und das Resultat kontrollieren.
- Der Import erstellt die Dispo und Gerätedaten. Eine vollständige Rekonstruktion der Strompfade, Verdrahtung oder Klemmenbelegung aus der PDF erfolgt nicht.

## Daten und Betrieb

Das PDF wird lokal im Browser über die mitgelieferte PDF.js-Version gelesen. Die Quelldatei bleibt auf dem Gerät. Erst bei der Übernahme werden Gerätedaten einschliesslich kurzer Fundstellen, Prüfhinweise und Aufbau im CAD-Projekt gespeichert. Das Schliessen der Vorschau verwirft die Änderungen. Pro Import gelten 40 MB, 600 Seiten, 350’000 Textelemente insgesamt, 30’000 je Seite und 500 verschiedene Kennzeichen. Grosse Gesamtprojekte nach Verteilung aufteilen.

Zur Inbetriebnahme mit Node.js 24 im Projektverzeichnis `npm ci --omit=dev` ausführen und den Node-Dienst neu starten. Die PDF.js-Module und ihre Worker werden im jeweiligen geschützten CAD- oder EW-Bereich ausgeliefert.

## Abgleich mit den Referenzplänen

Aus den drei für den Vergleich bereitgestellten Beständen wurden 1’176 unterschiedliche PDF-Dateien mit insgesamt 39’959 Seiten für eine erste Sichtung ausgewertet. Dabei hatten 2’623 Seiten keine auslesbaren Wörter. In 91 Dateien fanden sich mindestens drei gleiche Gerätekennzeichen auf mutmasslichen Schema- und Dispoblättern. Diese Auswahl bevorzugt Zeichnungen mit gut lesbarem Text und enthält auch verschiedene Planstände. Sie ist keine repräsentative Stichprobe aller Schaltanlagen.

Für den Vergleich wurden pro PDF die übereinstimmenden Kennzeichen beider Seitentypen gezählt, ohne Klemmenleisten. Der Import fand davon 3’214 von 3’239 als Kandidaten. Für rund 2’000 dieser Kandidaten liess sich eine vorläufige Gerätekategorie für die Dispo zuordnen. Ein identisches Kennzeichen bestätigt weder Gerätetyp noch Polzahl, Bemessungsstrom, Einbauraum oder Vollständigkeit. Querverweise und wiederholte Kennzeichen sind häufig. Speziell bei Automationsanlagen fehlen für zahlreiche Komponenten geeignete Aufbauvorlagen.

Bei einem separaten Test mit 23 ausgewählten Plänen aus den drei Beständen entstanden mit der vorhandenen Vorlagenbibliothek je ein bearbeitbarer Aufbau und eine erneut einlesbare Projektdatei. Der Abgleich prüfte die Verknüpfung der eingeplanten Positionen. Offene und ausgelassene Positionen bleiben im Vergleich ersichtlich. Für die automatisierten Tests im Repository dienen synthetische Texte und Koordinaten. Die privaten Originalpläne sind nicht enthalten.
