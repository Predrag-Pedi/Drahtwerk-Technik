# SchaltBase Connector für Windows x64

Die [Anleitung für Firmen](PROJEKTABLAGE.md#firmenserver-mit-windows-x64) erklärt die Einrichtung. Der Kunde lädt eine einzelne Datei herunter. Die Datei enthält den Assistenten und den Windows-Dienst. Sie ist für alle Firmen identisch und enthält keine Firmenzugangsdaten.

## Mitgeliefertes Setup

Bei `APP_ORIGIN=https://schaltbase.ch` steht das Paket nach dem Einspielen der Änderungen und dem Neustart der Webanwendung zur Verfügung. Der Server entpackt es einmal beim Start und prüft SHA-256 und die Ed25519-Signatur. Der direkte Download unter `/api/connector/SchaltBase-Setup.exe` liefert die geprüfte EXE. Der Einmalcode entsteht getrennt davon im angemeldeten Firmenportal. Andere Hosts erhalten dieses Paket nicht.

Das mitgelieferte Paket 1.1.1 hat noch kein öffentlich vertrauenswürdiges Windows-Zertifikat. Windows kann vor einem unbekannten Herausgeber warnen. Vor der Kundenfreigabe die Windows-Abnahme unten durchführen und für die Verteilung möglichst mit Authenticode signieren. Automatische Updates sind in diesem Paket ausgeschaltet.

Die EXE von Version 1.1.1 wurde mit Go 1.26.12 und rsrc 0.10.2 unter Linux x64 gebaut. Zur unabhängigen Prüfung in einer separaten Arbeitskopie mit derselben Toolchain ohne gesetzte Signier-Variablen `node tools/build-connector.mjs --bundle` ausführen. Die SHA-256-Prüfsumme von `runtime/connector-bundle/SchaltBase-Setup.exe` muss der ursprünglichen Prüfsumme in `connector/bundle/release.json` entsprechen. Bei einem Neubau mit einem Einmalschlüssel ändern sich Signatur und öffentlicher Schlüssel.

Für eine neue mitgelieferte Version `node tools/build-connector.mjs --bundle` auf dem Build-Rechner ausführen. Das Paket in `connector/bundle/` und den öffentlichen Prüfschlüssel in `server/connector-key.mjs` gemeinsam prüfen und übernehmen. Ohne `SCHALTBASE_SIGNING_KEY_FILE` wird ein einmaliger Schlüssel im Arbeitsspeicher erzeugt und kein automatischer Updater eingerichtet. Für fortlaufende Updates vor der ersten Kundeninstallation einen langfristigen Schlüssel wie unten beschrieben verwenden. Eine bereits ohne Updater installierte Version benötigt dazu eine Neuinstallation.

Ist `SCHALTBASE_CONNECTOR_PUBLIC_KEY` auf dem Server gesetzt, hat ausschliesslich das separat bereitgestellte Paket in `runtime/connector/` Vorrang. Ein fehlendes oder ungültiges Paket sperrt den Download in diesem Fall. Den privaten Schlüssel nie auf dem Webserver ablegen.

## Windows-Dienst und Netzwerkordner

Ab 1.1.1 öffnet sich die Codeeingabe direkt. Nach der Wahl eines lokalen Ordners zeigt der Assistent sofort die Zusammenfassung. Der Benutzer bestätigt die Installation ausdrücklich. Netzwerkpfade und erkannte Laufwerke sind unter **Netzwerkordner verwenden** erreichbar.

Vor der UAC-Abfrage ermittelt der Assistent SMB-Laufwerke mit `WNetGetConnectionW` und den gespeicherten Zuordnungen des Benutzers. Nur validierte Laufwerksbuchstaben und Netzwerkpfade dienen der Auswahl. Der Dienst verwendet den vollständigen UNC-Pfad und prüft bei jedem Öffnen die beim Einrichten gespeicherte Ordnerkennung.

Bei eigener Anmeldung nutzt der Dienst für den Dateizugriff eine separate Windows-Anmeldesitzung (`LogonUserW` mit `LOGON32_LOGON_NEW_CREDENTIALS`). Erst der tatsächliche SMB-Zugriff bestätigt die Berechtigung. Die Anmeldung gilt für die Dateiarbeit auf dem gebundenen Betriebssystemthread. Danach kehrt der Thread zur Dienstidentität zurück. Die Verbindung zu SchaltBase übermittelt bei Fehlern nur festgelegte Statuscodes. Benutzername und Passwort bleiben in der lokalen, mit Windows-DPAPI verschlüsselten Konfiguration im zugriffsgeschützten Verzeichnis. Lokale Administratoren müssen vertrauenswürdig sein.

Beim manuellen Update aus dem heruntergeladenen Setup bleiben Firma, Dienstschlüssel, Ordner und Ordnerkennung erhalten. Der Assistent hält den Dienst kurz an, sichert die alte Programmversion und verschlüsselte Konfiguration und startet den Dienst im Prüfmodus. Dieser Modus hat keinen Kontakt zur Webanwendung. Schlägt die Prüfung fehl, versucht der Assistent den vorherigen Stand wiederherzustellen. Die Kopplung im Portal bleibt bestehen. Die Einstellung zum Windows-Start wird aus der Dienstverwaltung gelesen und nach Änderungen überprüft.

## Paket bauen

Auf einem vertrauenswürdigen Build-Rechner Node.js 24 und Go 1.26 mit aktuellem Sicherheitspatch verwenden. Die folgenden Befehle sind für eine Bash-Shell im Repository gedacht. Das Hilfsprogramm rsrc bettet das Symbol ein.

```sh
go install github.com/akavel/rsrc@v0.10.2
export PATH="$(go env GOPATH)/bin:$PATH"
node --test tests/platform-connector.test.mjs tests/platform-filing.test.mjs
(cd connector && GOOS=windows GOARCH=amd64 go vet ./...)
```

Unter Linux prüft `cd connector && go test -tags preview ./...` die gemeinsame Logik. Auf Windows führt `go test ./...` zusätzlich den DPAPI-Test aus. Das Windows-Setup enthält die Oberfläche und den Dienst. Zum Ausprobieren auf dem eigenen Rechner baut `node tools/build-connector.mjs --test` ein Paket mit einem flüchtigen Testschlüssel und festem Ziel `http://127.0.0.1:4173`. Dazu muss die lokale Webanwendung dort mit dieser Origin, `SCHALTBASE_CONNECTOR_TEST=1` und dem Inhalt von `runtime/connector-test/public-key.txt` als `SCHALTBASE_CONNECTOR_PUBLIC_KEY` laufen. Nur Testdaten verwenden. Die Linux-Vorschau ist ein separater Prozess mit dem Build-Tag `preview`. Sie nutzt ausschliesslich temporäre Ordner und führt keine Windows-Installation aus.

## Separates Release mit automatischen Updates

1. Einen langfristigen Ed25519-Schlüssel in einem geschützten Build-System ausserhalb von Git und Webserver erzeugen. Bei OpenSSL z. B. `openssl genpkey -algorithm ED25519 -out /geschuetzter/pfad/connector.pem` mit `umask 077`. Den Schlüssel separat sichern. Eine Neuinstallation ist nötig, wenn sich der Vertrauensschlüssel ändert.
2. Für jede neue Version die drei Zahlen in `connector/service.go` erhöhen. `SCHALTBASE_SIGNING_KEY_FILE` auf den geschützten PEM-Pfad setzen. Für Windows Authenticode optional `SCHALTBASE_AUTHENTICODE_SIGNER` auf ein ausführbares Signierprogramm setzen. Es erhält den EXE-Pfad als einziges Argument und muss bei Fehlern mit einem Fehlercode abbrechen. Die Signatur des Updatepakets ersetzt kein öffentlich vertrauenswürdiges Windows-Zertifikat.
3. `node tools/build-connector.mjs` ausführen. Der Dienst verbindet sich über HTTPS mit `schaltbase.ch`. Das Programm und die Versionsdatei enthalten keine privaten Signaturschlüssel.
4. `SchaltBase-Setup.exe` und `release.json` zusammen aus `runtime/connector/` in den gleichen Pfad der Webanwendung übertragen. Den Inhalt von `public-key.txt` als `SCHALTBASE_CONNECTOR_PUBLIC_KEY` in der geschützten Webserver-Konfiguration setzen. Den öffentlichen Schlüssel getrennt vom Downloadkanal prüfen. Den privaten Schlüssel ausschliesslich auf dem Build-System aufbewahren.
5. Die Webanwendung neu starten. Nur ein Paket mit gültiger Signatur und passender SHA-256-Prüfsumme wird an `/api/connector/SchaltBase-Setup.exe` und `/api/connector/release.json` angeboten. Die übrigen Dateien des Runtime-Ordners bleiben privat. Ohne freigegebenes Paket bleibt der bestehende manuelle Ordnerdienst verfügbar.

## Windows-Abnahme vor dem Einsatz bei Kunden

- Auf einer separaten Windows-Testmaschine das Setup starten, die UAC-Abfrage prüfen und den Browser-Assistenten öffnen. Eine falsche und dann eine gültige Kopplung mit einer Testfirma prüfen.
- Lokalen leeren NTFS-Ordner auswählen. Die Identität des Dienstes und den Autostart mit `Get-Service SchaltBaseConnector` und `sc.exe qc SchaltBaseConnector` prüfen. Rechner neu starten und die Verbindung ohne Benutzeranmeldung testen. Eine UNC-Freigabe separat mit dem Computerkonto prüfen.
- Auf einer gekoppelten Installation 1.0.0 mit gefülltem Ordner das neue Setup aus dem Firmenportal öffnen. Einmal mit einem absichtlich falschen Testpasswort prüfen, ob Dienst, Kopplung und Projektdateien erhalten bleiben. Danach mit einem berechtigten NAS-Konto aktualisieren, Geräteversion und Autostart kontrollieren.
- Ohne Domäne am NAS einen eingeschränkten SMB-Testbenutzer einrichten. Laufwerk `Z:` vor der UAC-Abfrage verbinden, erkannten UNC-Pfad und manuelle Eingabe separat prüfen. Nach Neustart ohne Explorer-Anmeldung und nach einer Netzwerkunterbrechung eine PDF ablegen. Passwortwechsel über **NAS-Anmeldung ändern** sowie Wechsel zwischen manuellem und automatischem Start testen.
- Im Portal den Verbindungstest starten. Offerte speichern, PDF aktualisieren und in einen Auftrag übernehmen. Ein Foto hinzufügen und wieder herunterladen. Dienst stoppen, einen weiteren Entwurf speichern und nach dem Start die Warteschlange kontrollieren. Schreibrechte zeitweise entziehen und wieder gewähren.
- Bei aktivierten Updates den geplanten Task **SchaltBase Connector Update** testen. Er prüft täglich um 03.15 Uhr, lädt nur eine neuere, korrekt signierte Version und prüft vor dem Austausch deren Hash. Falls der neue Dienst nicht startet, versucht er die vorherige Version wiederherzustellen.
- Im Portal trennen. Prüfen, dass der alte Dienst keine neuen Aufträge mehr erhält. Windows-Deinstallation und Erhalt der Projektdateien kontrollieren.

## Netzwerk und Daten

Der Einrichtungsassistent lauscht ausschliesslich auf einem zufälligen lokalen IPv4-Port. Anfragen brauchen passende Origin, Host und ein zufälliges Sitzungstoken. Der Dienst selbst fragt Aufträge per ausgehendem HTTPS ab. Eine eingehende Freigabe des Firmennetzes ist unnötig. Der Reverse Proxy muss den Authorization-Header, lange HTTP-Anfragen und bis zu 29 MiB JSON für die bestehenden Dateiübertragungen unterstützen.

Der Einmalcode ist auf Sitzung und Firma begrenzt. Es gibt pro Firma einen gültigen Code und eine aktive Ablage. Der Server hält nur den Hash des Codes im Arbeitsspeicher. Die Kopplung legt dauerhaft den Hash des Dienstschlüssels, Rechnername, Ordnername, Version, Zeitstempel und einen allgemeinen Fehlerstatus ab. Der Assistent überträgt keinen vollständigen Windows-Basispfad. Projektbezogene Unterordner und Dateinamen sind für die Ablagefunktion sichtbar. Die Einrichtung und die Warteschlange setzen eine laufende Webserver-Instanz voraus.
