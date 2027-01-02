# Firmenportal: Test und Serverbetrieb

Diese Erweiterung ergänzt die vorhandenen Werkzeuge um eine echte Anmeldung und eine gemeinsame, nach Betrieben getrennte SQLite-Datenbank. Der Code bleibt in GitHub. Passwörter, Sitzungen, Logos, Projekte und die Datenbank gehören **nicht** ins Repository.

## Erster Test

Node.js 24 und npm werden benötigt. Führe im Projektordner folgende Befehle aus.

```sh
npm ci --omit=dev
npm run admin:init
npm start
```

`npm run admin:init` legt interaktiv dein persönliches Entwicklerkonto an. Es gibt kein voreingestelltes Passwort. Öffne danach `http://127.0.0.1:4173`. Die öffentliche SchaltBase-Startseite zeigt automatisch laufende, stumme Produktbeispiele für Schema mit Makros, eigenständige Dispo, Schema → Dispo und Offerten. Weitere Beispiele zeigen Schienenrechner, EW-Unterlagen, Aufbauabstände, Drahtfarben, technische Tabellen und Wärmeberechnung. Es sind animierte Beispieloberflächen mit Zeichnungen aus dem CAD-Werkzeug, keine Bildschirmaufnahmen. Die CAD-Bilder lassen sich mit `node tools/build-home-demos.mjs` aus öffentlichen Beispieldaten neu erzeugen. Die Demos verwenden keine Kundendaten oder Schreibzugriffe. Sie pausieren ausserhalb des sichtbaren Bereichs und in ausgeblendeten Tabs; bei reduzierter Bewegung ist Autoplay ausgeschaltet. Globale und einzelne Pausentasten sowie eine Schritt-/Zeitleistensteuerung bleiben verfügbar. Die vier Hauptanwendungen werden automatisch nacheinander gezeigt, bis eine manuell gewählt wird. App-Name und Icon sind unabhängig von den Firmenangaben auf Dokumenten. Oben über «Anmelden» anmelden; danach öffnet sich das bekannte Werkzeug-Dashboard. Das Entwicklerkonto hat einen eigenen, getrennten Arbeitsbereich mit Vollzugriff. Unter «Lizenzen & Berechtigungen» einen Betrieb samt Firmenkürzel, Paket, Laufzeit und Benutzerplätzen anlegen, dann «Betrieb öffnen → Benutzer anlegen» verwenden. Beim Anlegen und Zurücksetzen eines Benutzers wählt der Plattformbetreiber zwischen «Selbst festlegen» (Startpasswort mit 8–256 Zeichen) und «Zufällig erzeugen» (43 Zeichen). Das Startpasswort wird einmal angezeigt und kann kopiert werden. Beim ersten Login muss der Benutzer es durch ein eigenes Passwort mit 12–256 Zeichen ersetzen; bis dahin bleiben Dashboard, Werkzeuge und Firmen-APIs gesperrt. Nach der Änderung meldet er sich mit dem neuen Passwort erneut an. Nur der Plattformbetreiber legt Benutzer an oder setzt Startpasswörter zurück.

Alternativ in GitHub unter **Code → Codespaces → Create codespace** öffnen. Die beiliegende Devcontainer-Konfiguration stellt Node 24 und Port 4173 bereit. Der Server startet dort automatisch. Nur einmal `npm run admin:init` ausführen und dann den weitergeleiteten Port öffnen. Die gemeinsame Nutzung mit Mitarbeitern ist in [GITHUB-TESTPHASE.md](GITHUB-TESTPHASE.md) beschrieben. Die öffentliche HTTPS-Adresse wird aus den Codespaces-Umgebungsvariablen ermittelt. Den Port für den eigenen Test **privat** lassen. Ein Codespace ist eine Testumgebung, kein dauerhafter Kundenserver. Vor dem Löschen eine Datenbanksicherung herunterladen.

GitHub Pages kann weiterhin die bisherige lokale Einzelplatzversion anzeigen. Ein Merge aktiviert dort **kein** Login und keine Datenbank. `login.html` weist auf die fehlende Servereinrichtung hin. GitHub Pages unterstützt kein Node-Backend und ist nicht als Hosting für kommerzielles SaaS vorgesehen. Für den Kundenbetrieb wird die gesamte Anwendung über den Backend-Server ausgeliefert.

## Rollen, Pakete und Daten

| Rolle | Rechte |
| --- | --- |
| Entwickler | Betriebe, Benutzer, Pakete, Laufzeiten und Änderungen verwalten; eigener Arbeitsbereich mit allen Werkzeugen; Firmenwerkzeuge nur nach ausdrücklicher Supportfreigabe öffnen |
| Firmenadministrator | Logo/Adresse und Werkzeugrechte der eigenen Mitarbeitenden verwalten; Administratorrollen bestimmt der Entwickler |
| Projektleiter | Individuell freigegebene Werkzeuge verwenden und optional für die Nummernvergabe ausgewählt werden |
| Mitarbeiter | Werkzeuge gemäss Paket und persönlicher Freigabe verwenden |

Das Kontomenü unten links zeigt Name und Betrieb beziehungsweise «Entwickler». Firmenadministratoren öffnen dort Firmeneinstellungen und Mitarbeitende. Für alle Betriebe gilt derselbe Zugang über `/login.html`.

Pro Werkzeug sind **kein Zugriff**, **Lesen** oder **Lesen und bearbeiten** möglich. Lesen verhindert das Speichern und Löschen am Server; die bestehenden Zeichenoberflächen können weiterhin lokale Änderungen und Exporte erlauben. Lizenz und Rechte werden bei jedem Serverzugriff geprüft. Werkstattwerkzeuge sind einzeln freigebbar; die drei technischen Tabellen teilen eine Seite, deren Navigation nur freigegebene Tabellen anzeigt. Die Seite wird serverseitig nur bei mindestens einer Tabellenfreigabe ausgeliefert. Diese fachlichen Referenztabellen sind keine getrennten vertraulichen Datensätze. Ältere pauschale Werkstattrechte bleiben kompatibel. Abgelaufene/gesperrte Betriebe können ihre Projekte nicht öffnen; die Daten werden nicht gelöscht. Firmenadministratoren können weiterhin ihre Stammdaten und Benutzer sehen. Der Entwickler behält die Verwaltungsrechte für Benutzer und Lizenzverlängerungen. Werkzeugdaten benötigen eine gültige Supportfreigabe; gesperrte oder abgelaufene Betriebe können keine neue Freigabe erteilen.

Die internen Abomodelle Basis, Planung und Komplett bleiben erhalten. Für neue Abschlüsse gibt es zusätzlich die [öffentlichen Pakete](#pakete-und-preise). Die Laufzeit gilt einschliesslich Enddatum in Schweizer Zeit. Benutzerplätze zählen aktive Firmenbenutzer. Unter «Alle Benutzer» oder im geöffneten Betrieb kann der Entwickler «Benutzer entfernen» wählen. Nach der Bestätigung endet der Zugang samt aller Sitzungen sofort und der Platz ist wieder frei. Offerten, Projekte, Vorlagen und Uploads bleiben beim Betrieb. Entfernte Konten verschwinden aus den Listen; der Anmeldename kann für ein neues Konto wiederverwendet werden. Entwicklerkonten und der letzte aktive Firmenadministrator sind geschützt. Ein anderer Firmenadministrator muss zuerst festgelegt werden. Deaktivieren bleibt als reversible Alternative verfügbar und gibt ebenfalls einen Platz frei. Preise, Bestellstrecke, Zahlungen und automatische Verlängerungen sind noch nicht angebunden; Pakete und Laufzeiten werden manuell verwaltet.

CAD-Projekte, Offerten, eigene Artikel, Regierapporte und Wärmeprojekte/Vorlagen werden im Serverbetrieb je Betrieb gespeichert. Versionsprüfungen verhindern stilles Überschreiben gleichzeitiger Änderungen. Die Offertenliste wird aktuell als gemeinsamer Datensatz gespeichert: Bei gleichzeitiger Bearbeitung erscheint ein Konflikt statt eines Datenverlusts. Pro Betrieb gelten vorerst 500 MB, pro Anfrage 64 MB. Die Entwicklungsversion verwendet eine einzelne Node-Instanz mit SQLite.

Bestehende Browserprojekte werden nicht automatisch einem neuen Betrieb zugeordnet. Vorhandene Export-/Importfunktionen können zur bewussten Übernahme verwendet werden. Im Serverbetrieb gibt es keinen automatischen Rückfall auf den alten lokalen Projektspeicher. Browsercache und Offline-Serviceworker werden für diese Betriebsart deaktiviert.

Firmendaten gelten für alle Benutzer des Betriebs. Neue Betriebe starten ohne Logo und Absender. Schema-/Dispositionsrahmen und Offerten übernehmen die hinterlegten Daten; leere Felder bleiben leer. Importierte freie Texte und eigene Excel-/PDF-Vorlagen werden nicht pauschal umgeschrieben. Für kundenspezifische Wärmeberechnungsformulare die passende eigene Excel-Vorlage hinterlegen. Interne Importkennungen und ursprüngliche Quelldaten bleiben aus Kompatibilitätsgründen bestehen; sie sind kein sichtbarer Herstelleraufdruck.

## Projektleiter und Nummernkreise

1. Unter **Mitarbeitende → Mitarbeiter bearbeiten → Rechte bearbeiten** die Rolle **Projektleiter** auswählen. Kostenstelle und Projektleiternummer sind freiwillig und dürfen unabhängig voneinander bis zu 64 Zeichen lang sein. Beide beginnen mit einem Buchstaben oder einer Ziffer. Dazwischen sind auch Leerzeichen, Punkte, Bindestriche, Unterstriche, Pluszeichen und Schrägstriche möglich. Führende Nullen bleiben erhalten. Die Rechte je Werkzeug vergibt der Firmenadministrator separat.
2. Unter **Dokumente & Nummernkreise → Auftrag** die Variante **Kostenstelle + Projektleiter** wählen. Für das Beispiel das Präfix `AU-`, den Bindestrich als Trennzeichen, drei Laufziffern, Startwert `0` und **Ohne Jahr** wählen. Projektleiter für die Vorschau wechseln und dann **Vorlagen speichern**. Die Vorschau zeigt bis zu drei zuletzt vergebene und drei freie Nummern, ohne eine Nummer zu reservieren.
3. Beim Umwandeln einer genehmigten Offerte den Projektleiter bestätigen oder wechseln. Wer selbst als aktiver Projektleiter mit den erforderlichen Nummern angemeldet ist, ist vorausgewählt. Der Abbruch des Auswahldialogs verbraucht keine Nummer. Neue Kunden und Regierapporte mit betrieblicher Nummerierung erhalten ihre Nummer beim ersten Speichern. Beim direkten Unterschreiben wird der gültige Entwurf vor der Unterschrift gespeichert. Bereits vergebene Nummern bleiben reserviert.

| Kostenstelle | Projektleiternummer | Erster Auftrag | Zweiter Auftrag |
| --- | --- | --- | --- |
| 0100 | 100 | `AU-0100-100000` | `AU-0100-100001` |
| 0100 | 101 | `AU-0100-101000` | `AU-0100-101001` |
| 0200 | 100 | `AU-0200-100000` | `AU-0200-100001` |
| 07 | 00012345 | `AU-07-00012345000` | `AU-07-00012345001` |
| ZH-0042 | PL-MK | `AU-ZH-0042-PL-MK000` | `AU-ZH-0042-PL-MK001` |

Die Beispielwerte sind frei wählbar. Das Feld **Stellen der Laufnummer** betrifft nur die letzten Ziffern. Die Schreibweise der Kennungen bleibt im Dokument erhalten. Ein Wechsel zwischen Gross- und Kleinschreibung setzt den Zähler nicht zurück. Würden zwei verschiedene Kombinationen im gewählten Format gleich aussehen, verlangt SchaltBase eine andere Kennung oder ein anderes Trennzeichen.

Jeder Betrieb konfiguriert Offerten, Aufträge, Regierapporte und Kundennummern separat. Die bisherigen Einstellungen gelten weiter. Bei Rapporten und Kunden ist die laufende Nummerierung zunächst aus. Die Zuordnung eines Rapports zu einem Auftrag bleibt freiwillig.

- **Firmenweit** führt einen gemeinsamen Zähler pro Dokumenttyp. **Projektleiternummer** setzt eine firmenweit eindeutige Nummer voraus. **Kostenstelle + Projektleiter** erlaubt dieselbe Nummer in verschiedenen Kostenstellen. Der Zähler gehört zur jeweiligen Zahlenkombination und bleibt bei einem Personalwechsel erhalten.
- Der Startwert gilt für neue Nummernkreise. Bei drei Laufziffern endet ein Projektleiter-Nummernkreis nach `999`. Für weitere Nummern die Stellenzahl erhöhen. Bei eingeblendeter Jahreszahl ist der jährliche Neustart zum 1. Januar nach Schweizer Zeit wählbar.
- **Laufnummer der Offerte übernehmen** ersetzt den eigenen Auftragszähler durch die Laufnummer der jeweiligen Offerte. Das Auftragsformat und der gewählte Projektleiter gelten weiterhin. Bei einer Kollision oder einer unklaren alten Laufnummer bricht die Umwandlung ab. Bereits gespeicherte Dokumente behalten ihre Nummer.

### Änderungshinweise in den Werkzeugen

Unter **Firmendaten → Änderungshinweise** stellt die Firmenadministration die Dauer ein und speichert die Firmendaten. Voreingestellt sind zwei Wochen. Zur Auswahl stehen eine Anzahl Tage, eine Anzahl Wochen oder «Immer». Beim nächsten Öffnen gilt diese Einstellung für alle berechtigten Mitarbeitenden des Betriebs. Der Zeitraum beginnt für jeden Eintrag mit dem Speichern und gilt unabhängig davon, wer den Hinweis bereits gesehen hat.

Oben im geöffneten Dokument stehen Name, Datum und Uhrzeit in Schweizer Zeit. **Änderungen ansehen** zeigt den Verlauf für diesen Eintrag. Die jüngste Änderung erscheint zuerst. Pro Speichervorgang werden bis zu 40 Unterschiede mit einer Angabe zu weiteren Änderungen zusammengefasst. Bei grossen Katalogimporten wird die Artikelanzahl protokolliert. Bei vertraulichen Feldern wie Notizen, Kontaktdaten und Unterschriften erscheint nur die Bezeichnung. Der Verlauf dient der Nachvollziehbarkeit und ermöglicht keine Wiederherstellung.

- Offerten werden einzeln verglichen. Eine unveränderte Offerte erhält keinen Hinweis, wenn jemand eine andere Offerte bearbeitet. Auch Wechsel in der Projektleitung sind sichtbar.
- In Schema & Dispo werden Verteilung, Blatt und Bauteil genannt, soweit vorhanden. Der reine Wechsel der Verteilung und das Nachladen von Symboldetails erzeugen keinen Eintrag.
- Bei der Werkstatt zählt die gespeicherte Firmenvorlage. Beispiele sind die Strombelastbarkeit einer Kupferschiene, die Abzüge einer Schienenregel und Dokumente im EW-Ordner. Eingaben im lokalen Rechner sind keine Änderungen an der Vorlage. Litzen und Hager Uniway haben derzeit feste Referenzwerte.
- Im Lager und in der Planung gibt es zusätzlich eine Übersicht. Benutzer mit «Nur eigene Einsätze» sehen nur Hinweise zu aktuell zugewiesenen Buchungen. Persönliche Filter und Ansichten werden nicht protokolliert.

Das Protokoll startet mit dem Update. Für ältere Speicherstände sind keine zuverlässigen Einzelvergleiche vorhanden. Abgelaufene Hinweise werden ausgeblendet und bleiben gespeichert. Eine längere Anzeigedauer kann sie wieder sichtbar machen. Die Daten sind in der Sicherung und im betriebsspezifischen Export enthalten. Der Server legt die Tabellen beim ersten Start automatisch an.

### Projektleitung im Alltag

- In **Offerten** und **Aufträge** beginnt die Liste für Personen mit aktiver Projektleiternummer bei **Meine**. **Alle** zeigt auch unzugeordnete Einträge. Ein Direktlink öffnet ein berechtigtes Dokument unabhängig vom Filter. Die Auswahl einschliesslich Kostenstelle wird je Firma, Benutzer und Werkzeug auf dem Server gespeichert. Die Textsuche und Datumsfelder gelten für die aktuelle Ansicht.
- Ohne aktive Projektleiternummern im Betrieb entfallen die Filter. Die Werkzeugrechte bestimmen wie bisher den Zugang. Bei firmenweiten Nummern bleibt die Zuordnung freiwillig.
- Zur Übergabe im Dokument die **Projektleitung** wechseln und **Zuordnung speichern** wählen. Schreibrechte im Werkzeug sind erforderlich. Die Nummer, der ursprüngliche Zähler und die Offertenkopie im Auftrag bleiben erhalten. Alte Dokumente ohne Zuordnung finden sich unter **Alle** oder **Ohne aktive Projektleitung**.
- **Mitarbeitende → Stellvertretung** hinterlegt je Projektleiter einen Zeitraum einschliesslich beider Tage nach Schweizer Zeit. Eine Vertretung sieht unter **Meine** zusätzlich die betreffenden Projekte. Berechtigungen bleiben unverändert. Wer die Liste bereits geöffnet hatte, lädt sie neu.
- Bei knappen Nummernkreisen warnt die Nummernvorschau und die Seite **Mitarbeitende**. Vor dem Sperren oder Umteilen des letzten geeigneten Projektleiters erscheint ein Hinweis. Bei einem Austritt kann der Administrator den Zugang sofort sperren. Für neue Nummern muss er anschliessend einen Ersatz einrichten oder den Nummernkreis umstellen.

### Änderungsprotokoll

Die Suche berücksichtigt alle gespeicherten Einträge, die du sehen darfst. Gib einen Namen, Anmeldenamen, eine Aktion oder ein Ziel ein. Du kannst Begriffe wie `Müller Berechtigungen` kombinieren. Damit findest du auch Änderungen am Konto von Müller. Um nur Aktionen zu sehen, die diese Person selbst ausgeführt hat, wähle sie unter **Ausgeführt von**.

Die neuesten Treffer stehen oben. **Weitere anzeigen** lädt jeweils bis zu 50 ältere Treffer nach. **Zurücksetzen** entfernt die Suche und alle Filter.

Firmenadministratoren sehen die Verwaltungsaktionen ihres Betriebs und Ereignisse aus den für sie freigegebenen Werkzeugen. Der Plattformbetreiber kann zusätzlich nach Betrieb filtern und technische Angaben unter **Details** aufklappen. Die Suche gewährt keinen zusätzlichen Zugriff auf Firmendokumente.

### Schema und Dispo

Der Editor öffnet die Seitenübersicht mit Vorschauen. Am PC blendet ein zweiter Klick auf den aktiven Bereich die Bibliothek aus. Das Symbol rechts der Blatttitel schaltet die Eigenschaften um. Die Lineale beziehen sich beim Schema auf das Papier, bei der Disposition auf den Massstab des Schaltschranks. Die Lupe oder **Ctrl + K** sucht Blätter und verfügbare Befehle. Mit den Pfeiltasten auswählen und mit Enter öffnen. Auf kleineren Geräten öffnen die Schaltflächen oberhalb des Blatts die Seitenleisten.

**Update auf Infomaniak** – Vor dem Update die SQLite-Datenbank sichern, den zusammengeführten Stand von GitHub holen und die Node.js-Anwendung neu starten. Beim Start ergänzt SchaltBase die Spalten für die neue Rolle und die Tabellen für Zähler und vergebene Nummern automatisch. Bestehende Benutzer behalten ihre Berechtigungen.

## Supportzugriff auf einen Betrieb

«Betrieb öffnen» öffnet die Verwaltung und gibt keinen Zugriff auf die Werkzeugdaten. Oben kann der Entwickler «Supportzugriff anfordern» wählen und eine angemeldete Person des Betriebs auswählen. Sie erhält ein Live-Popup und kann den zeitlich begrenzten Zugriff auf alle Werkzeuge ausdrücklich bewilligen oder ablehnen. Auch ein ausgewählter Mitarbeiter mit eingeschränkten Rechten kann die ganze Firmenplattform für den Support freigeben; seine eigenen Rechte bleiben unverändert. Nach Zustimmung öffnet der Entwickler die Firmenplattform. Ein sichtbarer Hinweis zeigt den aktiven Zugriff und erlaubt dessen Beendigung bzw. Widerruf. Details zu Umfang, Laufzeit, Protokollierung und Prüfung stehen in [Supportfreigabe](qa/support-access-2026-11-24.md).

## Werkstattvorlagen pro Firma

Unter dem Kontomenü → **Werkstattvorlagen** stehen Schienenregeln, Drahtfarben, EW-Unterlagen und Aufbauabstände zur Verfügung. Jeder Benutzer mit dem Schreibrecht für das jeweilige Werkzeug kann dessen Firmenvorlage bearbeiten, speichern und zurücksetzen – auch mit der Rolle Mitarbeiter. Für EW und Aufbauabstände umfasst dies die Verwaltung eigener Dateien. Leserechte erlauben das Verwenden der gemeinsamen Vorgaben, aber keine Änderungen. Benutzerverwaltung und Firmendaten bleiben den dafür zuständigen Rollen vorbehalten.

- **Schienenregeln:** Pro Verteilungstiefe eine eigene Liste mit Bezeichnung, Reihenfolge, Bezugsmasse (Breite/Höhe/Tiefe) und Abzug in mm. Der bisherige Standard und bestehende Firmenlisten gelten ausschliesslich für **165 mm**. Unter «Weitere Tiefe» z. B. **110 mm** eingeben und «Tiefe hinzufügen» wählen; optional die aktuell ausgewählte Liste als Ausgangspunkt kopieren. Die Schienen bearbeiten und **Firmenvorlage speichern**. Alle berechtigten Mitarbeitenden erhalten diese Tiefenlisten beim nächsten Öffnen/Neuladen. Der Rechner zeigt nur die Liste zur exakt eingegebenen Tiefe. Ohne passende Vorlage bleiben Berechnung, Druck und CSV gesperrt, statt unpassende Standardabzüge anzuwenden. Stückzahlen bleiben pro Tiefenliste persönlich im Browser, getrennt nach Betrieb und Benutzer. Die Rahmenmasse sind ebenfalls persönliche Eingaben. Bestehende persönliche Stückzahlen werden nur der bisherigen 165-mm-Liste zugeordnet. Maximal 50 Tiefen (1–2000 mm) und 100 Schienen pro Tiefe. Mindestens eine Tiefe mit einer Schiene bleibt erforderlich. Es findet keine automatische Übernahme fremder alter Browserdaten statt.
- **Drahtfarben:** Kategorien, Anwendungen, Querschnitte/Kabel, Leiter und Farbbezeichnungen bearbeiten.
- **EW-Unterlagen** erlauben eigene Ordner, Hinweise und PDF-Dateien. Die Übersicht und der PDF-Leser erinnern an die Prüfung beim zuständigen Elektrizitätswerk. Die abgelegten Fassungen werden nicht automatisch aktualisiert.
- **Aufbauabstände** starten bei neu angelegten Betrieben leer. Über «Firmenvorlage bearbeiten» einen Ordner hinzufügen, benennen, Bilder oder PDFs auswählen und die Firmenvorlage speichern. PNG, JPEG und WebP lassen sich vergrössern. PDFs öffnen separat. Bereits bestehende Betriebe behalten ihre bisherigen Standardordner oder ihre eigene Vorlage.

Der gemeinsame Standard gilt für alle übrigen Werkstattvorlagen. Erst «Firmenvorlage speichern» legt eine eigene Kopie des betreffenden Bereichs an. Eine gespeicherte Firmenvorlage bleibt unabhängig von späteren Standardänderungen. «Auf Standard zurücksetzen» aktiviert wieder den jeweiligen Standard. Bei den Aufbauabständen ist dieser für neu angelegte Betriebe leer. Die anderen Bereiche und Firmen werden dadurch nicht verändert. Geöffnete Werkzeuge müssen neu geladen werden, um Änderungen zu übernehmen. Gleichzeitige Änderungen werden durch Versionsprüfungen geschützt; bei einem Konflikt bleiben die Eingaben im Editor erhalten.

Uploads werden sofort im Betriebsspeicher abgelegt; die Zuordnung zu einem Ordner wird mit der Vorlage gespeichert. Unter «Eigene Dateien verwalten» lassen sich bereits hochgeladene Dateien wiederverwenden oder nach dem Entfernen aller gespeicherten Verweise löschen. Ein Zurücksetzen der Vorlage löscht keine Uploads. Maximal 10 MB pro Datei und 250 eigene Dateien pro Werkzeug. Die vorläufige Grenze von 500 MB pro Betrieb umfasst Projekte, Vorlagen und Werkstattdateien gemeinsam; sie ist ein App-Limit und keine Aussage zum Speicherangebot eines Hosters.

Die Tabellen `workshop_templates` und `workshop_files` werden beim Serverstart ergänzend angelegt (Datenbankschema 2). Eigene Dateien sind als BLOBs in SQLite gespeichert und werden durch `npm run db:backup` mitgesichert. Dateizugriffe prüfen Betrieb, Benutzer, Werkzeugrecht und Lizenz. Dateilinks sind an den aktuellen Benutzer gebunden; Mitarbeitende öffnen die Unterlagen über ihr Werkzeug. Die Standarddateien bleiben im Repository, firmenspezifische Dateien und Vorlagen ausschliesslich in der privaten Datenbank. Auf GitHub Pages ohne Backend bleiben die Standardwerkzeuge verfügbar, ohne Firmenbearbeitung.

## Firmenkürzel und bestehende Zugänge

Der Plattformbetreiber legt unter **Betriebe & Lizenzen** ein eindeutiges Kürzel aus 2 bis 10 Buchstaben (a–z) oder Ziffern fest. SchaltBase schlägt beim Anlegen ein Kürzel aus dem Betriebsnamen vor. Eine spätere Umbenennung des Betriebs lässt das Kürzel unverändert. Das firmenunabhängige Entwicklerkonto behält seinen Zugang.

1. Vor der Aktualisierung die Datenbank sichern. Beim Serverstart ergänzt SchaltBase die Datenbankstruktur. Bestehende Firmen behalten bis zur bestätigten Umstellung ihre bisherigen Anmeldenamen.
2. Pro bestehendem Betrieb **Firmenkürzel festlegen** wählen. Die Vorschau enthält auch deaktivierte Konten. Den Namen rechts neben dem Kürzel bei Bedarf korrigieren und die neuen Anmeldenamen den Mitarbeitenden mitteilen.
3. Die Liste bestätigen und speichern. Jede Änderung gilt für den ganzen Betrieb in einem Schritt. Bei einem Konflikt die Vorschau neu laden und prüfen. Geänderte Konten werden auf allen Geräten abgemeldet und verwenden ab sofort den neuen Namen mit ihrem bisherigen Passwort. Benutzer-ID, Rollen, Rechte, Arbeitspläne und Projekte bleiben erhalten.
4. Für neue Konten unter **Benutzer anlegen** Vorname und Nachname eingeben. Eine Mailadresse ist entbehrlich. Bei SchaltBase Demo entstehen beispielsweise `sbd.vorname.nachname` und bei Namensgleichheit `sbd.vorname.nachname2`. Der Betreiber kann den persönlichen Teil später unter **Mitarbeiter bearbeiten → Anmeldename ändern** korrigieren. Das Firmenkürzel lässt sich unter **Betrieb bearbeiten** mit der gleichen Vorschau ändern.

SchaltBase prüft die Eindeutigkeit ohne Beachtung der Gross- und Kleinschreibung. Ein vollständiger Anmeldename hat höchstens 64 Zeichen. Die bestehende SQLite-Spalte `users.email` speichert den Anmeldenamen. Ehemalige Mailadressen bleiben als Kontaktangabe in `users.contact_email` erhalten. Die API gibt `login`, `username` und gegebenenfalls `email` getrennt zurück. Das Entfernen eines Kontos löscht auch die Kontaktangabe.

### Werkzeugrechte beim Anlegen eines Kontos

Unter **Benutzer anlegen → Werkzeugrechte** stehen die Werkzeuge des gewählten Pakets zur Verfügung. Für neue Mitarbeitende ist zunächst **Kein Zugriff** ausgewählt. Wähle **Lesen** oder **Bearbeiten** für alle Werkzeuge oder für eine Gruppe. Klappe **Werkstatt** oder **Büro** auf, um einzelne Werkzeuge anders einzustellen. Für den persönlichen Einsatzplan gibt es **Nur eigene**.

**Rechte übernehmen von** kopiert die eingestellten Werkzeugrechte einer aktiven Person im selben Betrieb. Die Rolle, automatische Administratorrechte, Projektleiterdaten und Anmeldedaten bleiben getrennt. Du kannst die Auswahl vor dem Speichern ändern. Wechselst du im Formular den Betrieb, wird die Auswahl zurückgesetzt.

Für bestehende Konten bleibt die Einzelvergabe unter **Mitarbeiter bearbeiten → Rechte bearbeiten** bestehen.

### Pakete und Preise

Unter **Abomodelle** legen Entwickler die öffentlichen Pakete fest. Namen, enthaltene Module, Grundpreis, Einzelpreise, Plätze, Gruppengrösse, Zuschlag und Rabatt lassen sich bearbeiten. Die Vorschau berechnet einen Monats- und einen Jahresbetrag für die eingegebene Benutzerzahl. **Preise veröffentlichen** speichert die Auswahl für die Homepage und für neue Abschlüsse. Die bisherigen internen Abomodelle stehen getrennt darunter. Änderungen an diesen internen Modellen wirken wie bisher auf deren zugeordnete Betriebe.

| Startwerte für sechs aktive Konten | Module | CHF im Monat | CHF bei Jahresvorauszahlung |
| --- | --- | ---: | ---: |
| Werkstatt | Werkstatt und EW, Einsatz-, Liefer- und Fahrzeugplanung, Lager | 49 | 529.20 |
| Büro | Offerten, Aufträge, Kundenstamm, Regierapporte, Lager | 59 | 637.20 |
| Büro + CAD | Büro mit Schema und Dispo | 89 | 961.20 |
| Komplett | Alle Module | 119 | 1’285.20 |
| Individuell | Frei wählbare Module ab einem Modul | 9 plus Module | 10 % Rabatt auf die Jahressumme |

Die Preise verstehen sich pro Betrieb exkl. MWST. Offerten und Aufträge bilden ein Lizenzmodul. Die Rechte pro Werkzeug bleiben getrennt. Die Planung lässt auch freie Einsätze ohne Auftragsmodul zu. Der Kundenstamm ist in den dazu berechtigten Modulen enthalten. Die Homepage empfiehlt bei einer individuellen Auswahl das günstigste Paket, das alle gewünschten Module abdeckt. **Offerte anfragen** öffnet einen E-Mail-Entwurf. Freischaltung, Prüfung der Vorauszahlung, Vergabe eines Testzugangs und Rechnungsstellung erfolgen manuell.

Jedes aktive Firmenkonto einschliesslich Admin- und Lesekonten zählt. Temporäre Personen ohne Konto sowie deaktivierte Konten belegen keinen Platz. Pro angefangene Gruppe von drei zusätzlichen Plätzen kommen anfänglich CHF 12 pro Monat hinzu. Für 20 Konten ergibt das fünf Gruppen und insgesamt 21 Plätze. Bei jährlicher Vorauszahlung werden 10 % auf den gesamten Jahresbetrag einschliesslich aller Zusatzplätze abgezogen. Gerundet wird erst der Rabatt auf den Gesamtbetrag in Rappen. Der angezeigte Monatswert bei jährlicher Zahlung dient dem Vergleich.

Im Dialog **Betrieb & Lizenz** unter **Betriebe & Lizenzen** Paket, benötigte Plätze, Zahlungsweise und Laufzeit prüfen. Eine jährliche Zahlungsweise bestimmt die Preisberechnung. Die Freischaltung richtet sich wie bisher nach dem Anfangs- und Enddatum. Beim Speichern prüft der Server die Preisversion und berechnet die Konditionen selbst. Die Tabellen `prices` und `subscriptions` werden beim Start ergänzt. Die gewählten Konditionen und Module des Betriebs bleiben bei einer späteren Preisänderung erhalten. Für einen Wechsel das neue Paket im Betrieb ausdrücklich auswählen.

#### Orientierung für die Startpreise

Die Zahlen sind ein Vorschlag für SchaltBase. Die Angebote der anderen Anbieter unterscheiden sich im Funktionsumfang und in der Abrechnung. Die folgenden Preise wurden am 22. Dezember 2026 auf den jeweiligen Anbieterseiten abgerufen.

- [codeto plan](https://www.codeto.ch/preise) zeigt CHF 40 für bis zu zehn, CHF 75 bis zwanzig und CHF 120 bis dreissig verwaltete Mitarbeitende pro Monat bei quartalsweiser Zahlung. Die Erweiterung von SchaltBase liegt bei CHF 4 pro zusätzlichem Platz in Dreiergruppen. Der Einstieg für die Werkstatt umfasst zusätzlich unter anderem Lager und technische Werkzeuge.
- [bexio](https://www.bexio.com/de-CH/pakete-preise) führt Basic regulär für CHF 45 monatlich mit einem Benutzer und Optima für CHF 79 mit fünf Benutzern und Lagerverwaltung. Bei jährlicher Zahlung liegen die monatlichen Vergleichspreise bei CHF 35 und CHF 69. [Angebote und Aufträge](https://www.bexio.com/de-CH/verkaufsprozess-ausgabenmanagement) sind auch dort Teil der Software. SchaltBase verbindet die Büroarbeit mit der Werkstatt und dem Schaltschrankbau.
- Auf der [Produktseite für TinLine Schema](https://tinline.ch/tinline-schema/) und in der [Lizenzverwaltung](https://tinline.ch/lizenzverwaltung/) war kein öffentlicher Preis ersichtlich. Der SchaltBase-Vorschlag für CAD allein ergibt mit Grundpreis CHF 38 pro Monat oder CHF 410.40 pro Jahr bei Vorauszahlung.

### Eine aktive Anmeldung pro Benutzer

Erst nach erfolgreicher Passwortprüfung ersetzt eine Anmeldung die bisherige Sitzung einschliesslich gespeicherter Anmeldungen. Mehrere Tabs im selben Browserprofil verwenden dieselbe Sitzung. Ein anderes Profil oder ein anderer Browser zählt wie ein neues Gerät. Beim Update bleibt pro Konto die zuletzt genutzte Sitzung bestehen.

Der Server lehnt Zugriffe der früheren Sitzung sofort ab. Geöffnete Seiten prüfen die Sitzung bei Rückkehr in den Tab und alle 20 Sekunden im sichtbaren Tab mit Verbindung zum Server. Diese Prüfung verlängert die Laufzeit nicht. Steht in Schema & Dispo noch die Bestätigung eines Speichervorgangs aus, kann beim Sitzungsende eine lokale JSON-Projektkopie gesichert und später als Kopie importiert werden.

Im geöffneten Betrieb können Firmenadmins und Entwickler unter **Mitarbeitende → Mitarbeiter bearbeiten → Sitzung beenden** ein angemeldetes Teammitglied abmelden. Dabei bleiben Konto, Lizenzplatz und Daten erhalten. Die nächste erfolgreiche Anmeldung ist weiterhin möglich.

### Angemeldet bleiben

Das Häkchen ist standardmässig aus. Eine normale Anmeldung verwendet ein Sitzungscookie und endet nach 30 Minuten Inaktivität oder spätestens nach 8 Stunden. Manche Browser stellen Sitzungscookies beim erneuten Öffnen wieder her. An einem gemeinsam genutzten Gerät deshalb immer **Abmelden** wählen.

Auf persönlichen Geräten speichert **Angemeldet bleiben** die Anmeldung ab dem Login für höchstens 30 Tage im selben Browserprofil. Die Nutzung verlängert diese Frist nicht. Beim Startpasswort gilt der reguläre Passwortwechsel. Das Häkchen kann bei der anschliessenden Anmeldung mit dem eigenen Passwort gesetzt werden. Eine Supportfreigabe bleibt zeitlich begrenzt und endet auch bei gespeicherter Anmeldung nach 30 Minuten Inaktivität.

**Abmelden** beendet die aktuelle Sitzung. Passwortänderung, Passwortzurücksetzung, Änderung des Anmeldenamens und Deaktivierung beenden alle Sitzungen des betroffenen Kontos. Die Datenbank verknüpft `remembered_sessions` über den Sitzungshash mit `sessions`. Backups mit bereinigten Sitzungen enthalten auch keine gespeicherten Anmeldungen.

## Aktualisierung der Benutzerverwaltung

Die Migration auf Schema 3 ergänzt `users.deleted_at`. Bestehende Konten und Daten bleiben erhalten; `admin:init` muss nicht erneut ausgeführt werden. Vor dem Update eine Datenbanksicherung erstellen. Beim Entfernen eines Kontos werden Anmeldename, Name, Passwort-Hash und Berechtigungen verworfen. Nur eine deaktivierte Referenz mit interner ID, Betrieb und Zeitangaben bleibt erhalten, damit Fremdschlüssel für Projekte, Vorlagen und Uploads gültig bleiben. Diese Referenz kann weder angemeldet noch über die API reaktiviert werden. Die Entfernung wird ohne Passwort im Änderungsprotokoll festgehalten.

## Später auf einen Server umziehen

Repository auschecken, Node 24 installieren, einen privaten beschreibbaren Datenordner anlegen und einen HTTPS-Reverse-Proxy vorschalten. Beispielwerte:

```sh
export NODE_ENV=production
export HOST=127.0.0.1
export PORT=4173
export APP_ORIGIN=https://portal.example.ch
export DATABASE_PATH=/srv/firmenportal-data/platform.sqlite
npm ci --omit=dev
npm start
```

Die Umgebungsvariablen in der Prozessverwaltung des Servers hinterlegen; eine `.env` wird nicht automatisch eingelesen. Der spätere eigene Proxy muss den öffentlichen `Host` unverändert weitergeben, mindestens 64 MB Request-Grösse erlauben und HTTPS terminieren. Node bleibt auf Loopback. `APP_ORIGIN` enthält nur Schema und Host, ohne abschliessenden Schrägstrich. Nur in einem anhand der GitHub-Umgebung erkannten Codespace wird zusätzlich dessen Loopback-Tunnel akzeptiert: interner Host mit passendem Port, exakt passender `X-Forwarded-Host` und `X-Forwarded-Proto: https`. Fremde Hosts, Proxyketten und entfernte Clients werden abgewiesen. Mit einer Prozessverwaltung starten; keine SQLite-Datei über mehrere Serverinstanzen oder ein Netzwerk-Dateisystem teilen. Bei späterem horizontalem Ausbau kann die Datenzugriffsschicht auf PostgreSQL umgestellt werden.

### Offerten und Auftragsbestätigungen als E-Mail-Entwurf

Wähle in der Offerte unter «Kalkulation & Export» oder beim Auftrag neben «PDF herunterladen» die Aktion **E-Mail-Entwurf mit PDF**. Der Browser erstellt eine `.eml`-Datei mit Adresse, Betreff, Nachricht und dem PDF in der gewählten Preisanzeige. Öffne die Datei aus den Downloads in Outlook, prüfe das Absenderkonto und klicke dort auf «Senden». SchaltBase verschickt keine E-Mails.

Die Adresse stammt aus dem Dokument. Bei der Auswahl im Kundenstamm hat die Kontaktperson Vorrang, danach folgt die Firmenadresse. Fehlt die Adresse, öffnet sich das Eingabefenster. Über den Stift kannst du die Nachricht vor dem Download bearbeiten und das PDF prüfen. Änderungen im Fenster gelten nur für diesen Entwurf.

Das Mailprogramm muss `X-Unsent: 1` unterstützen, um die Datei als bearbeitbaren Entwurf zu öffnen. Das Verhalten hängt von Programm und Version ab. Falls du die Datei nur lesen kannst, öffne beim Stift «Falls sich die .eml-Datei nicht bearbeiten lässt». Lade das PDF herunter und wähle «Mailprogramm öffnen». Dieser Link übernimmt Empfänger, Betreff und Nachricht. Hänge das PDF in diesem Fall selbst an.

Für Entwürfe ist das Schreibrecht am jeweiligen Werkzeug erforderlich. Im Supportzugriff sind Entwürfe gesperrt. Der Server erzeugt nur das PDF (maximal 10 MB). Die Nachricht wird im Browser zusammengestellt. SchaltBase erfasst keinen Versandstatus für Entwürfe.

Nach dem Update im Projektordner `npm ci --omit=dev --include=optional` ausführen und die Node-Anwendung bei Infomaniak neu starten. Damit werden der PDF-Renderer, die plattformspezifischen Pakete und Open Sans installiert. Die Datenbank bleibt unverändert. Es sind keine Mailzugangsdaten erforderlich. Falls für die frühere Versandfunktion `SCHALTBASE_SMTP_ACCOUNTS` hinterlegt wurde, kann die Variable aus der Prozesskonfiguration entfernt werden.

### Sicherungen und Datenübergabe

Für SSH-Kommandos und die Node-Anwendung dieselbe Datenbank über `DATABASE_PATH` verwenden. Ohne diese Variable gilt `runtime/platform.sqlite` unter dem Projektverzeichnis. Eine im Infomaniak Manager gesetzte Variable gilt möglicherweise nur für die Anwendung. Vor einem Update zuerst den Pfad vergleichen.

**Automatische Sicherung** wird über die Umgebungsvariable `SCHALTBASE_BACKUP_DIR` in der Node-Anwendung aktiviert. Als Wert einen eigenen absoluten, beschreibbaren Ordner ausserhalb der Website wählen, der nur für den Betreiber lesbar ist. Nach dem Neustart prüft die Anwendung beim Start und danach halbstündlich, ob die Tagessicherung für das Schweizer Datum vorliegt. Bei gestoppter Node-Anwendung erfolgt keine Sicherung. Der Zielordner muss lokale Dateiverknüpfungen (Hardlinks) unterstützen. Der Dienst behält 14 geprüfte Sicherungen mit dem Namen `schaltbase-daily-JJJJ-MM-TT.sqlite`. Manuelle Kopien anders benennen. Ein separates externes Backup beim Hoster schützt zusätzlich vor einem Ausfall des Servers.

Jede Tagessicherung wird in einer eigenen Datei erstellt und auf Datenbankintegrität sowie gültige Referenzen geprüft. Sie enthält keine aktiven Anmeldesitzungen. Das Startprotokoll meldet Fehler. Nach der ersten Sicherung und nach Updates eine Testwiederherstellung starten. Der Test verwendet eine temporäre Kopie einschliesslich der beim Start ausgeführten Datenbankmigrationen. Die laufende Datenbank wird dabei nicht ersetzt.

```sh
npm run db:check -- /privater/pfad/schaltbase-daily-2026-12-20.sqlite
```

**Export eines Betriebs** führt der Betreiber über die SSH-Konsole mit der internen Betriebs-ID aus. Der Zielordner darf nicht öffentlich erreichbar sein. Ohne Zielangabe wird ein neuer Unterordner in `runtime/exports` erstellt. Das Verzeichnis enthält ein Inhaltsverzeichnis mit Anzahlen, die Firmendaten, Mitarbeitende, Datensätze, Vorlagen, Nummernkreise, Zuordnungen, den aktiven Katalog und die Werkstattdateien. JSONL enthält einen JSON-Datensatz pro Zeile. Das Paket enthält Personendaten. Passwörter, Sitzungen und laufende Katalogimporte sind ausgeschlossen. Nur an eine berechtigte Person übergeben. Ein Betriebs-Export ist für die Datenübergabe vorgesehen. Für eine vollständige Wiederherstellung die SQLite-Sicherung verwenden.

```sh
npm run company:export -- BETRIEBS_ID /privater/pfad/exporte
```

**Manuelle Sicherungen** nutzen die SQLite-Backup-API. Anschliessend läuft eine Testwiederherstellung.

```sh
npm run db:backup
# oder einen privaten Zielpfad ausserhalb des Repositories angeben:
npm run db:backup -- /srv/backup/portal-2026-11-19.sqlite
```

Die erzeugte Sicherung geschützt aufbewahren: Sie enthält Kundendaten und Passwort-Hashes. Zum Umzug den Zielserver stoppen, die Sicherung als `DATABASE_PATH` einsetzen (Rechte 0600), bestehende Sitzungen löschen und den Server starten. Keine unvollständige Kopie einer laufenden WAL-Datenbank verwenden. Wiederherstellung und regelmässige Sicherungen vor echtem Kundenbetrieb einrichten.

Passwörter werden mit scrypt gespeichert; Sitzungen verwenden HttpOnly-/SameSite-Cookies und bei HTTPS das Secure-Attribut. Schreibzugriffe prüfen Origin und CSRF, die Datenzugriffe den Betrieb und das aktuelle Benutzerkonto. Ein Startpasswortwechsel ist Pflicht. Kein öffentliches Registrieren und kein automatischer E-Mail-Versand. Zwei-Faktor-Anmeldung, E-Mail-Wiederherstellung und Zahlungsanbieter sind noch nicht Bestandteil dieser Testversion. Vor bezahltem Produktivbetrieb sind ein Sicherheitsreview und der konkrete Hosting-/Backupbetrieb erforderlich.

## Prüfungen und Quellen

`npm test` führt bestehende Werkzeugtests sowie neue Tests für Mandantentrennung, Lizenz-/Rollenprüfung, Sitzungen, Versionskonflikte, Firmenbranding und binäre Excel-Daten aus.

- [GitHub Pages: Limits und SaaS](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
- [Codespaces: Umgebungsvariablen](https://docs.github.com/en/codespaces/developing-in-a-codespace/default-environment-variables-for-your-codespace)
- [Codespaces: Portfreigaben](https://docs.github.com/en/codespaces/developing-in-a-codespace/forwarding-ports-in-your-codespace)
- [Node 24: SQLite-Backup](https://nodejs.org/docs/latest-v24.x/api/sqlite.html#sqlitebackupsourceDb-path-options)

## Regierapporte und Update auf Schema 4

Unter **Büro → Regierapporte** werden Kunde/Adresse, Kontaktperson, Einsatzort, Auftrag, Datum, Mitarbeiter, Tätigkeiten mit Stunden, Material mit Artikelnummer/Menge/Einheit, Kilometer, Fahrzeit, Spesen und offene Arbeiten erfasst. Entwürfe lassen sich gemeinsam bearbeiten und entfernen. Jeder Rapport ist ein eigener Datensatz; parallele Änderungen werden über Revisionen abgefangen.

Die neue Berechtigung **Regierapporte** wird separat vergeben. **Lesen** erlaubt Öffnen und Drucken/PDF; **Lesen und bearbeiten** erlaubt Entwürfe, Kundenunterschriften, Kopien und den Abrechnungsstatus. Die Daten bleiben in der bestehenden privaten SQLite-Datenbank je Firma, einschliesslich der Unterschrift. Sie sind Bestandteil der vorhandenen Datenbanksicherung.

Der Kunde zeichnet mit Finger, Stift oder Maus. Nach dem Speichern bleiben Inhalt, Unterschrift, Firmenkopf und der vom Server gesetzte Zeitpunkt erhalten. Unterschriebene Rapporte können nicht überschrieben oder gelöscht werden; der Status darf zwischen «Unterschrieben» und «Abgerechnet» wechseln. Für Korrekturen wird eine neue, nicht unterschriebene Kopie angelegt. Die erfasste Bildschirmunterschrift ist eine Kundenbestätigung; es wird keine qualifizierte elektronische Signatur behauptet. «Drucken / PDF» verwendet den Druckdialog des Browsers; dort «Als PDF speichern» wählen.

Beim ersten Start nach dem Update ergänzt Schema 4 das Modul `reports` einmalig in den Standardpaketen `basis`, `planung`, `komplett`. Individuelle Pakete bleiben unverändert. Bestehende Benutzer erhalten **keine automatischen Rapportrechte**; diese muss der Entwickler oder Firmenadministrator vergeben. Individuelle Pakete können vom Entwickler um Regierapporte erweitert werden. Die Datenbank wird nicht neu angelegt, `admin:init` ist nicht nötig.

## Öffentliche Produktseiten und Arbeitsplatz

Die Homepage hat ein Menü «Werkzeuge» mit zwölf öffentlich erreichbaren Detailseiten unter `/produkte/`. Schema und Disposition werden getrennt vorgestellt; die gemeinsame Anwendung bleibt unter `cad.html`. Jede Seite enthält Funktionen, einen schrittweisen Ablauf und eine pausierbare Beispielvorführung. Die Vorführungen sind illustrative Beispiele; technische Referenzwerte werden dadurch nicht ergänzt oder verändert.

Das Dashboard bietet eine Werkzeugsuche und zeigt nur freigegebene Werkzeuge. Leere Gruppen werden sowohl dort als auch in der Seitenleiste ausgeblendet. Die aktualisierten Oberflächen gestalten die Navigation, Karten und Eingabeflächen neu; CAD-Zeichenflächen und fachliche Berechnungen bleiben unverändert.

Die statischen Detailseiten können mit `node tools/build-product-pages.mjs`, das Dashboard mit `node tools/build-dashboard.mjs` aus dem Repository-Hauptverzeichnis neu erzeugt werden.

### Heute wichtig

Auf dem Dashboard zeigt **Heute wichtig** über den Favoriten offene Hinweise und persönliche Aufgaben. Gib eine Aufgabe ein und drücke die Eingabetaste oder klicke auf **+**. Mit dem Kalendersymbol kannst du ein Fälligkeitsdatum setzen. Aufgaben ohne Datum bleiben sichtbar, bis du sie abhakst. Zukünftige Aufgaben findest du unter **Später**. Am Fälligkeitstag erscheinen sie automatisch in der offenen Liste. Unter **Erledigt** kannst du ein Häkchen wieder entfernen. Mit dem Stift kannst du Text und Datum bearbeiten oder eine Aufgabe löschen.

SchaltBase speichert Aufgaben für dein Benutzerkonto im jeweiligen Betrieb. Andere Benutzer sehen sie im Dashboard nicht. Bei einem Supportzugriff ist der Bereich ausgeblendet.

Die **automatischen Hinweise** fassen pro offenem oder laufendem Auftrag fehlendes Kunden- und Lagermaterial, offene Nachweise, Mängel, ausstehende Unterschriften und fällige oder überfällige Lieferungen zusammen. Ein Klick auf einen Hinweis öffnet die entsprechende Stelle im Auftrag. Sobald der Grund behoben ist, verschwindet der Hinweis beim nächsten Abgleich. Dafür brauchst du Leserechte für die Aufträge. Bestehende Hinweise aus Einsatzplanung, bexio und Demo-Verwaltung erscheinen je nach Berechtigung ebenfalls hier.

Das sichtbare Dashboard prüft Aufgaben und Aufträge jede Minute sowie bei der Rückkehr zum Browserfenster. Die Fälligkeit richtet sich nach Schweizer Zeit. **Aktualisieren** lädt alle Hinweise und Aufgaben sofort neu.

## Einsatzplanung

Unter **Büro → Einsatzplanung** zeigen Mitarbeiterplan, Lieferplan und Fahrzeuge dieselben Buchungen aus drei Blickwinkeln. Beim ersten Start nach dem Update ergänzt die Datenbankversion 7 einmalig das Modul im Paket **Komplett**. Eigene Pakete bleiben unverändert. Im Entwicklerportal lassen sich auch andere Pakete um das Modul erweitern.

- Firmenadministratoren dürfen bei aktivem Modul planen. Für die übrigen Konten unter **Mitarbeitende → Mitarbeiter bearbeiten → Rechte bearbeiten** die Einsatzplanung freigeben. Standardmässig haben sie keinen Zugriff.
- **Nur eigene Einsätze lesen** zeigt nur die der verknüpften Person zugeteilten Einsätze und Ferien. Der Server beschränkt schon die Antwort auf diese Person. Ohne Verknüpfung bleibt der Plan leer. Einsatznotizen und Einsatzorte sind für die eingeteilten Personen sichtbar, auch bei Gruppenterminen. Keine sensiblen Angaben wie Krankheitsgründe eintragen.
- Mit **Teamplan lesen** ist der gesamte Plan des Betriebs einschliesslich Namen, Einsatzorten, Notizen und Abwesenheiten sichtbar. Verknüpfte Personen starten bei ihren eigenen Einsätzen und können mit **Meine Einsätze** zwischen der persönlichen Ansicht und der Teamansicht wechseln. Bei gebuchten Aufträgen sehen Planleser die Auftragsnummer und den Projektnamen.
- Mit **Lesen und bearbeiten** lassen sich Personen, Kontoverknüpfungen, Einsätze, Gruppen, Lieferstatus und Fahrzeuge verwalten. Die Zugriffsrechte der Benutzerkonten vergibt die Firmenverwaltung.
- Mit zusätzlichem Leserecht für **Aufträge** erscheinen im Teamplan auch Liefertermine, denen noch niemand zugeteilt ist. Die Auftragsauswahl steht beim Planen zur Verfügung. Preise, Offertpositionen und interne Auftragsnotizen sind kein Bestandteil der Planung.
- Das Lieferdatum lässt sich mit Schreibrecht für **Aufträge** direkt bei der verknüpften Lieferung ändern. Änderungen im Auftrag verschieben diesen Einsatz samt Team und Uhrzeit. Entfernen des Lieferdatums oder Stornieren des Auftrags blendet ihn aus. Die Zuteilung erscheint wieder, sobald der Auftrag erneut ein gültiges Lieferdatum hat und nicht storniert ist. **Zuteilung entfernen** belässt das Lieferdatum im Auftrag. Weitere eigenständige Einsätze behalten ihre eigenen Termine.

### Mitarbeitende verknüpfen und filtern

Unter **Team verwalten → Firmenbenutzer übernehmen** die gewünschten aktiven Konten auswählen. **Alle sichtbaren auswählen** bezieht sich auf die aktuelle Suche. Die Übernahme erstellt weder Logins noch neue Rechte. Bereits erfasste Personen direkt beim Namen öffnen und das passende **Benutzerkonto** auswählen. Damit werden auch bisherige Buchungen dieser Person im persönlichen Plan sichtbar. Ein Konto kann jeweils nur einer Person im Betrieb zugeordnet sein. Vor einer neuen Verknüpfung unbedingt prüfen, ob die bisherigen Einsätze zu diesem Konto gehören.

Aushilfen lassen sich über **Ohne Benutzerkonto** mit Namen und Farbe erfassen. Die optionale Funktion oder Abteilung erscheint im Mitarbeiterplan direkt unter dem Namen. Solche Einträge belegen keinen Benutzerplatz. Für jedes aktive Login gilt die im Betrieb eingestellte Anzahl Benutzerplätze, auch bei reinem Leserecht.

Mit **Alle Mitarbeitenden** in der Wochenansicht die gewünschten Personen auswählen. Über **Auswahl leeren** und die Suche nach Name oder Abteilung lässt sich beispielsweise das ganze Montageteam markieren. **Auswahl speichern** merkt sich die Liste für das eigene Benutzerkonto und den Betrieb, auch auf anderen Geräten. **Alle Mitarbeitenden** im Dialog setzt die Auswahl zurück und schliesst künftige Teammitglieder ein. Die Wochenkapazität bezieht sich auf die angezeigten Personen. Die Auswahl hat keinen Einfluss auf die verfügbaren Personen im Buchungsformular oder auf den Lieferplan. Persönliche Leserechte bleiben in beiden Ansichten auf die eigenen Einsätze beschränkt.

Den Griff rechts neben einer Person ziehen oder die Pfeile verwenden, um die Reihenfolge zu ändern. **Auswahl speichern** speichert sie auch bei reinem Teamleserecht für das eigene Konto. **Alphabetisch sortieren** stellt die Standardreihenfolge wieder her.

Über **Plan verwalten → Team verwalten** eine Person öffnen und bei Bedarf unter **Gruppen verwalten** Gruppen für den Betrieb anlegen. **Gruppe zuweisen** aktivieren und die Gruppe auswählen. Das Feld kann auch leer bleiben. Über **Alle Mitarbeitenden → Nach Gruppen anzeigen** entscheidet jeder selbst, ob der Plan gruppiert wird. SchaltBase merkt sich die eingeklappten Gruppen. Das Einklappen ändert die Stundenbilanz des ausgewählten Teams nicht.

Neben dem Datum zwischen **Woche**, **2 Wochen**, **4 Wochen** und **Monat** wechseln. Die Übersicht zeigt je Woche die geplanten und verfügbaren Stunden. Ein Klick auf einen Tag öffnet die zugehörige Arbeitswoche.

### Austritt und Wiedereinsatz

Unter **Team verwalten** die Person öffnen, **Austritt festlegen** markieren und den **letzten Arbeitstag** eintragen. Er zählt zur Arbeitszeit. Spätere Tage sind gesperrt und zählen bei der Wochenkapazität nicht mehr mit. Ab der Folgewoche verschwindet die Person aus dem Mitarbeiterplan. Frühere Wochen und Buchungen bleiben erhalten.

Spätere Einsätze lassen sich direkt im Hinweis öffnen und umteilen oder verkürzen. Bei Gruppen und Serien gilt die Änderung im Einsatzformular für die ganze Buchung. Erst nach der Korrektur den Austritt speichern. Verschiebt sich ein Liefertermin im Auftrag nachträglich auf einen Tag nach dem Austritt, wird die Person an diesem Tag nicht mehr zugeteilt. Bleibt niemand übrig, erscheint der Termin unter **Ohne Zuteilung**.

Um die Person wieder einzuplanen, in der Teamverwaltung den Haken bei **Austritt festlegen** entfernen und speichern. Den Zugang eines Firmenbenutzers separat in der Firmenverwaltung verwalten.

Bei der Übernahme werden zunächst 20 Farben verteilt, danach zusätzliche Farbtöne. Über **Eigene Farbe** lassen sich weitere Farben mit dem Farbwähler oder einem Code wie `#246CA8` festlegen. Die Farben des Teams stehen wieder zur Auswahl. Die Suche berücksichtigt auch Namen und Abteilungen. Im Einsatzformular bei grösseren Teams zeigt **Ausgewählt** die Anzahl der eingeteilten Personen. Antippen zeigt nur diese Personen, auch wenn sie über verschiedene Suchbegriffe hinzugefügt wurden. Ab zwölf aktiven Personen startet die Wochenansicht am grossen Bildschirm automatisch **Kompakt**. Eine abweichende Auswahl bleibt pro Benutzer und Browser gespeichert.

### Arbeitszeiten und Wochenkapazität

Unter **Arbeitszeiten** die Arbeitstage des Betriebs wählen, die Wochenstunden pro Person eintragen und **Gleichmässig verteilen** wählen. Beginn und unbezahlte Pause bleiben dabei pro Tag erhalten. Wer einzelne Zeiten verändert, sieht die neue Wochensumme sofort. Für einen Tag ohne Pause beide Pausenfelder leeren. Ohne gespeicherte Arbeitszeiten gilt die angezeigte Standardwoche von 40 Stunden, Montag bis Freitag von 07.30 bis 12.00 und von 13.00 bis 16.30 Uhr. Die Betriebszeiten gelten für alle Personen ohne eigenen Wochenplan. Änderungen berechnen auch bestehende Planungen neu.

Für Teilzeit oder abweichende Schichten unter **Team verwalten** die Person öffnen und **Eigene Arbeitszeiten** aktivieren. Bei 42 Betriebsstunden ergeben 80 Prozent insgesamt 33 Stunden und 36 Minuten. Die gewünschten Arbeitstage markieren. SchaltBase verteilt die Zeit minutengenau. Unter **Zeiten pro Tag anpassen** lassen sich Beginn, Pause und Ende für jeden Wochentag festlegen. Gespeichert werden die konkreten Zeiten. Das angezeigte Pensum berechnet sich im Verhältnis zur Betriebswoche. Den Haken entfernen, um die Betriebszeiten wieder zu übernehmen. Vor dem optionalen Eintrittsdatum und nach dem Austritt fallen keine Sollstunden an.

**Wochenkapazität** zeigt die Sollstunden der angezeigten Personen, abzüglich bestätigter Feiertage und Absenzen. Bei Überschneidungen wird jede ausgefallene Minute nur einmal abgezogen. Die verplanten Personenstunden werden davon abgezogen. Der Rest ist frei, ein Defizit erscheint rot. Auf die Leiste klicken, um die täglichen Werte pro Person zu prüfen. Ein überschrittenes Tageslimit bleibt auch bei freien Stunden im übrigen Team sichtbar. Die Berechnung berücksichtigt alle Einsätze der angezeigten Personen, auch wenn ein Suchbegriff oder ein Auftragsfilter einen Teil der Buchungen ausblendet.

Die Angaben dienen der Einsatzplanung. Zwei Personen mit je 42 Stunden ergeben 84 Planstunden. Ein Auftrag ohne Personalzuteilung beansprucht noch keine Stunden. Bei Buchungen mit Uhrzeit zählt die gebuchte Zeit abzüglich der überschneidenden unbezahlten Pause, auch wenn der Einsatz früher beginnt oder später endet. Bei ganztägigen Buchungen über mehrere Kalendertage zählen die normalen Arbeitstage. Ein einzeln oder als einziger Wochentag einer Serie gebuchter ganzer Ruhetag zählt mit dem durchschnittlichen Arbeitstag und wird als Überlastung sichtbar. Bei einer gemeinsamen Arbeitswoche bleiben persönliche freie Tage während der Betriebswoche in der Stundenrechnung frei. Für abweichende Einsätze Start und Ende angeben.

### Feiertage pro Betrieb

1. Unter **Feiertage** ein Jahr und einen Schweizer Kanton wählen. Wenn verfügbar, zusätzlich den Bezirk oder die Gemeinde auswählen. Eine eindeutig passende Gemeinde aus dem Firmenprofil wird vorgeschlagen.
2. **Feiertage suchen** lädt die Vorschläge für den gewählten Ort. Optionale Tage sind abgewählt. Halbe Tage werden zunächst als Nachmittag vorgeschlagen. Datum, Bezeichnung und Tagesabschnitt prüfen und bei Bedarf anpassen. Lokale Regelungen können abweichen. Weitere Tage lassen sich manuell ergänzen.
3. **Feiertage bestätigen** speichert nur die markierten Tage für den Betrieb. Jede Person im Plan erhält dieselben Feiertage, auch bei späterer Aufnahme ins Team. Ein erneutes Bestätigen ersetzt die Liste dieses Jahres. Bestehende Einzeltermine bleiben erhalten. Überschneidungen mit Arbeit werden angezeigt.

Die Daten stammen von der [OpenHolidays API](https://www.openholidaysapi.org/). Der Server fragt schweizweite Daten und Regionen über HTTPS bei `openholidaysapi.org` ab und hält die Antworten bis zu 24 Stunden im Speicher. Die Auswahl des Standorts erfolgt lokal. Es werden keine Firmenadressen, Personen oder Aufträge übermittelt. Bei fehlender Verbindung können Feiertage manuell gepflegt werden. Bestätigte Listen bleiben erhalten.

### Serien und mehrere Einsätze pro Tag

Unter **Tätigkeit** stehen **Aufbau**, **Verdrahtung**, **Prüfen**, **Lieferung** und **Lieferung & Montage** zur Verfügung. Das Feld **Bezeichnung** bleibt für eigene Angaben frei. Beide Lieferarten erscheinen im Lieferplan. Beim Wechsel zwischen ihnen bleibt ein verknüpfter Liefertermin mit dem Auftrag verbunden.

Für **Berufsschule** das Startdatum und die Lernenden wählen, **Wöchentlich an bestimmten Tagen** aktivieren, die gewünschten Wochentage markieren und **Bis Jahresende** oder ein eigenes Enddatum wählen. Schulferien und einzelne freie Tage über **Ausnahme hinzufügen** ausschliessen. Das Formular zeigt die Anzahl Termine und das erste Datum. **Ganze Feiertage auslassen** berücksichtigt auch nachträglich bestätigte ganze Feiertage. Halbe Feiertage bitte individuell prüfen.

Für einen gemeinsamen Auftrag die Mitarbeitenden und den Auftrag auswählen und **Ganze Arbeitswoche** anklicken. Die Auswahl übernimmt die Arbeitstage der betreffenden Woche. Serien sind mit ↻ markiert und werden als Ganzes im Formular geändert oder gelöscht. Das Ziehen an den Rändern gilt für Einzelbuchungen.

Für verschiedene Aufträge am selben Tag im Formular **Vormittag**, **Nachmittag** oder eigene Uhrzeiten wählen. Mit dem Plus in der belegten Tageszelle lässt sich der nächste Einsatz hinzufügen. Die beiden Abkürzungen übernehmen die Zeiten vor und nach der hinterlegten Pause. Ohne Pause die freie Zeiteingabe verwenden.

### Einsätze ändern und Ferien planen

Im Mitarbeiterplan eine freie Zelle antippen oder **Einsatz planen** wählen. Bei mehreren Tagen gilt die eingetragene Zeit an jedem Kalendertag, auch am Wochenende. Die Planung warnt vor Überschneidungen und erlaubt eine ausdrückliche Bestätigung. Wer das Lieferdatum direkt unter Aufträge verschiebt, sieht allfällige Konflikte anschliessend im Mitarbeiterplan. Auf kleinen Bildschirmen den Tag über die Wochentage oder den Monatskalender auswählen.

Den Balken in der Mitte ziehen, um den Einsatz tageweise zu verschieben. Am linken Rand lässt sich der Beginn, am rechten Rand das Ende verändern. Auf dem Handy am rechten Rand nach unten oder oben ziehen. Im Formular ändern **−** und **+** die Dauer um jeweils einen Tag. Bei gemeinsamer Projektarbeit, Ferien und Abwesenheiten lässt sich beim Ziehen die Änderung auf eine Person beschränken. In diesem Fall wird für sie ein separater Eintrag erstellt. Gruppentermine für Lieferungen, Montage und Umbau bleiben zusammen. Mit dem Lieferdatum im Auftrag verknüpfte Lieferungen dauern einen Tag und erfordern für eine Verschiebung zusätzlich Schreibrechte für Aufträge.

Zieht man den Einsatz zu einer anderen Person, stehen **Einsatz verschieben**, **Einsatz kopieren** und **Zum Einsatz hinzufügen** zur Wahl. Beim Hinzufügen bleibt der bisherige Termin bestehen. Eine kurze Projektwoche lässt sich mit ihren ausgewählten Tagen verschieben. Längere Serien und wiederkehrende Abwesenheiten im Formular ändern.

Für eine unabhängige Kopie einen Einsatz öffnen und **Kopieren** wählen oder beim Ziehen Strg bzw. Alt halten. Fahrzeug und Lieferstatus erneut auswählen. Für eine ganze Woche in der Wochenansicht über **Plan verwalten → Woche kopieren** einen Tag der Zielwoche wählen und die gewünschten Arbeiten markieren. Die Vorschau berücksichtigt sichtbare Personen und Projektarbeiten mit den erforderlichen Auftragsrechten. Absenzen, Einsätze vor Ort und ganze Feiertage bleiben ausgenommen. Ganztägige Arbeit wird nur an Arbeitstagen der jeweiligen Person eingetragen. Bei einer Doppelbelegung die Auswahl oder Zielwoche ändern. Der Server übernimmt alle ausgewählten Kopien zusammen.

**Ferien**, **Kompensation**, **Berufsschule**, **Militär**, **Krankheit**, **Unfall**, **Weiterbildung** und **Abwesenheit** lassen sich ohne Auftrag erfassen. Die Bezeichnung ist optional. Überlappungen mit Arbeit oder Lieferungen lösen die gleiche Warnung wie andere Doppelbelegungen aus. Bei Krankheit und Unfall sehen reine Teamleser für andere Personen nur eine neutrale Abwesenheit ohne Notizen und Ort. Die betroffene Person und Mitarbeitende mit Schreibrecht können den vollständigen Eintrag sehen. Keine medizinischen Details eintragen.

Lieferungen, Umbauten und Montagen können auch ohne Auftrag und zunächst ohne Personal im Lieferplan erfasst werden. **Ohne Zuteilung** zeigt die offenen Termine. Nach der Zuteilung erscheint derselbe Eintrag bei jeder gewählten Person. Projektarbeit, Ferien und Abwesenheiten erscheinen nur im Mitarbeiterplan.

### Verfügbarkeit und Rückgängig

**Verfügbarkeit** sucht im ganzen freigegebenen Team, unabhängig vom persönlichen Anzeigefilter. Für maximal 366 Tage gelten die gewählten Daten und bei Bedarf eine tägliche Uhrzeit. Für längere Einsätze lassen sich die Arbeitstage des Betriebs auswählen. Die Suche berücksichtigt persönliche Arbeitszeiten, Ein- und Austritte, Pausen, Feiertage, Abwesenheiten und bestehende Einsätze einschliesslich Serien und Ausnahmen. Ganztägig bedeutet jeweils die eigene Arbeitszeit. Die Stunden pro Person gelten für den gesamten Zeitraum. Wer schreiben darf, kann mehrere Personen direkt in eine neue Buchung übernehmen. **Nur verfügbare Mitarbeitende** filtert auch im Buchungsformular. Bereits ausgewählte Personen bleiben dort sichtbar.

**Rückgängig** oder **Strg+Z** (Mac **⌘+Z**) nimmt im selben Tab die letzte Buchung für bis zu zehn Minuten zurück. Dazu zählen Anlegen, Ändern, Verschieben, Kürzen, Löschen, aufgeteilte Gruppeneinsätze und eine ganze Wochenkopie. Ein mitgeändertes Lieferdatum im Auftrag wird zusammen mit der Buchung zurückgesetzt. Das gilt nur, solange im Betrieb keine weitere Planungs- oder Auftragsänderung gespeichert wurde. Persönliche Filter bleiben erhalten. Neuladen, Schliessen des Tabs oder ein Serverneustart beendet diese Möglichkeit. Team- und Betriebseinstellungen sind davon ausgenommen.

### Teillieferungen, Lieferstatus und Fahrzeuge

Im **Lieferplan** zwischen Monat, Woche und der Terminliste für den Monat wechseln. Bei Aufträgen mit mehreren Anlagen die **Anlage** direkt unter dem Auftrag auswählen. Den Haupttermin des Auftrags öffnen und beispielsweise die HV einteilen. Für die UV am anderen Tag einen neuen Termin mit demselben Auftrag und der UV anlegen. Nur der verknüpfte Haupttermin ändert das Lieferdatum im Auftrag. Bei einer Stornierung verschwinden auch die Teillieferungen der Anlagen aus der aktiven Planung. Das Wiederöffnen prüft die Reservationen erneut.

Unter **Plan verwalten → Lieferstatus** eigene Namen und Farben anlegen. Im Lieferformular den Status auswählen. Ein Haken bei **Erledigt** kennzeichnet einen Abschluss. Solche Termine bleiben sichtbar und erscheinen nicht mehr unter **Termine prüfen**. Hinweise zur Fertigung und Prüfung beziehen sich auf die gewählte Anlage und auf Arbeiten für den gesamten Auftrag.

**Noch einzuplanen** zeigt mit Auftragszugriff über alle Zeiträume die fehlenden Anlagen offener und laufender Aufträge. Ein übernommenes Auftragsdatum allein zählt bei mehreren Anlagen noch für keine bestimmte Anlage. Eine gespeicherte Lieferung für **Gesamter Auftrag** deckt alle Anlagen ab. Ein Klick auf eine offene Position übernimmt Auftrag und Anlage ins Formular. **Neu planen** sammelt auch ausserhalb der aktuellen Ansicht alle Termine, deren Status die Firma entsprechend markiert hat. Der bisherige Termin und seine Reservation bleiben bis zur Änderung bestehen. **Erledigt** und **Neu planen** schliessen sich pro Status aus.

Unter **Lieferdetails** lassen sich Kontakt, Telefon, Ankunft, Anzahl Felder, Gewicht und Hilfsmittel erfassen. Bei Auftragszugriff können Adresse und Kontakt übernommen werden. Diese Angaben sind für Personen mit Leserecht auf den Termin sichtbar.

Unter **Fahrzeuge → Fahrzeuge verwalten** Name, Kennzeichen und Verwendung eintragen. Ein Fahrzeug im Termin auswählen oder über das Plus am gewünschten Tag reservieren. Die Reservation gilt von der Abfahrt bis zum Ende, ohne Uhrzeiten für den ganzen Tag. Eine zweite Buchung darf direkt zum Ende der ersten beginnen. Überschneidungen blockieren das Speichern auch bei einer Datumsänderung im Auftrag. Beim Ziehen im Lieferplan oder in der Fahrzeugübersicht den neuen Termin vor dem Speichern prüfen. **Ausser Betrieb** erhält frühere Buchungen und sperrt das Fahrzeug für neue Zuteilungen. Wer nur eigene Einsätze lesen darf, sieht das eingeteilte Fahrzeug im Termin und hat keinen Zugriff auf die Flottenübersicht.

Beim Fahrzeug sind **Nutzlast** in kg und Laderaum (Länge, Breite und Höhe) in mm optional. Das Lieferformular zeigt die Masse zur manuellen Prüfung. Liegt das eingetragene Gewicht über der Nutzlast, warnt es mit der Differenz. Die Buchung bleibt möglich. Die tatsächliche Zuladung und sichere Verladung sind vor der Fahrt zu prüfen.

Über **Fahrzeug reservieren** oder das Plus in der Fahrzeugwoche sind unabhängige Reservationen etwa für Materialabholungen und Baustellenbesuche möglich. Service, MFK und Sperren sind schraffiert. Die Belegung gilt durchgehend vom Beginn bis zum Ende, auch über Nacht. Sie erzeugt keinen Liefertermin und beansprucht keine Personalstunden. **Lieferung planen** übernimmt das Fahrzeug und den Zeitraum in einen neuen Liefertermin.

Die Daten liegen in den betrieblichen Datensätzen `planningStaff`, `planningEvents` und `planningCalendar` und sind im Firmenexport sowie im SQLite-Backup enthalten. Die Seite aktualisiert geöffnete Pläne jede Minute, beim Fensterwechsel oder mit **Aktualisieren**. Während der Bearbeitung bleiben die Eingaben erhalten und der Server prüft vor dem Speichern auf zwischenzeitliche Änderungen.

## Demo-Anfrage und Testbetrieb

Auf der Homepage öffnet **14-Tage-Demo anfragen** ein Formular für Firma, E-Mail-Adresse und Nachricht. Mit **Anfrage absenden** übermittelt der Browser diese Angaben direkt an SchaltBase. Der Server bestätigt den Eingang nach dem Speichern und sendet die Nachricht an `info@schaltbase.ch`. Beim Antworten ist die Adresse des Interessenten eingetragen. Die Anfrage legt keine Konten oder Betriebe an.

### E-Mail-Empfang einrichten

- Im Infomaniak Manager bei der Node.js-Anwendung für SchaltBase die geschützte Umgebungsvariable `SCHALTBASE_DEMO_SMTP_PASSWORD` setzen. Verwende das SMTP-Passwort des sendenden Postfachs. Das Passwort gehört weder in Git noch in die SSH-Befehlshistorie.
- Standardmässig sendet `info@schaltbase.ch` über `mail.infomaniak.com` mit TLS auf Port 465. Für ein separates Infomaniak-Postfach dessen vollständige Adresse als `SCHALTBASE_DEMO_SMTP_USER` setzen und dessen Passwort verwenden. Empfänger bleibt immer `info@schaltbase.ch`.
- Nach dem Update im Projektverzeichnis `npm ci --omit=dev --include=optional` ausführen und die Node.js-Anwendung neu starten. Die Tabelle für offene Anfragen wird beim Start angelegt. Der Versand von Dokumenten bleibt unverändert.

### Demo-Anfragen

Nur die Entwicklung sieht den Eingang unter **Lizenzen & Berechtigungen → Demo-Anfragen** ausserhalb des Supportzugriffs. Die Zahl im Dashboard zählt neue Anfragen unabhängig vom Mailversand. Im Filter **Versand ausstehend** kannst du nach einem Fehler erneut senden. Prüfe bei einem Verbindungsabbruch zuerst das Postfach, um doppelte E-Mails zu vermeiden.

Neue Anfragen bleiben nach der Bestätigung durch den Mailserver für die Nachbetreuung verfügbar. Ältere, noch offene Anfragen werden nach erfolgreichem Versand wie bisher entfernt, sofern du sie nicht zur weiteren Bearbeitung gespeichert hast. Bereits entfernte Anfragen werden nicht rekonstruiert. Halte interne Notizen knapp, speichere keine Zugangsdaten und lösche nicht mehr benötigte Einträge einschliesslich Notizen. Das löscht weder den Betrieb noch separat gespeicherte E-Mails. Sicherungen können noch Kopien enthalten.

Beim Anlegen eines Testbetriebs direkt aus der Anfrage werden Betrieb und Anfrage zusammen gespeichert. Beim späteren Wechsel von Demo auf ein reguläres Paket erhält die verknüpfte aktive Anfrage den Status «Kunde geworden». Das Dashboard erinnert während der letzten drei Kalendertage an das Ende der Demo.

### Demo einrichten

1. Als Entwickler **Betriebe & Lizenzen → Demo einrichten** wählen.
2. Betriebsname und Firmenkürzel erfassen. Start, Demodauer und Anzahl Benutzerplätze festlegen. Voreingestellt sind 14 Kalendertage und sechs Plätze. Der Starttag zählt als erster Tag. Ein eigenes Enddatum aktualisiert die angezeigte Dauer.
3. Den gespeicherten Betrieb öffnen und unter **Mitarbeitende** die gewünschten Konten anlegen. Für neue Demo-Konten sind alle Werkzeuge zum Bearbeiten vorausgewählt. Rechte bei Bedarf einzeln einschränken. Beim Umstellen bestehender Firmen bleiben die individuellen Rechte erhalten.
4. Zum Verlängern **Betrieb bearbeiten** wählen. Am Ende des letzten gültigen Tages nach Schweizer Zeit erlischt der lizenzierte Werkzeugzugriff. Die Daten bleiben bestehen. Der Wechsel zu einem kostenpflichtigen Paket erfolgt ausschliesslich durch die Entwicklung.

Das interne Modell `internal:demo` wird vom Server bereitgestellt. Es erscheint weder in den Preiskarten noch im öffentlichen Preisverzeichnis. Es ist von den veränderbaren internen Paketen getrennt.

## Hilfe im geöffneten Werkzeug

Öffne das gewünschte Werkzeug und klicke oben auf **?**. Die Hilfe erklärt nur das aktuelle Werkzeug. Beim Anmelden, nach der Vergabe neuer Rechte und beim Seitenwechsel startet keine Anleitung. Im Dashboard gibt es keine Gesamttour.

- In einer Übung kannst du die Schritte selbst ausführen oder mit **Vormachen** und **Beispiel einsetzen** ausprobieren. Die Übungen verwenden eigene Beispieldaten und vergeben keine echten Dokumentnummern.
- **Übung beenden**, **Fertig** oder **Escape** führen zurück zum offenen Werkzeug. Ungespeicherte Eingaben im echten Formular bleiben erhalten. Bei einem erneuten Klick auf **?** beginnt die Übung von vorne.
- Die Hilfe berücksichtigt die aktuellen Rechte. Bei den technischen Tabellen gilt sie für den aktiven Reiter. In den Werkstattvorlagen kannst du mit Schreibrecht die gerade geöffnete Vorlage ausprobieren.

## Lokaler PDF-Leser

Für den neuen lokalen PDF-Leser in CAD und EW die Node-Abhängigkeiten vor dem Neustart mit `npm ci --omit=dev` aktualisieren. Weitere Informationen stehen im [Leitfaden zum Schemaimport](schema-pdf.md).
