# Externe Projektablage und Regierapporte

## Welcher Speicher passt?

| Speicher | Einmalige Einrichtung | Voraussetzung im Betrieb |
| --- | --- | --- |
| SharePoint | SchaltBase registriert eine Microsoft-App. Die Firma wählt Website, Dokumentbibliothek und Projektordner. | Ein Konto mit Schreibrechten auf die Bibliothek. Für gemeinsam genutzte Unterlagen in Microsoft 365 empfohlen. |
| OneDrive | Dieselbe Microsoft-App. Die Firma wählt einen OneDrive-Ordner. | Das verbundene Konto muss aktiv bleiben, auch wenn Personal wechselt. |
| Google Drive | SchaltBase registriert eine Google-App. Die Firma wählt «Meine Ablage» oder eine geteilte Ablage und den Ordner. | Ein Konto mit Rechten zum Erstellen, Aktualisieren und Verschieben in dieser Ablage. |
| Synology oder Linux-Server | Der Connector läuft direkt im Container Manager oder mit Docker Compose auf dem Server. | Das NAS oder der Server muss eingeschaltet sein und SchaltBase über HTTPS erreichen. Der Büro-PC darf aus sein. |
| Windows-Server oder PC | Der SchaltBase Connector läuft als Windows-Dienst. Alternativ ist der manuelle Ordnerdienst verfügbar. | Der Rechner braucht Zugriff auf den Ordner, muss eingeschaltet sein und SchaltBase über HTTPS erreichen. Auch lokal verfügbare Synchronisationsordner sind möglich. |

Pro Betrieb ist eine Verbindung aktiv. Für Cloud-Zugriff aus SchaltBase genügt nach der Einrichtung das SchaltBase-Konto mit den jeweiligen Werkzeugrechten. Die Firma entscheidet damit, welchen Mitarbeitenden sie über die gemeinsame Verbindung Zugriff gibt. Beim direkten Öffnen in SharePoint, OneDrive, Google Drive oder auf dem Netzlaufwerk gelten weiterhin die dortigen Berechtigungen.

**Für jede Firma einen separaten, leeren Projektbereich mit einem eigenen Dienstkonto einrichten.** Die Freigabe beim Cloud-Anbieter kann mehr als den in SchaltBase gewählten Ordner umfassen. Das Konto sollte ausschliesslich die vorgesehenen Projektdaten erreichen. Vor der Freigabe mit Beispieldaten testen. Kundendaten, Datenschutz und Aufbewahrung mit dem Betrieb abstimmen.

## Ablauf für die Firma

1. Als Firmenadmin mit Schreibrecht auf Offerten, Aufträge oder Regierapporte **Firmenportal → Projektablage** öffnen.
2. Unter **Ordnervorlage** die gewünschten Ordner erstellen und die Dokumentarten zuweisen. Die Vorschau für Offerte, Auftrag, Archiv und Rapport prüfen und **Vorlage speichern** wählen. Erst danach den Speicher verbinden.
3. Unter **Speicherort** den Anbieter wählen. Bei SharePoint die Website eingeben, zum Beispiel `https://firma.sharepoint.com/sites/Projekte`. Bei Cloud-Diensten anmelden, in den gewünschten Ordner navigieren und **Diesen Ordner verwenden** bestätigen. Beim Firmenserver den Ordnerdienst gemäss Anleitung unten starten.
4. Einen nummerierten Testentwurf speichern. Unter **Dokumente & Bilder** den Ablagestatus prüfen. Nach der Umwandlung einer genehmigten Offerte in einen Auftrag den neuen Auftrag öffnen und die mitgezogenen Dateien kontrollieren.
5. Bei bestehenden Dokumenten die Übertragung mit **Projektordner anlegen** oder **PDFs aktualisieren** auslösen. Es gibt keinen pauschalen Export aller alten Kundenunterlagen. Die nächste Änderung an einem bestehenden Dokument löst ebenfalls die Ablage aus.

### Ordnervorlage gestalten

- **Projekt** enthält zu Beginn `Büro` für Offerten und Auftragsbestätigungen sowie `Rapporte` für zugehörige Regierapporte. Kundenunterlagen, Offertpläne und Lieferunterlagen liegen direkt im Projektordner.
- **Je Anlage** beginnt ohne Unterordner. Bei einem Auftrag mit drei Anlagen liegen also fünf Ordner direkt im Auftragsordner. Jede Anlage hat ihren eigenen Ordner für Schema, Dispo, Nachweise, Protokolle und Fotos.
- Unter **Neuer Ordner** einen Namen eingeben und **Hinzufügen** wählen. Über das Plus neben einem Ordner lassen sich Unterordner ergänzen. SchaltBase erstellt bei neuen Aufträgen auch die selbst angelegten Ordner ohne zugewiesene Dokumentart. So können sie für manuelle Uploads genutzt werden.
- Unter **Dokumente zuweisen** den Zielordner auswählen oder die Dokumentart mit der Maus auf den Ordner ziehen. Beispielsweise lassen sich `Schema` und `Dispo` zusammen in `Pläne` ablegen. Beim Umbenennen oder Verschieben eines Ordners über den Stift bleiben seine Zuordnungen erhalten.
- Entfernen verschiebt die Ziele in der Vorlage in den übergeordneten Ordner. Mit **Ohne Unterordner** landen alle Dokumentarten des ausgewählten Bereichs direkt im Projekt- oder Anlagenordner. Beide Aktionen wirken erst nach dem Speichern und löschen keine externen Dateien.
- **Ordnernamen und Nummerierung** steuert die Namen der Hauptordner. Ein gültiger Projektpfad ist `Aufträge/{jahr}/{nummer} – {projekt}`. Auch `{kunde}` ist möglich. Die letzte Komponente muss `{nummer}` enthalten. Das Jahr stammt aus dem Dokumentdatum.
- Für die Anlage gilt zunächst `{typ} – {anlage}`. Ohne Typennummer verwendet `{typ}` eine laufende Position. `{index}` gibt immer die Position aus.
- In **Dokumente & Bilder** erscheint jeder Ordner einmal. Die Auswahl der **Dokumentart** wechselt direkt zum vorgesehenen Ordner. **Foto aufnehmen** speichert bei einer ausgewählten Anlage im zugewiesenen Fotoordner. In SchaltBase gelten pro Datei die jeweiligen Werkzeugrechte. Dateien, die direkt im externen Speicher in einem gemeinsam genutzten Ordner abgelegt wurden, sind ohne bekannte Zuordnung nur mit Leserechten für alle dortigen Dokumentarten sichtbar. Die Berechtigungen beim Speicheranbieter bleiben davon unabhängig.

### Automatische Ablage

- Die Vorlage wird mit dem ersten Projektordner festgehalten. Änderungen gelten für neue Projekte. Offerten werden beim Umwandeln mitsamt ihren Dateien im selben Speicher verschoben und umbenannt. Stornierte Offerten ohne Auftrag gehen in den Archivpfad.
- SchaltBase aktualisiert die eigene PDF-Arbeitskopie nach dem Speichern. Unfertige Offerten zeigen offene Preise und keine erfundenen Beträge. Nach der Übernahme gilt im Auftrag die bestätigte Fassung der Offerte. Die Auftragsbestätigung und die drei Nachweise je Anlage folgen dem Auftragsstand. Nachweisrevisionen haben eigene Dateinamen. Offerten und Auftragsbestätigungen erhalten durch die Hintergrundablage keine persönliche Unterschrift.
- Verknüpfte Regierapporte liegen im Auftragsordner. Unabhängige Rapporte verwenden den Rapportpfad. Wird die Auftragszuordnung später verändert, bleibt der bisherige externe Stand am alten Ort. Die Firma prüft vor dem Verschieben oder Entfernen früherer Kopien die Aufbewahrungspflicht.
- **Schema & Dispo** lässt sich direkt im Auftrag über **+ Schema & Dispo erstellen** starten. Alternativ unter **Neues Projekt** oder bei einer bestehenden Zeichnung unter **Projekt → Projektdaten** den Auftrag auswählen. Eine von Hand eingegebene Nummer allein löst keine Ablage aus. Zum Verknüpfen braucht es Schreibrechte für Schema & Dispo und Leserechte für Aufträge.
- Bei einer einzigen Anlage übernimmt SchaltBase die Zuordnung. Bei mehreren Anlagen für jede Verteilung die passende Anlage wählen. Nach dem Speichern aktualisiert SchaltBase die PDF-Arbeitskopien für Schema und Dispo in den zugewiesenen Anlagenordnern. Bei einer anderen Zuordnung bleiben frühere Kopien am bisherigen Ort. Im Anlagendossier erscheinen die verknüpften Verteilungen bei der jeweiligen Anlage.
- Bei **Dispo aus Schema-PDF** bleibt das eingelesene Original lokal. SchaltBase legt die erzeugte Dispo ab. Das Original lässt sich mit Schreibrechten für Aufträge über **Projekt → Dokumente & Bilder** als Schema hochladen. Fotos und weitere Unterlagen können im Auftrag direkt zur Anlage hinzugefügt werden.
- **20 MiB pro Datei** in der Projektablage. Im Dossier gilt für den Protokoll-Upload weiterhin die Grenze von 10 MiB und für den Gesamtexport 80 MiB. Die integrierte Vorschau unterstützt PDF, PNG, JPEG und WebP. Andere unterstützte Dateiformate lassen sich herunterladen. Unterordner der Vorlage können direkt in der jeweiligen Anwendung genutzt werden. Verknüpfungen oder frei angelegte weitere Unterordner werden in SchaltBase nicht durchlaufen.
- Automatisch erzeugte PDFs und Ordner nicht manuell umbenennen oder überschreiben. Eigene Fassungen unter einem anderen Namen speichern. Bei Namenskonflikten prüft die Firma den Zielordner. SchaltBase übernimmt vorhandene fremde Ordner nicht automatisch.

### Synology oder Linux ohne laufenden Büro-PC

Voraussetzung ist ein NAS mit [Synology Container Manager](https://www.synology.com/de-de/dsm/packages/ContainerManager), zum Beispiel eine DS220+ mit passender DSM-Version, oder ein Linux-Server mit Docker Compose v2. Der Connector läuft automatisch im Hintergrund. Der Server lädt beim ersten Start das festgelegte Node-Image von Docker Hub. SchaltBase benötigt keine Portweiterleitung am Router, keine öffentliche DSM-Adresse und kein NAS-Passwort.

1. Im DSM **Paket-Zentrum → Container Manager** installieren. Den bestehenden Projektordner in File Station mit Rechtsklick → **Eigenschaften** prüfen. Für `\\NAS\Server\SchaltBase` kann der lokale Pfad beispielsweise `/volume1/Server/SchaltBase` lauten. Volume und Freigabename am NAS nachsehen.
2. Einen **separaten, geschützten** Ordner für das Programm erstellen, beispielsweise `docker/schaltbase`. Er muss ausserhalb der Projektablage liegen. Nur die zuständigen Personen dürfen darauf zugreifen. Der Besitzer des Unterordners `privat` muss ein normaler Benutzer mit Leserechten an `app` und Änderungsrechten an `privat` sowie dem Projektordner sein. Der Dienst verwendet dessen Benutzer-ID und primäre Gruppen-ID. Falls nötig diese Rechte dem Konto direkt erteilen.
3. **Firmenportal → Projektablage** öffnen. Bei der Ersteinrichtung unter **Firmenserver → Server einrichten** einen vorhandenen, leeren Projektunterordner angeben. Bei einer bestehenden Windows-Verbindung den PC eingeschaltet lassen und **Auf Server wechseln** wählen. Den lokalen Pfad zu genau demselben Projektordner angeben. **Die bestehende Verbindung im Portal behalten.**
4. Das ZIP herunterladen und direkt in den geschützten Programmordner entpacken. Das Paket enthält einen persönlichen Einmalcode für zehn Minuten. Währenddessen im Firmenportal angemeldet bleiben. Das ZIP vertraulich behandeln und nach erfolgreicher Kopplung entfernen.
5. Unter **Container Manager → Projekt → Erstellen** den Namen `schaltbase` und den Ordner mit `docker-compose.yml` wählen. Die dort vorhandene Datei verwenden, Web Station ausgeschaltet lassen und das Projekt starten. Auf einem Linux-Server im entpackten Ordner `docker compose up -d` ausführen. Der angegebene Datenordner muss bereits existieren.
6. Im Portal auf **NAS / Linux · Verbunden** warten und **Verbindung testen** ausführen. Bei einer Übernahme zuerst einen vorhandenen Auftrag und ein PDF prüfen. Danach den alten PC-Dienst beenden. Auf dem Handy bei ausgeschaltetem PC eine Datei öffnen, ein Testfoto hochladen und in File Station kontrollieren.

#### Bestehenden NAS-Connector aktualisieren

1. Unter **Projektablage → NAS-Update laden** das Update herunterladen. Das geht auch bei «Offline». Die bestehende Kopplung behalten. Das Update enthält Programmdateien, eine Anleitung und eine pro Download neu erzeugte Prüfdatei. Es enthält weder Anmeldedaten noch einen Kopplungscode.
2. Laufende Übertragungen abwarten. Im Container Manager den bestehenden Container stoppen. Den Installationsordner sichern und das ZIP dort entpacken, z. B. in `docker/schaltbase`. Die Dateien im Unterordner `app` ersetzen. Die Einbindung, `docker-compose.yml` und `privat` unverändert lassen. Der bisherige Container wird weiterhin verwendet.
3. Nur wenn Version 1.0.0 nach einem Neustart «Anderer Projektordner erkannt» gemeldet hat, die Zuordnung von `/projekte` in den Volumes mit dem bekannten Ordner in File Station vergleichen. Bei einer Abweichung zuerst den ursprünglichen Pfad wiederherstellen. Bei gleichem Ordner `app/SchaltBase-Ordnerpruefung.txt` aus genau diesem Update direkt in den bisherigen Projektordner kopieren, z. B. nach `Server/SchaltBase`. Dort keine bestehende Datei überschreiben.
4. Den Container starten. Unter **Projektablage → Verbindung testen** den Schreibzugriff prüfen und ein bisheriges PDF öffnen. Nach erfolgreicher Bestätigung kann die kopierte Prüfdatei wieder aus dem Projektordner entfernt werden. Die versteckte Datei `.schaltbase-ordner-…` bei der Sicherung des Ordners einschliessen und erhalten.

Manche Linux-Dateisysteme liefern für die Erstellungszeit die letzte Änderung der Ordnermetadaten. Nach einem Schreibtest war die gespeicherte Kennung von 1.0.0 dann veraltet. Die Wiederherstellung verlangt dasselbe Volume, dieselbe Inode-Nummer, einen solchen Ersatzzeitstempel und die passende Prüfdatei. Liegt bereits eine versteckte Kennung vor, muss sie zum gespeicherten Wert passen. Bei einer Abweichung die ursprüngliche Einbindung und die Sicherung prüfen. Den Geräteschlüssel niemals weitergeben.

Bei Verbindungsabbrüchen nennt das Containerprotokoll ab Version 1.0.1 die Fehlerkategorie oder den HTTP-Status. Nach einem Abbruch verwendet der Connector vorübergehend kürzere Anfragen. Bei «Status unbekannt» konnte der Browser die Statusmeldung nicht abrufen. Das Portal aktualisiert die Anzeige automatisch.

#### Übernahme und Fehlersuche

- Während der Übernahme keine Dateien von Hand ändern. Eine temporäre Zufallsdatei prüft, ob beide Connectoren denselben Ordner sehen. Anschliessend vergleicht SchaltBase die bisher zugeordneten Ordner und Dateien anhand von Pfad, Art und bisheriger Kennung, bei Dateien auch Grösse und Änderungszeit. Die Übernahme kopiert oder verschiebt keine Projekte. Es werden höchstens 10 000 Zuordnungen und 3 000 Einträge pro Verzeichnis geprüft.
- Erst wenn die Prüfung erfolgreich ist, übernimmt SchaltBase die neuen Kennungen und ersetzt den alten Dienstschlüssel in einer Transaktion. Die Ordnerstruktur, Dokumentzuordnungen und offenen Übertragungen bleiben dabei erhalten. Scheitert der Abgleich, bleibt die bisherige Kopplung bestehen. **Einmalcode widerrufen** beendet einen noch ausstehenden Versuch.
- Bei Problemen im Container Manager das Protokoll des Containers lesen. Bei falschem Pfad die Einbindung korrigieren. Bei abgelaufenem Code ein neues Paket erstellen, vor der Kopplung nur `privat/start.json` ersetzen und das Projekt neu starten. Nach erfolgreicher Kopplung die Datei `privat/.geraet.json` geschützt sichern. Sie enthält den lokal erzeugten Dienstschlüssel. Pro Firma nur eine aktive Instanz betreiben.
- Bei einem Neustart startet der Dienst wieder, sofern das Projekt zuvor lief. Nach einem absichtlichen Stopp im Container Manager das Projekt manuell starten. Bei einem Ausfall bleiben externe Dateien auf dem NAS. SchaltBase versucht die automatische PDF-Ablage erneut, sobald die Verbindung wieder verfügbar ist. Fehlgeschlagene manuelle Uploads erneut auswählen.

### Firmenserver mit Windows x64

1. Im **Firmenportal → Projektablage → Speicherort** als Firmenadmin **Firmenserver** wählen. Für eine Firma ist ein Speicherort aktiv. Eine bestehende Cloud-Verbindung bleibt bestehen, bis ein Admin sie ausdrücklich trennt. Für die Erprobung eine separate Testfirma verwenden.
2. **Setup für Windows** anklicken. Im Portal erscheint der Einmalcode. Auf dem dauerhaft eingeschalteten Windows-Rechner oder Server mit grafischer Oberfläche die heruntergeladene Datei `SchaltBase-Setup.exe` per Doppelklick starten. Windows fragt nach Administratorrechten. Der Assistent öffnet sich im lokalen Browser. Kein Entpacken, keine Konsole und keine zusätzliche Laufzeit erforderlich. Bei einer Windows-Sicherheitswarnung die Datei vor der Ausführung von der eigenen IT prüfen lassen.
3. Im Portal **Code kopieren** wählen. Den Einmalcode nur im eigenen Installationsassistenten eingeben und den Firmennamen prüfen. Der Code verfällt nach zehn Minuten, nach Abmeldung, einem neuen Code oder dem Neustart des Webservers. Mit **Kopplungscode erstellen** lässt er sich ohne erneuten Download ersetzen. Beim erneuten Herunterladen im selben offenen Portal bleibt ein gültiger Code erhalten.
4. Einen eigenen leeren Unterordner für die Firma anlegen. Im Assistenten **Lokaler Ordner**, **Netzlaufwerk** oder **NAS / Firmenserver** wählen. Für Netzwerkordner die Hinweise unten beachten.
5. **Beim Windows-Start automatisch verbinden** prüfen und **Jetzt installieren** wählen. Der Assistent testet den Ordner vorab. Anschliessend prüft der Windows-Dienst selbst, ob er eine Testdatei schreiben, umbenennen, lesen und löschen kann. Erst dann wird die Kopplung abgeschlossen.
6. Eine Testofferte anlegen und die PDF-Datei im gewählten Ordner prüfen. Das Portal zeigt Rechner, Ordnername, Version, letzten Kontakt und letzte Übertragung. **Ordner prüfen** bedeutet, dass der Rechner erreichbar ist, aber der Zugriff auf den Ordner scheitert. **Offline** erscheint nach rund 43 Sekunden ohne Rückmeldung. Die Anzeige im offenen Portal wird etwa alle zehn Sekunden aktualisiert.

Der Dienst `SchaltBaseConnector` läuft unter einem eigenen virtuellen Windows-Konto. Die lokale Konfiguration liegt mit eingeschränkten Zugriffsrechten und Windows-DPAPI unter `%ProgramFiles%\SchaltBase Connector\Private`. Der vollständige Speicherpfad bleibt lokal. Erneut über `SchaltBase.exe` im Installationsordner öffnen. Beim Entfernen im Firmenportal zuerst **Verbindung trennen** und dann in den installierten Windows-Apps **SchaltBase Connector** deinstallieren. Projektdateien bleiben erhalten. Eine neue Kopplung verwendet einen neuen leeren Ordner. Bestehende Ablagen werden nicht automatisch übernommen.

#### Synology und andere SMB-Freigaben

- SMB im vertrauenswürdigen Firmennetz aktivieren und ein eigenes Konto ohne Adminrechte für die Projektablage einrichten. Das Konto braucht auf der Freigabe und im Projektordner die nötigen Lese- und Änderungsrechte einschliesslich Umbenennen und Löschen. Zugriff auf andere Daten möglichst ausschliessen. Keine SMB-Ports im Internet öffnen.
- Unter **NAS / Firmenserver** den vollständigen Pfad wie `\\NAS01\Projekte\SchaltBase` ins Serverfeld einfügen. Alternativ Server `NAS01` oder seine IPv4-Adresse, Freigabe `Projekte` und Unterordner `SchaltBase` einzeln eingeben. Zum Suchen die Anmeldung ausfüllen, den Unterordner zunächst leer lassen und **Durchsuchen** wählen. Der gewählte Ordner muss innerhalb einer Freigabe liegen. Das Dateisystem muss stabile Datei-IDs liefern.
- Unter **Netzlaufwerk** das Laufwerk auswählen, z. B. `Z:`, und `SchaltBase` oder `Z:\SchaltBase` eingeben. Vor dem Test den angezeigten Netzwerkpfad kontrollieren. Der Dienst verwendet diesen Pfad auch ohne angemeldeten Windows-Benutzer. Falls das Laufwerk fehlt, den vollständigen Pfad unter **NAS / Firmenserver** verwenden.
- Für ein NAS ohne Domäne **Eigener NAS- oder Serverbenutzer** auswählen. Benutzername und Passwort nur im lokalen Windows-Assistenten eingeben. In einer Windows-Domäne kann alternativ das **Windows-Dienstkonto** ausgewählt werden, wenn das Computerkonto wie `FIRMA\SRV01$` die nötigen Rechte besitzt. Mit **Verbindung testen** die Auswahl bestätigen.
- Nach einem Netzausfall versucht der Dienst die Verbindung erneut. Nach abgelehnter Anmeldung die Zugangsdaten im lokalen Assistenten über **NAS-Anmeldung ändern** prüfen. Nach einer reinen Rechteänderung **Verbindung testen** wählen. Ausstehende Ablagen lassen sich im Portal über **Erneut versuchen** anstossen.

#### Bestehende Verbindung von 1.0.0 auf 1.1.0 aktualisieren

1. Die bestehende Verbindung im Portal und den installierten Dienst behalten. Den alten Assistenten schliessen. Falls Windows meldet, dass das Setup noch läuft, bis zu elf Minuten warten oder den Rechner neu starten.
2. Unter **Projektablage** das neue **Setup für Windows 1.1.0** herunterladen und auf demselben Rechner aus dem Downloadordner starten. Die bereits gekoppelte Firma und der bisherige Ordner müssen erscheinen. Wird stattdessen ein Kopplungscode verlangt, den Rechner und die vorhandene Installation prüfen.
3. **Auf 1.1.0 aktualisieren** wählen. Bei einem NAS ohne Domäne **Eigener NAS- oder Serverbenutzer** auswählen, die Zugangsdaten eintragen und bei Bedarf **Beim Windows-Start automatisch verbinden** aktivieren. Unter **Prüfen & aktualisieren** führt der Dienst den Ordnertest am bisherigen Speicherort durch. Vorhandene Dokumente können dort bleiben.
4. Den Status **Verbunden** und die installierte Version kontrollieren. Im Portal **Verbindung testen**, eine Testofferte speichern und das PDF auf der Freigabe öffnen. Nach einem Neustart den Zugriff erneut prüfen.

Für den Betreiber gibt es eine [Build- und Testanleitung](WINDOWS-CONNECTOR.md).

### Manuelle Einrichtung mit Node.js

1. Node.js 24 einrichten. In der Projektablage **Firmenserver → Manuelle Einrichtung mit Node.js → Dienstschlüssel erstellen** auswählen. Den einmalig sichtbaren Schlüssel in der geschützten Dienstkonfiguration des Betriebssystems speichern und den Ordnerdienst herunterladen. Weder Schlüssel noch Zugangsdaten im Projekt, in Screenshots oder im Supportchat ablegen.
2. Einen eigenen Ordner anlegen. Das Dienstkonto braucht dort Lese-, Schreib- und Verschieberechte. Einen absoluten lokalen Pfad oder eine erreichbare Freigabe mit stabilen Datei-IDs verwenden. Bei Cloud-Synchronisation alle Dateien lokal verfügbar halten. Keine symbolischen Links oder Verknüpfungen einsetzen.
3. Als Umgebungsvariablen des Dienstes `SCHALTBASE_ORDNER` für den vollständigen Pfad und `SCHALTBASE_SCHLUESSEL` für den Schlüssel einrichten. Nur für eine abweichende SchaltBase-Installation zusätzlich `SCHALTBASE_URL` setzen. Standard ist `https://schaltbase.ch`.
4. Im Verzeichnis des Downloads `node schaltbase-ordnerdienst.mjs` ausführen. Für den Dauerbetrieb einen automatisch startenden Dienst einrichten. Pro Betrieb nur eine Instanz starten. Der Dienst stellt ausgehende HTTPS-Verbindungen zu `/api/filing-agent` her. Es ist keine Portfreigabe zum Firmennetz nötig.
5. Im Portal **Aktualisieren** wählen und den Verbindungszustand prüfen. Geht der Rechner offline, bleiben gespeicherte Dokumente in SchaltBase erhalten. Die PDF-Ablage wird später erneut versucht. Manuelle Uploads bei einem Fehler erneut auswählen.

## Einrichtung für den SchaltBase-Betreiber

Die [Schritt-für-Schritt-Anleitung zur Cloud-Anmeldung](CLOUD-ANMELDUNG.md) enthält die Registrierung bei Microsoft und Google, die Einrichtung auf Infomaniak und den ersten Dateitest.

Die Cloud-Anmeldung benötigt pro Anbieter einmalig einen OAuth-Webclient. Für den Ordnerdienst entfällt dieser Schritt. Die vorhandene Node.js-Startkonfiguration über die geschützte Serverumgebung ergänzen. Zugangsdaten gehören weder in die Git-Dateien noch in Browsercode, Kommandozeilenargumente oder Logs.

- `APP_ORIGIN=https://schaltbase.ch`. Den Rücksprung exakt als `https://schaltbase.ch/api/filing-return` registrieren. Bei einer Testinstallation die eigene HTTPS-Domain verwenden.
- `SCHALTBASE_DRIVE_KEY` als dauerhaft gesicherten, zufälligen 32-Byte-Schlüssel in Base64 hinterlegen. Getrennt von der Datenbank sichern. Bei Verlust müssen die Firmen die Cloud-Verbindung neu einrichten.
- Microsoft Entra ID mit Webplattform und delegierten Graph-Rechten konfigurieren. Für OneDrive werden `offline_access` und `Files.ReadWrite` verwendet, für SharePoint `offline_access`, `Files.ReadWrite.All` und `Sites.Read.All`. Zur verwendeten Anmeldung über `common` passende Kontotypen zulassen. Bei Bedarf die Einwilligung des Microsoft-365-Administrators einholen. `SCHALTBASE_MICROSOFT_CLIENT_ID` und `SCHALTBASE_MICROSOFT_CLIENT_SECRET` setzen.
- Für Google die Drive API aktivieren und einen OAuth-Webclient einrichten. `SCHALTBASE_GOOGLE_CLIENT_ID` und `SCHALTBASE_GOOGLE_CLIENT_SECRET` setzen. Der Scope `https://www.googleapis.com/auth/drive` dient auch dem Zugriff auf Dateien, die der Betrieb selbst im Projektordner hinterlegt. Google stuft ihn als eingeschränkt ein. Für die öffentliche Freigabe können Verifizierung und Sicherheitsprüfung erforderlich sein. Testnutzer und Gültigkeit der Freigabe vor einem Pilotbetrieb prüfen.
- Die Node-Anwendung neu starten. Das Portal zeigt nur eingerichtete Anbieter als verbindbar an. Vor dem produktiven Einsatz mit einem eigenen Testkonto Anmeldung, Token-Erneuerung, Upload, Download, Umwandlung, Unterordner und Entzug testen.
- Die Implementierung setzt eine einzelne laufende SchaltBase-Instanz für Anmeldung und Ordnerdienst voraus. Beim Reverse Proxy die Übergabe des Authorization-Headers, lange Abfragen und die Grösse von JSON-Anfragen inklusive Base64 berücksichtigen. Zugangscodes in Rücksprung-URLs aus Zugriffslogs ausschliessen.

## Betrieb und Datenschutz

Neue externe Uploads und Downloads laufen durch den Arbeitsspeicher des SchaltBase-Servers. Die Anwendung speichert sie nicht dauerhaft als Datei in ihrer Datenbank. Geschäftsdaten, bestehende interne Prüfprotokolle, geschützte Nachweisstände, Signaturvorlagen und Freigaben verbleiben in SchaltBase. Ebenfalls gespeichert werden die Ordnervorlage, Zuordnungen, Prüfsummen, Übertragungsstatus und verschlüsselte Cloud-Aktualisierungstoken bzw. der Hash des Dienstschlüssels. Die externe Ablage beansprucht Speicher beim gewählten Anbieter. Übertragung, PDF-Erzeugung, Datenbank und Sicherungen verursachen weiterhin Betriebsaufwand.

Bei aktiver Ablage werden neue Prüfprotokolle über die Projektablage hochgeladen. Beim Trennen werden offene Übertragungen gestoppt. Ein Wechsel des Speichers migriert die bisherigen Dateien nicht. Externe Kopien bleiben auch bei Löschung in SchaltBase und nach Ablauf des Papierkorbs erhalten. Backups und Löschfristen am externen Ort liegen beim Betrieb. Zum vollständigen Widerruf die Verbindung trennen und die Berechtigung im Cloud-Konto entziehen bzw. den Ordnerdienst stoppen.

## Regierapport

Unter **Dokumente & Nummernkreise → Firmenvorlagen** die Vorschau **Regierapport** wählen. Gestaltung, Logo, Schrift, Akzent und Fusszeile folgen der Firma. Bei aktivierter Option können Mitarbeitende ihre eigene hinterlegte Unterschrift vor der Kundenbestätigung ausdrücklich hinzufügen. Die Kundenunterschrift und die tatsächlich bestätigten Vorlagen bleiben an die signierte Fassung gebunden. **E-Mail-Entwurf mit PDF** öffnet die Vorbereitung für das eigene Mailprogramm. SchaltBase versendet den Rapport nicht selbst.
