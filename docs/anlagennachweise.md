# Anlagennachweise in SchaltBase

## Ablauf

1. Unter **Firmenportal → Dokumente & Nummernkreise → Typennummer** kann die Firma die automatische Vergabe einschalten. Die Vorschau verbraucht keine Nummer. Bei Nummern mit Projektleitung muss beim Umwandeln eine passende Person gewählt werden.
2. Eine genehmigte Offerte in einen Auftrag umwandeln. Jede Anlage erhält drei offene Formulare und, sofern aktiviert, ihre eigene Typennummer. Nummernvergabe, Auftrag und Lagerbuchung werden gemeinsam gespeichert. Bestehende Aufträge erhalten beim ersten Bearbeiten leere Vorlagen, ohne nachträgliche Nummernvergabe.
3. Unter **Aufträge → Nachweise** nach offenen Unterlagen oder Mängeln filtern. Die Zahl beim Auftrag zählt die offenen Dokumente aller Anlagen. Ein Klick führt zu den einzelnen Anlagen. Die Suche berücksichtigt auch Anlagennamen und Typennummern.
4. Ein Formular öffnen. Die Anlagendaten gelten für die drei Dokumente dieser Anlage. Die Firmendaten und das Logo stammen aus dem bei der Auftragserstellung gespeicherten Firmenprofil. Ohne Typennummer eine Produkt-, Chargen- oder Seriennummer eintragen. Die Fachperson ergänzt Herstellungsdatum, Bemessungsdaten, Produktnorm mit Ausgabejahr und alle weiteren zutreffenden Anforderungen.
5. Im Stücknachweis die Prüfungen und die Messungen eintragen oder auf das externe Messprotokoll verweisen. Im Bauartnachweis je Prüfpunkt das für die Ausführung zulässige Verfahren und den konkreten Beleg erfassen. Entfallende Punkte begründen. Prüfberichte, Berechnungen und weitere Anlagen separat beilegen.
6. Mit **Speichern** bleiben auch Zwischenstände erhalten. **Was fehlt noch?** zeigt offene Angaben. Änderungen an verschiedenen Anlagen eines Auftrags verwenden dieselbe Auftragsrevision. Bei einem Konflikt die Eingaben sichern und den aktuellen Auftrag erneut öffnen.
7. Die Konformitätserklärung erfordert beide vollständig ausgefüllten Nachweise, die einschlägigen Rechtsvorschriften und die Angaben der unterzeichnenden Person. Falls keine abweichende Geschäftsadresse eingetragen ist, gilt die Herstelleradresse. Die Freigabe zur Unterschrift ist bewusst manuell. Eine Änderung der Nachweise hebt sie auf.
8. Optional unter **Firmenportal → Mein Konto → Meine Unterschrift** ein persönliches Bild hochladen. Die Firmenadministration kann unter **Firmendaten → Firmenstempel** einen gemeinsamen Stempel hinterlegen. Voraussetzung sind Schreibrechte für Aufträge. PNG, JPEG oder WebP bis 5 MB verwenden, das Motiv auf weissem oder transparentem Hintergrund eng zuschneiden, Vorschau prüfen und separat speichern.
9. Bei hinterlegter Unterschrift schlägt SchaltBase in einem leeren Personenfeld den Namen der angemeldeten Person vor. Mit **Speichern & unterschreiben** jedes vollständige Dokument einzeln bestätigen. SchaltBase setzt die persönliche Unterschrift und den vorhandenen Firmenstempel automatisch ein und protokolliert Person und Zeitpunkt. Eine fremde Unterschrift ist nicht auswählbar. Bei Supportzugriff bleiben die Vorlagen und das Unterschreiben gesperrt.
10. **Dieses Dokument** oder **Alle drei Dokumente** auswählen und als PDF herunterladen oder drucken. Die Ausgabe ist deutsch und für A4 ausgelegt. Fehlende Angaben werden als Entwurf gekennzeichnet. Alternativ von Hand unterschreiben. Die unterzeichnete Fassung zusammen mit den Belegen gemäss den geltenden Aufbewahrungspflichten archivieren.

### Scan für eine andere Person vorbereiten

1. Als Firmenadmin mit Schreibrechten für Aufträge **Firmenportal → Mitarbeitende → Mitarbeiter bearbeiten → Unterschrift** öffnen. Den Scan der betreffenden Person wählen, die Vorschau prüfen und **Zur Bestätigung hinterlegen** anklicken. Die Liste zeigt an, ob die Unterschrift fehlt, eine Bestätigung aussteht oder die Vorlage aktiv ist.
2. Die Person öffnet **Mein Konto → Meine Unterschrift** und bestätigt den Vorschlag oder lehnt ihn ab. Dafür und zum Unterzeichnen braucht sie Schreibrechte für Aufträge. Bei den Anlagennachweisen verlinkt ein Hinweis auf den offenen Vorschlag.
3. Der Firmenadmin kann einen offenen Vorschlag zurückziehen oder ersetzen. Er sieht nach dem Speichern den Status und kann die persönliche Vorlage der anderen Person weder abrufen noch zum Unterzeichnen verwenden. Eine bestehende Unterschrift bleibt aktiv, bis die Person das neue Bild bestätigt. Danach muss sie jedes Dokument weiterhin einzeln unterschreiben.

### Papierhintergrund und Zuschnitt

Bei neuen Bildern für Unterschriften und Firmenstempel erkennt SchaltBase im Browser helle Papierflächen und schneidet leere Ränder ab. Das Karomuster in der Vorschau zeigt transparente Bereiche und wird nicht gedruckt. Besonders bei blasser Tinte alle Linien prüfen. Falls nötig, **Papierhintergrund entfernen und Ränder zuschneiden** abwählen, um das Bild ohne diese Bearbeitung zu verwenden. Bei unsicherem Hintergrund bleibt die Bearbeitung aus. Erst beim Speichern wird die gewählte Version als PNG übertragen. Bereits gespeicherte Vorlagen können bei Bedarf neu hochgeladen werden.

### Unterschriften und Änderungen

Die Bilder sind auf dem fertigen Dokument sichtbar und können wie andere PDF-Inhalte kopiert werden. Eine eingefügte Bildunterschrift ist keine qualifizierte elektronische Signatur. Die Firma prüft vor dem Einsatz, welche Unterschriftsform erforderlich ist und wer für sie zeichnen darf.

Das Ersetzen oder Entfernen einer Vorlage ändert bereits unterschriebene Dokumente nicht. Änderungen am Inhalt eines Nachweises heben dessen Unterschrift und die Freigabe sowie eine vorhandene Unterschrift der Konformitätserklärung auf. Änderungen an den gemeinsamen Anlagendaten betreffen alle drei Dokumente. Die betroffenen Unterlagen vor der Änderung bei Bedarf exportieren. Nach dem Speichern müssen sie erneut geprüft und unterzeichnet werden.

Beim Serverstart werden die Tabellen für die Bildvorlagen und ihre Verwendung automatisch angelegt. Für den Upload und die Ausgabe unterschriebener Dokumente muss das bereits für die PDF-Erstellung verwendete Paket `@napi-rs/canvas` mit der passenden nativen Bibliothek installiert sein.

Mit Leserechten für Aufträge sind die Einsicht und die Ausgabe möglich. Schreibrechte sind zum Ändern und Freigeben erforderlich. Die fachliche Zeichnungsberechtigung muss der Betrieb selbst sicherstellen. Aufträge mit ausgefüllten Nachweisen oder erfassten Mängeln sind gegen das Verschieben in den Papierkorb geschützt.

## Fachliche Grundlage und Grenzen

Die eigenständig gestalteten SchaltBase-Arbeitshilfen orientieren sich an den Schweizer Formularen zur **SN EN IEC 61439-1:2021** und den bereitgestellten Musterunterlagen. Sie übernehmen keine früheren Prüfresultate, Personen, Unterschriften oder Firmenlogos. Für Bauart und Stückprüfung sind die Abschnitte 10 und 11 gegliedert. Bei den Angaben gilt die vom Hersteller verantwortete Ausführung.

- [Electrosuisse – Stücknachweis](https://www.electrosuisse.ch/de/download/en-61439-stuecknachweis/) und [Bauartnachweis](https://www.electrosuisse.ch/de/download/en-61439-bauartnachweis/), jeweils Formular zur Ausgabe 2021.
- [IEC 61439-1](https://webstore.iec.ch/en/publication/32338) und [IEC 61439-2](https://webstore.iec.ch/en/publication/30043) zur Abgrenzung der allgemeinen Regeln und der Anforderungen an Energie-Schaltgerätekombinationen.
- [NEV, SR 734.26, insbesondere Art. 8](https://www.fedlex.admin.ch/eli/cc/2016/17/de), [ESTI zur Marktüberwachung](https://www.esti.admin.ch/de/themen/elektrische-erzeugnisse-uebersicht/marktueberwachung) und gegebenenfalls [VEMV, SR 734.5](https://www.droit-bilingue.ch/de-fr/7/73/734.5-1-4.html).

Teil 1 ist mit dem zutreffenden Produktteil anzuwenden. Je nach Verwendung kommen etwa Teil 2, 3 oder 5 in Betracht. Massgebend sind die im Einzelfall gültigen vollständigen Normtexte, Ergänzungen und Rechtsvorschriften. Die Fachperson prüft insbesondere die Eignung eines Systemnachweises, notwendige Zusatzprüfungen und die Zulässigkeit des gewählten Messverfahrens. Die Software kontrolliert die Vollständigkeit der Eingaben. Sie beurteilt keine Messwerte, ersetzt keine fachliche Prüfung und stellt keine Zertifizierung durch Electrosuisse dar.
