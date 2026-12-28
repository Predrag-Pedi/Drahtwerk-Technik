// Orientation steps only highlight existing controls. Workflows use separate practice documents.
export function tourSteps(key,permissions,inEditor=false){
 const write=permissions[key]==='write';
 const steps={
  dashboard:[
   ['.sb-help','Willkommen bei SchaltBase','Du bestimmst das Tempo. Probiere die markierten Schritte aus oder lass sie dir vormachen. Die Übungen verwenden nur Beispieldaten. Über das Fragezeichen kannst du jederzeit neu starten.'],
   ['#toolSearch','Schnell finden','Suche nach einem Werkzeug. Freigegebene Projekte findest du auch über ihre Nummer.'],
   ['.workspace-heading','Favoriten einrichten','Über Anpassen legst du fest, welche Werkzeuge auf deiner Startseite oben stehen.'],
   ['.account-menu summary','Dein Konto','Öffne hier dein Profil. Je nach Berechtigung findest du hier auch die Einstellungen für deinen Betrieb.']
  ],
  offers:[
   ['#offerSearch','Offerten finden','Suche nach Projekt oder Nummer. Mit dem Projektfilter wechselst du zwischen eigenen und weiteren Offerten.'],
   write&&['#new','Offerte erstellen','Wähle den Kunden aus und erfasse die Anlagen. Füge je Anlage Material und Arbeitszeit hinzu. Prüfe die Ausgabe in der Vorschau.'],
   write&&permissions.orders==='write'&&['#offerList','Vom Angebot zum Auftrag','Öffne eine angenommene Offerte und erstelle daraus einen Auftrag.']
  ],
  orders:[
   ['#documentSearch','Aufträge suchen','Suche nach der Auftragsnummer und grenze die Liste mit Zeitraum und Status ein.'],
   ['#documentList','Projektunterlagen öffnen','Öffne einen Auftrag, um die Anlagen und die verknüpften Unterlagen zu sehen.'],
   write&&['.documents-library-head','Liefertermin pflegen','Öffne den Auftrag und ergänze den Liefertermin bei der betreffenden Anlage.']
  ],
  planning:permissions.planning==='own'?[
   ['#period','Deine Einsätze','Wechsle die Woche, um deine eigenen Einsätze zu sehen. Du hast persönlichen Lesezugriff.']
  ]:[
   ['#week','Mitarbeiterplan','Wechsle den Zeitraum und wähle aus, welche Mitarbeitenden du im Einsatzplan sehen möchtest.'],
   ['#month','Lieferplan','Hier siehst du Lieferungen und Montagen für das gesamte Team. Die Farben zeigen Mitarbeitende und Lieferstatus.'],
   write&&['#create','Einsatz planen','Wähle Auftrag, Tätigkeit und Mitarbeitende aus. Bei einer Lieferung kannst du die Anlage und das Fahrzeug reservieren.'],
   write&&['#managePlan','Plan einrichten','Hier verwaltest du Gruppen, Arbeitszeiten, Feiertage, Fahrzeuge und Lieferstatus.']
  ],
  reports:[
   ['#reportSearch','Rapporte finden','Suche nach einem Rapport und grenze den Bearbeitungsstand mit dem Filter ein.'],
   write&&['#newReport','Arbeit erfassen','Wähle den Kunden und bei Bedarf einen Auftrag. Ergänze Stunden, Material und Anfahrt, bevor du den Rapport unterschreiben lässt.']
  ],
  customers:[
   ['#customerSearch','Kontakte suchen','Suche nach einem Betrieb und öffne den Eintrag, um die einzelnen Kontaktpersonen zu sehen.'],
   write&&['#newCustomer','Firma anlegen','Erfasse zuerst die Firma und ihre Adresse. Ergänze danach die Kontaktpersonen mit ihren E-Mail-Adressen.']
  ],
  cad:inEditor?[
   !write&&['#showSchema','Schema und Dispo','Öffne ein Projekt. Eine Anlage kann mehrere Verteilungen mit eigenen Schema- und Dispoblättern enthalten.'],
   write&&['#showSchema','Schema zeichnen','Öffne ein Schemablatt. Links findest du die Symbole und Makros. Ein Doppelklick auf einen Text öffnet die Bearbeitung.'],
   write&&['#showDispo','Aufbau planen','Wechsle zur Dispo und vergleiche die Varianten. Prüfe Einbaumasse und Reserven, bevor du einen Aufbau übernimmst.'],
   ['#projectMenu','Projekt und Ausgaben','Hier findest du die Verteilungen, den Abgleich und die zusätzlichen Ausgabeblätter.']
  ]:[
   ['#projectSearch','Schema und Dispo','Öffne ein Projekt. Eine Anlage kann mehrere Verteilungen mit eigenen Schema- und Dispoblättern enthalten.'],
   write&&['#newProject','Mit Vorlagen zeichnen','Erstelle ein Projekt. Im Editor kannst du Abgänge per Text erfassen und Makros als eigene Firmenvorlagen speichern.'],
   write&&['#schemaPdf','Aus einem Schema starten','Wähle ein Schema-PDF. Vergleiche die Aufbauvarianten und prüfe die markierten Geräte vor der Übernahme.']
  ],
  heat:[['#heatSearch','Berechnungen finden','Suche nach einem bestehenden Projekt. Im Projekt findest du die Unterlagen und Nachweise.']],
  rails:[
   ['#width','Masse eingeben','Trage Breite, Höhe und Tiefe ein. Die gewählte Tiefe bestimmt die verfügbaren Schienenregeln.'],
   ['#railSearch','Zuschnitt planen','Filtere die Profile und trage die benötigten Mengen ein. Die Liste zeigt Längen und Gesamtbedarf.']
  ],
  wireColors:[['#wireGroup','Leiterfarben nachschlagen','Wähle die Gruppe und suche nach Leiter oder Klemme. Beachte die Vorgaben deines Betriebs.']],
  inventory:[
   ['#stockSearch','Bestand prüfen','Suche einen Artikel und nutze den Filter für knappe Bestände. Öffne einen Eintrag für die Lagerdetails.'],
   write&&['#newStock','Artikel anlegen','Hinterlege den Anfangsbestand und den Mindestbestand. Buche spätere Zu- und Abgänge beim Artikel.']
  ],
  ew:[['#search','Vorschriften finden','Suche das Elektrizitätswerk, öffne den Ordner und wähle ein PDF. Prüfe die aktuelle Fassung beim zuständigen EW.']],
  spacing:[['#folders','Aufbauabstände nachschlagen','Öffne einen Ordner und wähle eine Zeichnung oder ein PDF. Leere Ordner können über die Werkstattvorlagen befüllt werden.']],
  wires:[['#litType','Litzen auswählen','Wähle die Litzenart. Gib den gesuchten Strom ein, um passende Querschnitte in der Tabelle zu finden.']],
  copper:[['#cuAmp','Kupferschienen prüfen','Gib den Strom oder die Abmessung ein. Beachte die gewählte Tabelle und die Einbaubedingungen.']],
  smissline:[['#abbSlots','Stecksockel planen','Gib die benötigten Plätze ein und wähle den Sockeltyp. Berücksichtige Einspeisung und Reserve.']],
  uniway:[['#uniwayUnits','Systemlänge bestimmen','Trage den Platzbedarf ein und vergleiche die markierten Systemlängen in der Tabelle.']],
  workshopTemplates:[
   ['.ws-tabs','Werkstattvorlagen auswählen','Wähle das Werkzeug, dessen Vorgaben du für die Firma pflegen möchtest. Hier erscheinen nur Werkzeuge mit Schreibrecht.'],
   ['.ws-context','Standard oder Firmenvorlage','Hier siehst du, welche Vorlage aktiv ist. Passe die Werte oder Unterlagen für deinen Betrieb an.'],
   ['.ws-footer','Vorlage speichern','Speichere die Firmenvorlage, damit sie für die Mitarbeitenden gilt. Prüfe die Änderungen vor dem Speichern.']
  ],
  documents:[['#documentSettings','Dokumente einrichten','Lege je Dokument den Aufbau der Nummern und den Startwert fest. Prüfe die Vorschau vor dem Speichern.']],
  company:[['#profileForm','Firmendaten pflegen','Ergänze die Kontaktdaten und das Logo für deine Dokumente. Hier legst du auch fest, wie lange Änderungshinweise erscheinen.']],
  users:[['#main h1','Zugriffe verwalten','Öffne eine Person, um ihre Rolle und die Rechte für einzelne Werkzeuge zu prüfen. Neue Konten richtet SchaltBase ein.']],
  history:[['#main h1','Änderungen finden','Kombiniere einen Namen und eine Aktion in der Suche. Unter Ausgeführt von filterst du nach der ausführenden Person.']],
  personal:[['#main h1','Mein Konto','Hier kannst du dein Passwort ändern. Das Fragezeichen im Dashboard startet die komplette Tour erneut.']],
  portal:[['#portalNav','Firmenportal','Wähle einen Bereich der Verwaltung. Über das Fragezeichen im Dashboard kannst du die gesamte Tour starten.']]
 };
 return (steps[key]||[]).filter(Boolean);
}
