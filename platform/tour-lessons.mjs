import {swissDay,mayReadTool} from './model.mjs';
import {templateTools} from './workshop-model.mjs';

const click=(target,title,text)=>({kind:'click',target,title,text});
const view=(target,title,text)=>({kind:'view',target,title,text});
const edit=(title,text,values,match=false)=>({kind:'edit',target:Object.keys(values)[0],title,text,values,match});
const project='Verteilung Werkstatt',customer='SchaltBase Demo';
// Use only one template and only if this employee could also edit it at work.
export const practiceTemplateKey=p=>Object.keys(templateTools).find(k=>p[k]==='write');
function workshopSteps(tool){
 if(!tool)return [];
 const steps=[view('.ws-context','Standard oder Firmenvorlage','Im Firmenportal findest du die Werkstattvorlagen. Hier übst du an einer Kopie des Standards.')];
 if(tool==='rails'){
  steps.push(edit('Schiene umbenennen','Ändere die Bezeichnung der ersten Schiene. Grundmass und Abzug bleiben gleich.',{'[data-ws-path="profiles.0.rows.0.label"]':'Seitenprofil Demo'}));
 }else if(tool==='wireColors'){
  steps.push(edit('Kategorie benennen','Gib der ersten Drahtfarbengruppe einen eigenen Namen.',{'[data-ws-path="groups.0.name"]':'Steuerung Demo'}));
 }else if(tool==='ew'||tool==='spacing'){
  steps.push(click('[data-ws-action="folder-add"]','Ordner hinzufügen','Lege einen Ordner für die Unterlagen an. In der Übung werden keine Dateien hochgeladen.'),
   edit('Ordner benennen','Trage einen Namen ein. Im Betrieb kannst du hier anschliessend die passenden Unterlagen hinzufügen.',{'[data-ws-path="folders.0.name"]':'SchaltBase Demo'}));
 }else if(tool==='copper'){
  steps.push(click('[data-ws-visible="0"]','Sichtbarkeit ändern','Blende die erste Position aus. Sie bleibt in der Vorlage gespeichert.'));
 }else if(tool==='smissline'){
  steps.push(click('.ws-position summary','Position öffnen','Öffne die erste Position, um die Artikelangaben zu sehen.'),
   edit('Bestellnummer eintragen','Ergänze die Bestellnummer für die erste Ausführung. Die technischen Werte bleiben gleich.',{'[data-ws-path="rows.0.order100"]':'DEMO-01'}));
 }
 return [...steps,
  click('.ws-footer [type="submit"]','Firmenvorlage speichern','Speichere deine Übungskopie. Die echte Firmenvorlage bleibt unverändert.'),
  view('.ws-context','Vorlage prüfen','Die Anzeige wechselt auf «Eigene Firmenvorlage». Im Betrieb sehen Mitarbeitende die Änderungen beim nächsten Öffnen des Werkzeugs.')];
}
export function lessonSteps(key,p){
 if(key==='workshopTemplates')return workshopSteps(practiceTemplateKey(p));
 const write=p[key]==='write',orders=mayReadTool('orders',p.orders);
 if(!mayReadTool(key,p[key]))return [];
 const lessons={
  offers:[
   write?click('#new','Neue Offerte anlegen','Klicke auf «Neue Offerte». Du übst mit einer eigenen Beispielnummer.'):
    click('[data-offer]','Offerte öffnen','Öffne die Beispielofferte über ihre Nummer.'),
   write?edit('Kunde und Projekt','Trage den Kunden und das Projekt ein. Änderungen werden in dieser Übung nur vorübergehend gespeichert.',{
    '#meta [data-field=customer]':customer,'#meta [data-field=project]':project
   }):view('#meta','Angebotsdaten prüfen','Kontrolliere Kunde, Projekt und Gültigkeit.'),
   write&&click('[data-tab=offerExport]','Arbeitspreis vorbereiten','Öffne «Kalkulation & Export», um den Stundensatz vor der ersten Position festzulegen.'),
   write&&edit('Stundensatz einsetzen','Trage CHF 100 pro Stunde ein. Bei zwei Geräten mit je 15 Minuten kommen CHF 50 Arbeit zum Material hinzu.',{'#pricing [data-field=rate]':'100'}),
   click('[data-tab=offerPlants]','Anlagen und Positionen','Öffne den Reiter «Anlagen & Positionen». Eine Offerte kann mehrere Verteilungen enthalten.'),
   click('[data-plant]','Hauptverteilung öffnen','Öffne die erste Anlage. Hier stehen Schranktyp und Abmessungen für die gesamte Verteilung.'),
   click('[data-part]','Feld auswählen','Öffne «Feld 1». Die Positionen werden diesem Anlagenteil zugeordnet.'),
   write&&click('#manual','Freie Position hinzufügen','Klicke auf «Freie Position». Damit kannst du auch Material ohne Artikelstamm kalkulieren.'),
   write?edit('Material und Arbeitszeit','Erfasse Bezeichnung, Menge, Stückpreis und Minuten pro Stück. Das Beispiel rechnet mit zwei FI/LS zu je CHF 65 und 15 Minuten Einbauzeit.',{
    '#items [data-field=name]':'FI/LS 1P+N','#items [data-field=qty]':'2','#items [data-field=price]':'65','#items [data-field=minutes]':'15'
   }):view('#items','Einzelpositionen prüfen','Vergleiche Menge, Preis und Einbauzeit pro Stück.'),
   click('#partDrawer .close-drawer','Zurück zur Anlage','Schliesse das Feld oben mit dem Kreuz.'),
   click('#plantDrawer .close-drawer','Zurück zur Offerte','Schliesse jetzt die Hauptverteilung.'),
   click('[data-tab=offerExport]','Kalkulation öffnen','Wechsle zu «Kalkulation & Export».'),
   view('#totals','Gesamtpreis prüfen','Vergleiche den Betrag vor und nach MWST. Im Beispiel ergeben CHF 130 Material und CHF 50 Arbeit insgesamt CHF 180 netto.'),
   view('#offerPreview','Offerte kontrollieren',write?'Prüfe die Vorschau. Im Betrieb kannst du hier ein PDF oder einen E-Mail-Entwurf erstellen.':'Vergleiche die Vorschau mit den Angebotsdaten und den Positionen.'),
   write&&p.orders==='write'&&click('[data-tab=offerData]','Angebotsdaten öffnen','Die Zusage liegt im Beispiel vor. Wechsle zu den Angebotsdaten.'),
   write&&p.orders==='write'&&edit('Offerte genehmigen','Wähle im Offertenstatus «Genehmigt». Erst damit wird die Auftragserstellung freigegeben.',{'#offerStatus':'approved'},true),
   write&&p.orders==='write'&&{...click('#createOrder','Auftrag erstellen','Klicke auf «Auftrag erstellen». Kunde, Anlage und kalkulierte Positionen werden in den Übungsauftrag übernommen.'),convert:true},
   write&&p.orders==='write'&&view('#orderHint','Übungsauftrag erstellt','AU-DEMO-01 enthält die Daten der genehmigten Offerte. Im Betrieb findest du die Bestätigung unter Aufträge.')
  ],
  orders:[
   click('.document-open','Auftrag öffnen','Öffne AU-DEMO-01. Die bestätigten Positionen und Preise stammen aus der genehmigten Offerte.'),
   write&&edit('Auftrag einplanen','Wähle «In Bearbeitung» und setze einen Liefertermin. Im Beispiel liegt er in zwei Wochen.',{
    '#orderState':'progress','#deliveryDate':swissDay(new Date(Date.now()+14*86400000))
   }),
   write&&click('#saveOrder','Angaben speichern','Speichere den Bearbeitungsstand und den Liefertermin im Übungsauftrag.'),
   view('#documentPreview','Auftragsbestätigung prüfen','Kontrolliere die Auftragsnummer, den Termin und die übernommenen Positionen in der Vorschau.'),
   p.reports==='write'&&view('.order-new-report','Zum Regierapport','Hier erstellst du einen Rapport direkt zum Auftrag. Im Rapport kannst du den Auftrag auch nachträglich auswählen.')
  ],
  reports:[
   write?click('#newReport','Regierapport anlegen','Klicke auf «Neuer Regierapport». Die Rapportnummer ist unabhängig von der Auftragsnummer.'):
    click('#reportList [data-open]','Regierapport öffnen','Öffne den Beispielrapport und kontrolliere die erfassten Tätigkeiten.'),
   write&&(orders?edit('Auftrag zuordnen','Wähle AU-DEMO-01. Kunde und Projekt werden übernommen. Im Betrieb kannst du einen Rapport auch ohne Auftrag erfassen.',{'[name=orderId]':'order-example'},true):
    edit('Kunde und Projekt eintragen','Erfasse den Kunden und das Projekt für die ausgeführten Arbeiten.',{'[name=customer]':customer,'[name=project]':project})),
   write?edit('Arbeit erfassen','Trage zwei Stunden und die ausgeführte Tätigkeit ein. Über «Tätigkeit hinzufügen» erfasst du weitere Personen oder Tage.',{
    '[name=w0_hours]':'2','[name=w0_activity]':'Verdrahtung geprüft'
   }):view('.report-work-row','Arbeitszeit prüfen','Jede Zeile zeigt Datum, Person, Zeit und Tätigkeit.'),
   write&&click('#addMaterial','Material hinzufügen','Lege eine Zeile für das verbaute Material an.'),
   write&&edit('Material und Menge','Ergänze die Bezeichnung und die verbaute Menge. Die Einheit ist bereits auf Stück eingestellt.',{
    '[name=m0_description]':'FI/LS 1P+N','[name=m0_quantity]':'2'
   }),
   write&&edit('Anfahrt ergänzen','Erfasse die gesamte Fahrstrecke und die Fahrzeit getrennt von den Arbeitsstunden.',{'[name=km]':'20','[name=travelHours]':'0.5'}),
   view('#reportTotals','Aufwand kontrollieren','Vergleiche Arbeitsstunden, Kilometer und Fahrzeit vor dem Abschluss.'),
   write&&click('#saveReport','Entwurf speichern','Speichere den Rapport als Übungsentwurf. Du kannst den Entwurf im Betrieb bis zur Unterschrift bearbeiten.'),
   write&&view('#signReport','Entwurf erstellt','Hier folgt im Betrieb die Kundenunterschrift. Sie sperrt die Angaben. In der Übung bleibt der Rapport ohne Unterschrift.')
  ],
  customers:write?[
   click('#newCustomer','Kunde anlegen','Öffne das Formular für eine neue Firma.'),
   edit('Firmendaten eingeben','Trage den Firmennamen und den Ort ein.',{'[name=company_name]':customer,'[name=company_city]':'Luzern'}),
   click('#addCustomerContact','Kontakt hinzufügen','Lege eine Kontaktperson direkt bei der Firma an.'),
   edit('Kontakt erfassen','Trage die Ansprechperson und ihre E-Mail-Adresse ein. Diese Adresse kann für den E-Mail-Entwurf übernommen werden.',{'[name=contact_0_name]':'Werkstatt','[name=contact_0_email]':'werkstatt@example.org'}),
   click('#customerForm [type=submit]','Kunde speichern','Speichere die Firma mit ihrem Kontakt in der Übung.'),
   view('#customerEditorTitle','Kunde erfasst','Bei der nächsten Auswahl kannst du zuerst die Firma und dann eine ihrer Kontaktpersonen wählen.')
  ]:[
   click('[data-customer]','Firma öffnen','Klicke auf die Firma, um ihre Kontaktpersonen zu sehen.'),
   view('.customer-contact','Ansprechperson finden','Hier stehen die Kontaktdaten der ausgewählten Person.')
  ],
  planning:write?[
   click('#month','Lieferplan öffnen','Wechsle vom Einsatzplan zum Lieferplan. Hier übst du eine Lieferung mit Fahrzeug und Team.'),
   click('#create','Termin planen','Lege eine neue Lieferung an. Du kannst sie direkt einem Auftrag zuordnen oder eine eigene Bezeichnung eintragen.'),
   orders?edit('Auftrag auswählen','Wähle AU-DEMO-01. Bei mehreren Anlagen kannst du die gelieferte Anlage separat auswählen.',{'#order':'order-example'},true):
    edit('Lieferung benennen','Gib die Bezeichnung der Lieferung ein.',{'#jobTitle':'Verteilung Werkstatt'}),
   edit('Status und Fahrzeug','Reserviere den Transporter und setze den Lieferstatus auf «Bestätigt».',{'#statusId':'confirmed','#vehicleId':'van'},true),
   click('#assign input[value=member0]','Team zuweisen','Markiere Team 01. Die Lieferung erscheint dadurch auch im persönlichen Einsatzplan.'),
   click('#bookingForm [type=submit]','Lieferung speichern','Speichere die Lieferung. Die Reservierung gilt nur für die Übung.'),
   view('#calendar [data-event]','Lieferung prüfen','Im Lieferplan siehst du den Status und die eingeteilte Person.'),
   click('#week','Zurück zum Einsatzplan','Wechsle in den Einsatzplan und prüfe den Eintrag von Team 01.'),
   view('#calendar [data-event]','Einsatz übernommen','Die gleiche Lieferung ist bei Team 01 sichtbar. Du brauchst sie nur einmal zu erfassen.')
  ]:[
   view('#period','Zeitraum lesen','Hier steht der gewählte Zeitraum. Mit den Pfeilen wechselst du die Woche.'),
   click('#calendar [data-event]','Einsatz finden','Öffne einen Eintrag im Plan, um die Einsatzdetails zu sehen.'),
   view('#bookingForm','Einsatzdetails','Hier siehst du den Zeitraum und die Details deiner Zuteilung. Mit Leserecht kannst du den Termin prüfen.')
  ],
  rails:[
   edit('Einbaumasse eingeben','Trage Breite und Höhe des Schranks in Millimetern ein. Die Übung nutzt das Standardprofil.',{'#width':'800','#height':'1600'}),
   edit('Stückzahl eintragen','Setze die Menge beim ersten Profil auf zwei. Die Länge berechnet sich aus den Schrankmassen und den Abzügen der Vorlage.',{'#qty0':'2'}),
   view('#meters','Zuschnitt kontrollieren','Hier siehst du den Gesamtbedarf in Metern. Vergleiche ihn mit der Länge pro Stück in der Tabelle.')
  ],
  wires:[
   edit('Strom eingeben','Gib zum Beispiel 63 A für die ausgewählte Litzenart ein.',{'#litAmp':'63'}),
   view('#litResult','Tabellenwert ablesen','Vergleiche das Ergebnis mit der markierten Zeile. Prüfe die tatsächlichen Einbaubedingungen vor der Auslegung.')
  ],
  copper:[
   edit('Kupferschiene suchen','Gib 250 A ein. Die Übung verwendet die Standardtabelle.',{'#cuAmp':'250'}),
   view('#cuResult','Abmessungen vergleichen','Prüfe den Vorschlag und vergleiche die Stromwerte für die verschiedenen Einbaulagen.')
  ],
  smissline:[
   edit('Platzbedarf eingeben','Trage 24 Platzeinheiten ein. Berücksichtige in deinem Projekt auch Einspeisung und Reserve.',{'#abbSlots':'24'}),
   view('#abbResult','Stecksockel ablesen','Prüfe die vorgeschlagenen Stecksockel und die Gesamtlänge. Hier gilt die Standardtabelle.')
  ],
  uniway:[
   edit('Systemlänge berechnen','Trage den Platzbedarf ein. Im Beispiel sind es 24 Platzeinheiten.',{'#uniwayUnits':'24'}),
   view('#uniwayResult','Längen vergleichen','Unterscheide die Länge des Systems von der benötigten Kupferlänge.')
  ],
  inventory:[
   write&&click('#newStock','Lagerartikel anlegen','Öffne das Formular für einen neuen Artikel.'),
   write&&edit('Artikel kennzeichnen','Erfasse Artikelnummer und Bezeichnung. Die Einheit muss mit der Offertposition übereinstimmen.',{'#stockForm [name=article]':'DEMO-01','#stockForm [name=name]':'FI/LS 1P+N'}),
   write&&edit('Bestand eintragen','Setze den Mindestbestand auf fünf und den aktuellen Bestand auf drei Stück.',{'#stockForm [name=minimum]':'5','#stockForm [name=quantity]':'3'}),
   write&&click('#stockForm [type=submit]','Bestand speichern','Prüfe den Buchungsgrund und speichere den Beispielbestand.'),
   view('[data-item]','Nachschub prüfen','Wenn der Bestand den Mindestbestand erreicht oder unterschreitet, siehst du beim Artikel einen Hinweis.')
  ]
 };
 return (lessons[key]||[]).filter(Boolean);
}
