# Schema zeichnen mit Abgängen und Firmenvorlagen

## Abgänge aus Text

Auf einem Schemablatt unter **Zeichnen → Abgänge** eine Zeile pro Abgang eingeben. Eine mit Kommas getrennte Liste funktioniert ebenfalls. Die Schreibweise der Abgangnamen bleibt erhalten.

```text
LS C13 1PN Licht Zimmer
FI/LS C16 1PN Steckdose Küche
LS B10 1P+N L3 Licht Korridor
FI/LS C16 3PN 30mA Steckdose Werkstatt
LS C16 3PN Lüftung
```

Die Vorschau zeigt die Zeichnung, die Pfade, die Phasen und die Kabelvorschläge jedes Blatts. Mit den Pfeilen durch die Blätter blättern. **Einfügen** übernimmt die ganze Liste. **Rückgängig** entfernt sie mit einem Schritt, einschliesslich der neu angelegten Blätter und Verweise. Bei einem ungültigen Eintrag bleibt die Zeichnung unverändert.

| Eingabe | Bedeutung |
| --- | --- |
| `LS C13 1PN Licht Zimmer` | Einphasiger Leitungsschutzschalter, Charakteristik C, 13 A |
| `FILS C16 1PN L2 Steckdose Küche` | FI/LS auf L2, 16 A, Vorgabe 30 mA |
| `FI/LS C16 3P+N 30mA Werkstatt` | Dreiphasiger FI/LS mit Neutralleiter |
| `Zähler 25A Wohnung` | Zählervorlage mit 25, 40, 63 oder 80 A |
| `NHS 63A UV Werkstatt` | NHS-Vorlage mit 25, 40 oder 63 A |

SchaltBase verwendet die vorhandenen Schema-Makros. Schutzgeräte werden über die vorhandenen CAD-Katalogdaten geprüft. Die Herstellerwahl bleibt offen. Einphasige Abgänge folgen je Liste der Reihenfolge L1, L2, L3. Eine Phase nach der Polzahl setzt die Reihenfolge an dieser Stelle fort. Beispielsweise folgt auf ein vorgegebenes L2 automatisch L3.

### Zähler und zugehörige Abgänge

Auf einem normalen Schemablatt mit Sammelschienen **Zeichnen → Abgänge** öffnen. Mit **Zählerbeispiel** lässt sich diese Liste zum Ausprobieren einsetzen.

```text
Zähler 25A Wohnung 1 Pfad 2
+ FI/LS C13 1PN L2 Keller
Zähler 40A Allgemein Pfad 5
+ LS C13 1PN Licht Gang Pfad 1
+ FI/LS C16 1PN Steckdose Pfad 4
+ LS C16 3PN Lüftung Pfad 7
```

Eine Zeile mit `+` gehört zum unmittelbar vorangehenden Zähler. Die nächste Zeile ohne `+` beginnt einen neuen, unabhängigen Eintrag. Auch `Zählerabgang` und `Zaehler` sind möglich. Ohne Zusatzzeilen bleibt es beim Zähler mit regulärem Abgang.

- **Wohnung 1** liegt auf Pfad 2. Der einzelne FI/LS 1PN wird direkt hinter dem Zähler auf dem rechten Nachbarpfad 3 angeschlossen. Die Kurzform `+ Keller L2` verwendet FI/LS C13 1PN mit 30 mA auf L2. Ohne Phasenangabe beginnt die Folge je Zähler bei L1.
- **Allgemein** liegt auf Pfad 5. Mehrere Abgänge oder ein einzelner anderer Gerätetyp erhalten ein eigenes Folgeblatt. L1, L2, L3 und N sind über vier Verweise mit dem Zähler verbunden. Die Pfade 1, 4 und 7 gelten auf dem Folgeblatt.

`Pfad 0` bis `Pfad 9` sind optional. Bei zu wenig Platz für den gewünschten Pfad zeigt die Vorschau den betroffenen Eintrag an. Die Pfadangabe entfernen, um automatisch einen freien Platz suchen zu lassen. Vor dem Einfügen alle Blätter der Vorschau prüfen.

### Fachliche Prüfung

Die Aufteilung ist eine Zeichenhilfe. Die Phasenfolge berücksichtigt keine Lasten. Strom, Fehlerstrom, Selektivität, Leiterquerschnitte, Anschlussbedingungen und Betriebsmittel sind für die konkrete Anlage zu prüfen. Für besondere Ausführungen steht die manuelle Makroauswahl zur Verfügung.

## Platzierung auf dem Blatt

| Ausgangslage | Bevorzugte Pfade |
| --- | --- |
| Normales Blatt mit vier Abgängen | 1, 3, 5, 7 |
| Drei Abgänge, etwa bei einer Liste mit Zähler oder NHS | 1, 4, 7 |
| Einspeisung links mit eigener Sammelschiene | 2, 5, 8 mit Platz für die Einspeisung |

Unter **Aufteilung pro Blatt** lässt sich die Obergrenze auf drei oder vier setzen. Auf einem Blatt mit Einspeisung sind höchstens drei weitere Abgänge vorgesehen. Die Automatik lässt belegte Bereiche aus und setzt die Liste auf einem neuen Schemablatt fort. Die vier Leiter werden über Blattverweise weitergeführt. Eine bereits vorhandene Fortsetzung bleibt hinter den neuen Blättern erhalten.

### Einzelne Makros

Unter **Vorlagen** das Schema-Makro wählen und einen freien Pfad anklicken. Bei aktivem Auto-Anschluss rastet auch ein mit der Maus eingesetztes Makro an den gezeichneten Schienen ein. Bei der Erkennung werden die vier Leiter der bekannten Einspeisevorlagen und die Lage ihrer tatsächlichen Linien geprüft. Eine gedrehte oder unvollständige Zeichnung braucht eine manuelle Prüfung. Für abweichende Höhen bereits platzierter Makros gibt es **Bearbeiten → Vorlagen ausrichten**.

## Firmenvorlagen

1. Auf dem Schemablatt die gewünschten Geräte und Verbindungen markieren oder das gesamte Blatt verwenden.
2. Unter **Vorlagen → Firmenvorlagen** die Quelle wählen, einen Namen vergeben und speichern.
3. Die Vorlage im gleichen Betrieb öffnen. Ein ganzes Blatt wird als neues Blatt eingefügt. Eine Auswahl lässt sich an der ursprünglichen Position, auf einem anderen freien Pfad oder auf einem neuen Blatt einsetzen.

Übernommen werden die Zeichnung, ihre eingetragenen Texte und interne Verbindungen. Vor dem Speichern auf projektspezifische Texte achten. Der Projektkopf und Verweise auf andere Blätter werden weggelassen. Eingesetzte Exemplare bleiben unabhängig von der gespeicherten Vorlage bearbeitbar. Löschen einer Vorlage verändert die bereits erstellten Projekte nicht.

Im Serverbetrieb gelten die bestehenden CAD-Rechte und die Trennung nach Firma. Lesen erlaubt die Vorschau. Schreiben erlaubt Speichern, Einfügen und Löschen. Im lokalen Betrieb werden Vorlagen im jeweiligen Browser gespeichert.

## Grundlage des Zeichenrasters

Die 64 Vorlagen-PDFs enthielten 59 unterschiedliche Dateien. Alle 23 PDFs des aktuellen Projektordners kamen auch im Vorlagenordner vor. Identische Dateien wurden für die Häufigkeiten einmal gezählt. Für eine vergleichbare Stichprobe wurden Blätter mit drei oder vier klar getrennten Kabelangaben und ebenso vielen eindeutigen Schutzgerätepfaden ausgewählt. Auf 108 solchen Vorlagenblättern kam die Folge 1, 3, 5, 7 insgesamt 38-mal und die Folge 1, 4, 7 insgesamt 28-mal vor.

Für den Vergleich mit der älteren Projektsammlung wurden 1’134 PDF-Dateien maschinell nach den gleichen Merkmalen durchsucht. Von den 858 vergleichbaren Blättern zeigten 435 das Raster 1, 4, 7, weitere 275 das Raster 2, 4, 6 und 100 das Raster 2, 5, 8. Die drei Raster halten Platz für unterschiedliche Einspeisungen und Zusatzeinrichtungen frei.

Die Zeichnungen wurden zusätzlich an Beispielen für Licht, Steckdosen, Messungen und Grobverteilungen visuell verglichen. Zwei grosse Projekt-PDFs waren nur als Text auswertbar. Sie und die ergänzenden Visio-Zeichnungen zählen nicht zur Pfadstatistik.

Das Raster ist eine Voreinstellung für SchaltBase. Die Stichprobe dient der grafischen Anordnung. Bildseiten ohne auslesbare Beschriftungen und Sonderzeichnungen gingen nicht in die Häufigkeiten ein. Die Auswertung legt keine elektrotechnischen Auslegungswerte fest.
