// Fictional public examples; no sessions, company records or API calls.
import {icon} from './tool-icons.mjs';
export const workflowExample = Object.freeze({initial:24,required:6,remaining:18,barLength:6000,cutLength:1500,count:4,kerf:3,rests:[1491,4497]});
const badge=(text,tone='ok')=>`<span class="flow-badge ${tone}">${text}</span>`;
const row=(name,detail,value)=>`<div class="flow-row"><div><strong>${name}</strong><small>${detail}</small></div><b>${value}</b></div>`;
const top=(label,title,status)=>`<div class="flow-head"><div><p>${label}</p><h4>${title}</h4></div>${status||''}</div>`;
const note=(text,tone='')=>`<div class="flow-note ${tone}">${text}</div>`;
const bar=(cuts,rest)=>`<div class="flow-bar" aria-label="${cuts} Stück à 1500 mm, Rest ${rest} mm">${Array.from({length:cuts},()=>'<span style="flex:1500">1500</span><i style="flex:3" title="3 mm Schnitt"></i>').join('')}<b style="flex:${rest}">${rest} mm</b></div>`;
export const quotePositions = [
 {label:'Wandschrank', detail:'800 × 600 × 250 mm', quantity:1, unitPrice:680},
 {label:'FI/LS 1P+N', detail:'B13 · 30 mA', quantity:2, unitPrice:64},
 {label:'FI/LS 3P+N', detail:'C16 · 30 mA', quantity:1, unitPrice:185},
 {label:'LS 1P', detail:'B13', quantity:6, unitPrice:14},
 {label:'LS 3P', detail:'C16', quantity:2, unitPrice:42},
 {label:'Montage', detail:'', quantity:2, unit:'h', unitPrice:95},
];
const francs = new Intl.NumberFormat('de-CH', {minimumFractionDigits:2, maximumFractionDigits:2});
export const quoteTotal = 'CHF ' + francs.format(quotePositions.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0));

function quoteItems() {
 const rows = quotePositions.map(({label, detail, quantity, unit, unitPrice}) => {
  const spec = detail ? ` <small>${detail}</small>` : '';
  const amount = `${quantity}${unit ? ' ' + unit : ''} × ${francs.format(unitPrice)}`;
  return `<tr><th scope="row"><strong>${label}</strong>${spec}</th><td>${amount}</td><td>${francs.format(quantity * unitPrice)}</td></tr>`;
 }).join('');
 return `<table class="quote-items" aria-label="Offertpositionen UV Werkstatt in Franken"><thead><tr><th scope="col">Position</th><th scope="col">Menge × Ansatz</th><th scope="col">Betrag CHF</th></tr></thead><tbody>${rows}</tbody></table>
 <div class="flow-total"><span>Total exkl. MwSt.</span><strong>${quoteTotal}</strong></div>`;
}
// The generated product page and its playback start with the same example.
const productSlides={
 auftraege:['quote','order','received'],
 einsatzplanung:['team','delivery','schedule'],
 lager:['inventory','cuts','remnants'],
 lieferscheine:['slip','parcel','receipt']
};
export function productScene(id,index){
 const name=productSlides[id]?.[index];
 if(name)return workflowScene(name);
}
const parcelAddress='<span translate="no"><strong>Elektro Linde AG</strong><br>Jana Müller<br>Lindenstrasse 14<br>8003 Zürich</span>';
const parcelWindow=`<div class="parcel-pocket">
 <strong>Lieferschein</strong>
 <div class="parcel-address">${parcelAddress}</div>
 <span translate="no">${icon('truck')}LS-00042</span>
</div>`;
const receiptSignature=`<div class="receipt-signature">
 <span>Empfang bestätigt</span>
 <svg class="preview-signature" viewBox="0 0 180 60" aria-hidden="true"><path d="M8 47Q32 2 35 15L20 49M15 36L43 33Q64 7 56 25T41 48Q60 20 70 33T91 31Q72 61 112 37T164 32M50 52L166 45" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>
 <strong translate="no">Alex Meier</strong>
</div>`;
export function workflowScene(name){
 const e=workflowExample;
 const scenes={
  slip:()=>top('LS-00042','Paketversand',badge('Ohne Auftrag','neutral'))+
   `<div class="parcel-recipient">${parcelAddress}</div>`+
   row('Hilfskontakt','2-polig','12 Stk.')+row('Beschriftungsstreifen','24 × 6 mm','3 Stk.')+
   note('Ohne Unterschrift · Sichttasche C5'),
  parcel:()=>top('LS-00042','Sichttasche C5',badge('Druckbereit'))+
   parcelWindow+note('PDF im Ordner «Lieferscheine» gespeichert.'),
  receipt:()=>top('LS-00043','Umbau Lagerhalle',badge('Unterschrieben'))+
   row('Hauptverteilung','AU-0100-100000','1 Stk.')+
   receiptSignature+note('Unterschriebenes PDF im Auftragsordner aktualisiert.'),
  team:()=>top('EINSATZPLANUNG','Team verwalten')+row('Werkstatt 01','Schaltanlagenbau',badge('W1','neutral'))+row('Montage 01','Montage',badge('M1'))+row('Service 01','Kundendienst',badge('S1','pending')),
  delivery:()=>top('LIEFERPLAN','Umbau Lagerhalle',badge('Lieferung','neutral'))+row('Auftrag','AU-0100-100000','Mittwoch')+row('Werkstatt 01','Schaltanlagenbau',badge('08:00 – 11:00','neutral'))+row('Montage 01','Montage',badge('08:00 – 11:00')),
  schedule:()=>top('MITARBEITERPLAN','Umbau Lagerhalle')+`<div class="flow-schedule"><b></b><b>Mo</b><b>Di</b><b>Mi</b><strong>Werkstatt 01</strong><span>Verdrahtung</span><span>Lieferung</span><strong>Montage 01</strong><span>Montage</span><span>Lieferung</span></div>`+note('Ein Termin für beide Mitarbeitenden.'),
  estimate:()=>top('OFFERTE AN-00104','UV Werkstatt',badge('In Bearbeitung','neutral'))+quoteItems(),
  quote:()=>top('OFFERTE AN-00104','UV Werkstatt',badge('Genehmigt'))+quoteItems()+`<div class="flow-bottom"><span class="flow-action">Auftrag erstellen</span><small>Bestand noch unverändert</small></div>`,
  order:()=>top('AUFTRAG AU-00028','Auftrag erstellt.',badge('Gespeichert'))+`<div class="flow-document"><div><span class="flow-doc-icon">AB</span><strong>Auftragsbestätigung<small>UV Werkstatt</small></strong></div><span>PDF</span></div>`+row('Offerte AN-00104','UV Werkstatt · exkl. MwSt.',quoteTotal)+row('Lagerbuchung','6 LS 1P B13 automatisch abgebucht','24 → 18')+note('Angeliefertes Material ausstehend · 0 von 2 Geräten','pending'),
  booking:()=>top('LAGER / ABGEBUCHTE AUFTRÄGE','AU-00028',badge('Gebucht'))+`<div class="flow-counter"><div><span>Vorher</span><strong>24</strong></div><div class="flow-deduction"><span>Auftrag</span><strong>−6</strong></div><div><span>Jetzt im Lager</span><strong>${e.remaining}<small> Stück</small></strong></div></div>`+row('LS 1P · B13','UV Werkstatt · aus dem Lager','6 Stk.')+note('Beim Eröffnen des Auftrags wurden die sechs LS vom Bestand abgezogen.'),
  proofs:()=>top('AUFTRAG AU-00028','UV Werkstatt',badge('T-2026-0001','neutral'))+row('Stücknachweis','Prüfungen und Messwerte',badge('Zur Unterschrift','neutral'))+row('Bauartnachweis','Verfahren und Belege',badge('Zur Unterschrift','neutral'))+row('Konformitätserklärung','Freigabe zur Unterschrift',badge('Offen','pending')),
  supplied:()=>top('AUFTRAG / ANGELIEFERTES MATERIAL','Noch nicht vollständig.',badge('Ausstehend','pending'))+row('Leistungsschalter vom Kunden','Erwartet: 2 Stück','1 / 2')+`<div class="flow-receipts"><span class="received">✓ 1 Stück erhalten</span><span>1 Stück ausstehend</span></div>`+note('Teilmenge erfassen und speichern. Die offene Menge bleibt am Auftrag rot sichtbar.','pending'),
  received:()=>top('AUFTRAG / ANGELIEFERTES MATERIAL','Alles angekommen.',badge('Vollständig'))+row('Leistungsschalter vom Kunden','Erwartet: 2 Stück','2 / 2')+`<div class="flow-receipts"><span class="received">✓ 2 Stück erhalten</span></div><div class="flow-complete"><span>✓</span><div><strong>Angeliefertes Material vollständig</strong><p>Alle vorgesehenen Kundenpositionen sind eingetroffen.</p></div></div>`,
  inventory:()=>top('LAGER / ARTIKELBESTAND','Alles an seinem Platz.',badge('Firmenbestand','neutral'))+row('Leitungsschutzschalter','LS 1P · B13 · Stückartikel',badge('24 Stk.'))+row('DIN-Schiene','DIN-35 · 2 Stangen à 6000 mm',badge('12 m'))+row('FI/LS 1P+N','B13 · 30 mA · Bedarf: 2 Stück',badge('2 fehlen','pending'))+note('Artikel aus eurem Katalog oder manuell erfassen. Lagerplätze lassen sich optional einschalten.'),
  cuts:()=>top('ZUSCHNITTBEISPIEL · SBR & AUFBAU','Stückzahlen schon erfasst.',badge('Zuschnitt','neutral'))+`<div class="flow-cut-order"><strong>4 <small>Stück</small> × 1500 <small>mm</small></strong><p>Schienen aus der Offerte direkt übernehmen.</p></div>`+row('Stangenlänge','2 ganze Stangen im Lager','6000 mm')+row('Schnittbreite','Im Lagerartikel einstellbar','3 mm')+note('Vier Stück passen wegen der Schnittbreite nicht auf eine 6-m-Stange.'),
  remnants:()=>top('LAGER / ZUSCHNITT ZUM AUFTRAG','Jeder Schnitt zählt.',badge('2 Stangen'))+`<div class="flow-cut-plan"><p>Stange 1 · drei Zuschnitte</p>${bar(3,1491)}<p>Stange 2 · ein Zuschnitt</p>${bar(1,4497)}</div><div class="flow-legend"><span>Blau: Zuschnitte</span><span>Grün: Reststücke</span></div>`+row('6 m Zuschnitte · 12 mm Schnittverlust','Reststücke: 1491 mm + 4497 mm','5,988 m Rest')+note('Die berechneten Reste bleiben im Bestand und werden bei weiteren Zuschnitten berücksichtigt.'),
  hero:()=>top('OFFERTE · AUFTRAG · LAGER','Ein Auftrag. Alles verbunden.',badge('AU-00028'))+`<div class="flow-hero-order"><span class="flow-doc-icon">AB</span><div><strong>UV Werkstatt</strong><small>Offerte AN-00104</small></div><b>✓</b></div><div class="flow-hero-stock"><span>Leitungsschutzschalter</span><div><s>24</s><strong>18 <small>Stück</small></strong><b>−6</b></div><p>Beim Erstellen des Auftrags automatisch abgebucht.</p></div>`+note('Auftragsbestätigung und Lagerauszug bereit.')
 };
 const isQuote = name === 'estimate' || name === 'quote';
 return `<div class="flow-scene${isQuote ? ' quote-sheet' : ''}">${scenes[name]()}</div>`;
}
export const workflowClips={
 orders:{title:'Aus einer Zusage wird ein Auftrag.',description:'Die genehmigte Offerte wird zum Auftrag mit eigener Nummer und Auftragsbestätigung. Gleichzeitig wird vorhandenes, zugeordnetes Material aus eurem Lager abgebucht.',steps:[
 ['quote','Genehmigte Offerte übernehmen','Kunde, Positionen und Preise sind bereits erfasst.'],
 ['order','Auftrag erstellen','Auftragsbestätigung und Lagerbuchung entstehen zusammen.'],
 ['booking','Lagerbuchung nachvollziehen','24 Stück vorhanden, 6 verwendet, 18 verbleiben.'],
 ['supplied','Kundenmaterial verfolgen','Teillieferungen erfassen; fehlendes Material bleibt sichtbar.'],
 ['received','Lieferung vervollständigen','Sind alle Kundenpositionen da, wird der Status grün.'],
 ['proofs','Anlagennachweise prüfen','Offene Dokumente erkennen und die Nachweise mit Unterschrift und Firmenstempel als PDF ausgeben.']]},
 planning:{title:'Eine Lieferung, zwei Pläne.',description:'Im Lieferplan siehst du die nächsten Lieferungen, Montagen und Umbauten. Teile das Team direkt ein und prüfe die Woche im Mitarbeiterplan.',steps:[
 ['team','Team anlegen','Wähle für jede Person eine eigene Farbe.'],
 ['delivery','Lieferung einteilen','Wähle den Termin aus dem Auftrag oder erstelle einen eigenen Eintrag.'],
 ['schedule','Woche prüfen','Die Lieferung steht für beide Personen im Mitarbeiterplan.']]},
 inventory:{title:'Bestand im Blick. Bis zum letzten Schnitt.',description:'Geräte, Platten und Schienen aus eurem Artikelstamm oder manuell erfassen. Schon in der Offerte seht ihr verfügbare Mengen und Fehlmengen. Gebucht wird beim Erstellen des Auftrags.',steps:[
 ['inventory','Bestand und Fehlmengen sehen','Der Lagerbestand gehört eurer Firma. Lagerplätze sind optional.'],
 ['cuts','Längen aus der Offerte nutzen','SBR und Aufbau dynamisch liefern Stückzahlen und Schnittlängen.'],
 ['remnants','Schnittbreite berücksichtigen','4 × 1500 mm benötigen bei 3 mm Schnittbreite zwei 6-m-Stangen.'],
 ['booking','Auszug zum Auftrag öffnen','Unter «Abgebuchte Aufträge» bleibt die Materialverwendung sichtbar.']]}
};
