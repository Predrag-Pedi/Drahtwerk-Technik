# OneDrive, SharePoint und Google Drive einrichten

SchaltBase registriert einmal eine Webanwendung für OneDrive und SharePoint bei Microsoft und eine zweite für Google Drive. Jede Firma verbindet anschliessend ihr eigenes Speicherkonto unter **Firmenportal → Projektablage**. Pro Betrieb ist ein Speicherort aktiv. Der [Ordnerdienst für Firmenserver](PROJEKTABLAGE.md#einrichtung-des-firmenservers) funktioniert unabhängig von diesen Registrierungen.

## Vor der Registrierung

- Für den späteren Kundenbetrieb Registrierungen unter Kontrolle des SchaltBase-Betreibers verwenden. Geschäftsadresse für Benachrichtigungen, Stellvertretung und Frist für die Erneuerung der Zugangsdaten festlegen.
- Die öffentliche Startadresse der laufenden Anwendung prüfen. Bei `APP_ORIGIN=https://schaltbase.ch` für beide Anbieter genau `https://schaltbase.ch/api/filing-return` eintragen. Die Adresse ist für den Rücksprung nach der Anmeldung vorgesehen. Ein direkter Aufruf ohne laufende Anmeldung ist kein Funktionstest.
- Für Tests mit einem eigenen Konto und fiktiven Daten beginnen. Hinterlegte Anbieter werden für die gesamte laufende SchaltBase-Installation angeboten. Für getrennte Tests eine eigene HTTPS-Installation, eigene Datenbank und Zugangsdaten mit passender Rücksprungadresse verwenden.

## Microsoft für beide Speicher

1. Mit einem Organisationskonto mit Recht zur App-Registrierung im [Microsoft Entra Admin Center](https://entra.microsoft.com/) anmelden und das eigene SchaltBase-Verzeichnis wählen. Bei **Entra ID → App-Registrierungen → Neue Registrierung** als Namen **SchaltBase Projektablage** eingeben.
2. Für Microsoft-365-Firmen **Mehrere Entra ID-Mandanten** wählen. Wenn auch private OneDrive-Konten zugelassen werden sollen, **Beliebiger Entra ID-Mandant + persönliche Microsoft-Konten** wählen. SchaltBase verwendet die Anmeldung über `common`.
3. Als Plattform **Web** wählen und die Rücksprungadresse eintragen. Falls das Feld fehlt, nach der Registrierung über **Authentifizierung → Plattform hinzufügen → Web** ergänzen. Der Server tauscht den Autorisierungscode aus. Implizite Tokenfreigaben ausgeschaltet lassen.
4. Aus **Übersicht** die **Anwendungs-ID (Client)** kopieren.
5. Unter **API-Berechtigungen → Berechtigung hinzufügen → Microsoft Graph → Delegierte Berechtigungen** die benötigten Rechte eintragen. **Berechtigungen hinzufügen** wählen. Eine automatisch hinzugefügte Berechtigung `User.Read` wird für die Ablage nicht benötigt.

   | Verwendung | Delegierte Berechtigungen |
   | --- | --- |
   | Gemeinsame Anmeldung mit späterer Aktualisierung | `offline_access` |
   | OneDrive | `Files.ReadWrite` |
   | SharePoint | `Files.ReadWrite.All` und `Sites.Read.All` |

6. Unter **Zertifikate und Geheimnisse → Clientgeheimnisse → Neues Clientgeheimnis** eine Bezeichnung und eine Laufzeit wählen. Den **Wert** sofort in den Passwortmanager übernehmen. Die Geheimnis-ID ist für die Anmeldung unbrauchbar. Erneuerung vor Ablauf einplanen.
7. Für fremde Firmen die Herausgeberverifizierung prüfen. Je nach Richtlinien muss die IT der jeweiligen Kundenfirma die App genehmigen. Eine Zustimmung im eigenen Verzeichnis gilt nur dort.

[Microsoft zur App-Registrierung](https://learn.microsoft.com/de-de/entra/identity-platform/quickstart-register-app) · [Clientgeheimnis](https://learn.microsoft.com/de-de/entra/identity-platform/how-to-add-credentials) · [Graph-Berechtigungen](https://learn.microsoft.com/de-de/graph/permissions-reference) · [Herausgeberverifizierung](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview)

## Google Drive im Testbetrieb

Google Drive bleibt auf der Homepage ausgeblendet. Bei eingerichteter Google-Anmeldung ist die Auswahl im eigenen Entwickler-Arbeitsplatz verfügbar. Für eine Testfirma sind zwei getrennte Freigaben nötig.

1. Im Entwicklerkonto **Firmenportal → Betriebe & Lizenzen** öffnen. In der Zeile der gewünschten Firma unter **Google Drive** auf **Test aus** klicken, **Google Drive für Testbetrieb freischalten** einschalten und **Speichern** wählen. Die Zeile zeigt danach **Test aktiv**.
2. In der **Google Auth Platform → Zielgruppe → Testnutzer** das Google-Konto eintragen, mit dem die Firma den Testordner verbindet. SchaltBase ändert die Liste bei Google nicht.
3. Den Firmenadmin die **Projektablage** neu öffnen lassen. Für Tests ein eigenes Google-Konto mit Beispieldaten verwenden. Nur eine Ablage kann gleichzeitig verbunden sein.

Zum Pausieren auf **Test aktiv** klicken, den Schalter ausschalten und speichern. Die Auswahl verschwindet, und SchaltBase stoppt den Zugriff auf eine bestehende Google-Ablage. Die Zuordnung und die externen Dateien bleiben erhalten. Ohne Freigabe pausieren auch bereits vor diesem Update verbundene Firmenablagen. Nach erneuter Freigabe die Anmeldung und den Projektabgleich prüfen. Für eine dauerhafte Trennung kann der Firmenadmin **Verbindung trennen** wählen und den Zugriff bei Google widerrufen.

### Einmalige Einrichtung bei Google

1. In der [Google Cloud Console](https://console.cloud.google.com/) das Projekt für SchaltBase erstellen oder auswählen. Unter **APIs und Dienste → Bibliothek** die **Google Drive API** aktivieren.
2. **Google Auth Platform → Branding → Erste Schritte** öffnen. Als App-Name **SchaltBase** angeben. Eine angebotene Supportadresse wählen, **Extern** als Zielgruppe einstellen und eine erreichbare Kontaktadresse eintragen. Für den Test den Veröffentlichungsstatus **Test** beibehalten.
3. Im Branding die autorisierte Domain `schaltbase.ch`, die Homepage `https://schaltbase.ch/` und die Datenschutzerklärung `https://schaltbase.ch/datenschutz.html` hinterlegen. Vor der Freigabe mit einem Projektinhaber oder -bearbeiter die Domain in der [Google Search Console](https://search.google.com/search-console/) bestätigen.
4. Unter **Zielgruppe → Testnutzer** das Google-Konto hinzufügen, dessen Drive für den Test verwendet wird. Unter **Datenzugriff → Bereiche hinzufügen oder entfernen** den Bereich `https://www.googleapis.com/auth/drive` eintragen und speichern. Die aktuelle Ordnerauswahl liest auch vorhandene Dateien des Betriebs. Die Umstellung auf `drive.file` setzt eine Anpassung dieser Funktion voraus.
5. **Clients → Client erstellen → Webanwendung** wählen. Unter **Autorisierte Weiterleitungs-URIs** die Rücksprungadresse eintragen. Die JavaScript-Quellen können für diese serverseitige Anmeldung leer bleiben. Die **Client-ID** und das **Client-Secret** sicher hinterlegen.
6. Für externe Testnutzer läuft die Erneuerungsberechtigung bei diesem Zugriff normalerweise nach sieben Tagen ab. Für externe Kunden vorab den Zugriffsumfang und die [Google-Anforderungen für eingeschränkte Zugriffsbereiche](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification) prüfen. Für diesen serverseitigen Zugriff sind vorbehaltlich Ausnahmen eine Verifizierung und eine jährliche unabhängige Sicherheitsprüfung einzuplanen. Kosten vor der Freigabe klären. Den öffentlichen Auftritt und Datenschutz prüfen, die Nutzung begründen und die verlangte Videodemonstration im Verifizierungscenter bereitstellen.

[Google zur Zustimmung](https://developers.google.com/workspace/guides/configure-oauth-consent) · [Webclient](https://developers.google.com/workspace/guides/create-credentials) · [Drive-Berechtigungen](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) · [Gültigkeit der Anmeldung](https://developers.google.com/identity/protocols/oauth2#expiration)

## Bei Infomaniak hinterlegen

Die folgenden Schritte gelten für die Web-App mit Node.js 24 in `/srv/customer/sites/schaltbase.ch`. Die bestehende Website, Mail-Startdatei, Datenbank und Startparameter beibehalten. Falls bereits ein Schlüssel `SCHALTBASE_DRIVE_KEY` eingerichtet ist, diesen zuerst geschützt übernehmen. Eine neue Schlüsseldatei kann bestehende Verbindungen nicht entschlüsseln.

1. **Web Hosting → schaltbase.ch → Dashboard → SSH-Konsole öffnen**. Den vollständigen Block in Bash einfügen. Erst bei der jeweiligen Abfrage die Client-ID und den geheimen Wert eingeben. Bei leerer Client-ID bleibt der Anbieter unverändert. Während der Secret-Eingabe erscheinen keine Zeichen.
2. Der Block erzeugt beim ersten Mal den Schlüssel und behält ihn bei weiteren Durchläufen bei. Er ersetzt nur die eingegebenen Anbieter. Ein Überspringen beider Eingaben richtet keinen neuen Anbieter ein. Die gespeicherte Datei verschlüsselt und getrennt von der Datenbank sichern. Keine Zugangsdaten in Chat, Git, Screenshots oder das Startfeld kopieren.

```bash
cd /srv/customer/sites/schaltbase.ch && (
  set +x
  set -e
  umask 077
  mkdir -p ../.schaltbase-cloud
  cd ../.schaltbase-cloud
  chmod 700 .
  f=$(mktemp .cloud.XXXXXX)
  trap 'rm -f "$f"' EXIT
  if [ -e cloud.env ]; then
    cat cloud.env > "$f"
  else
    key=$(openssl rand -base64 32)
    printf 'SCHALTBASE_DRIVE_KEY=%s\n' "$key" > "$f"
  fi
  for p in MICROSOFT GOOGLE; do
    IFS= read -rp "$p Client-ID (Enter = überspringen): " id </dev/tty
    [ -n "$id" ] || continue
    IFS= read -rsp "$p Secret (unsichtbar): " secret </dev/tty
    echo
    [[ $id =~ ^[a-zA-Z0-9._-]+$ && -n $secret && $secret != *"'"* ]] || exit 1
    sed -i "/^SCHALTBASE_${p}_CLIENT_/d" "$f"
    printf "SCHALTBASE_%s_CLIENT_ID='%s'\nSCHALTBASE_%s_CLIENT_SECRET='%s'\n" "$p" "$id" "$p" "$secret" >> "$f"
  done
  node --env-file="$f" -e 'if (Buffer.from(process.env.SCHALTBASE_DRIVE_KEY || "", "base64").length !== 32) process.exit(1)'
  mv "$f" cloud.env
  echo "Cloud-Konfiguration gespeichert"
)
```

3. Unter **Erweitert → Node.js → Ausführungsbefehl** prüfen, dass `APP_ORIGIN=https://schaltbase.ch` gesetzt ist. Nur den Aufruf `node server/start.mjs` oder `npm start` am Ende durch folgende Zeile ersetzen. Alle übrigen Teile des Befehls einschliesslich eines vorhandenen Starts über `sh ../.schaltbase-mail/start.sh` beibehalten.

```sh
node --env-file=../.schaltbase-cloud/cloud.env server/start.mjs
```

4. **Speichern** und im Dashboard die Node.js-Anwendung **neu starten**. Wenn später ein Clientgeheimnis erneuert wird, den Block mit der gleichen Client-ID und dem neuen Wert ausführen, den anderen Anbieter mit Enter überspringen und die Anwendung neu starten. Nach erfolgreichem Test das alte Geheimnis beim Anbieter widerrufen.
5. Ein aktiver Anmeldebutton bestätigt die lokale Konfiguration. Erst die erfolgreiche Anmeldung samt Dateitest bestätigt die Zugangsdaten. Bei deaktiviertem Button prüfen, ob der neue Startbefehl im richtigen Verzeichnis ausgeführt wurde und ob die Node.js-Version die Option `--env-file` unterstützt.

## Erster Dateitest pro Anbieter

1. Mit einer Testfirma ohne aktive Ablage starten. Ein dediziertes Konto mit möglichst eingeschränktem Zugriff und einen leeren Ordner vorbereiten. Die Freigabe beim Anbieter kann mehr als diesen Ordner umfassen. Der Zugang in SchaltBase folgt den Rechten der Mitarbeitenden in den jeweiligen Werkzeugen.
2. Als Firmenadmin mit Schreibrecht auf Offerten, Aufträge oder Regierapporte unter **Firmenportal → Projektablage → Ordnervorlage** die Ordner und Zuordnungen festlegen und **Vorlage speichern** wählen.
3. **Speicherort → Speicher wählen**. Bei SharePoint zuerst die Website wie `https://firma.sharepoint.com/sites/Projekte` angeben. **Anmelden & Ordner wählen** anklicken, beim Anbieter das Konto bestätigen und den Zielordner auswählen. Bei SharePoint zuvor die Bibliothek wählen, bei Google die eigene oder geteilte Ablage. Mit **Diesen Ordner verwenden** bestätigen.
4. Eine nummerierte Offerte speichern, ändern und die aktualisierte PDF im Zielordner prüfen. Ein Testbild ablegen. Die genehmigte Offerte in einen Auftrag übernehmen und prüfen, ob Dateien und Ordner mitgezogen sind. Einen Nachweis je Anlage speichern, das Bild herunterladen und die Rechte mit einem zweiten SchaltBase-Benutzer prüfen. Nach einem Neustart erneut auf die Testdatei zugreifen.
5. **Verbindung trennen** stoppt die Ablage. Für einen vollständigen Widerruf auch beim Anbieter die Freigabe entziehen. Externe Kopien bleiben erhalten. Ein späterer Anbieterwechsel migriert vorhandene Dateien nicht. Weitere Hinweise zu [Ordnern und Aufbewahrung](PROJEKTABLAGE.md).
