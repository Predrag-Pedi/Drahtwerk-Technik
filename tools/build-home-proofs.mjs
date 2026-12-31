// Static illustrations for the public UV Werkstatt example. Never read a tenant database.
import {readFile, writeFile} from 'node:fs/promises';
import {newProofs, validateProofs} from '../platform/proof-model.mjs';
import {proofPdf} from '../server/document-pdf.mjs';

const assets = new URL('../platform/demos/', import.meta.url);
const logo = await readFile(new URL('../schaltbase-signatur.png', assets));
const order = {
  number:'AU-00028', project:'UV Werkstatt', customer:'SchaltBase Demo',
  companyProfile:{
    name:'SchaltBase Demo', street:'MUSTER · Ohne Prüfgültigkeit', website:'schaltbase.ch',
    logo:'data:image/png;base64,' + logo.toString('base64'),
    documentLayout:{font:'lato', logoSize:38, accent:'#1953c6', footer:'MUSTER · Fiktive Angaben und Belege · Nur zur Ansicht'}
  }
};
const plant = {id:'werkstatt', name:'UV Werkstatt', type:'Wandschrank', typeNumber:'T-2026-0001',
  width:600, height:800, depth:250, ip:'IP54'};
const f = newProofs(order, plant);
Object.assign(f.common, {manufactured:'2026-12-10', productStandard:'SN EN IEC 61439-2:2021',
  ratedCurrent:'63', voltage:'400', frequency:'50'});
const demo = {person:'SchaltBase Demo', place:'Zürich'};
Object.assign(f.routine, demo, {date:'2026-12-11', protocol:'Musterprotokoll P-08', notes:'Beispiel ohne reale Prüfung. Die genannten Protokolle sind fiktiv.'});
const references = ['Türen und Dichtungen','Prüfblatt P-02','PE-Protokoll P-03','Dispo, Blatt 09',
  'Drehmomentliste P-05','Klemmenreihe X2','Tür und Verschluss','Protokoll P-08','Schema, Blatt 10 bis 12','Prüfblatt P-10'];
f.routine.rows = references.map(reference=>({result:'pass', method:'', reference}));
Object.assign(f.design, demo, {date:'2026-12-08', notes:'Die Angaben zu Verfahren und Belegen dienen nur als Beispiel.'});
f.design.rows = [
  ['system','Systemblatt G-01'], ['test','IP-Bericht G-02'], ['assessment','Dispo, Blatt 09'],
  ['test','PE-Bericht G-04'], ['comparison','Referenz R-05'], ['assessment','Geräteliste E-01'],
  ['assessment','Verdrahtungsplan S-01'], ['assessment','Klemmenplan X2'], ['test','Prüfbericht P-09'],
  ['test','Prüfbericht P-10'], ['','Stahlblechgehäuse'], ['','Keine Aussengriffe'],
  ['test','Prüfbericht P-13'], ['calculation','Berechnung B-14'], ['comparison','Referenz R-15'],
  ['assessment','EMV-Dossier E-16'], ['test','Prüfbericht P-17']
].map(([method,reference])=>({method,reference,result:method?'pass':'na'}));
Object.assign(f.declaration, demo, {date:'2026-12-12', role:'Prüfleitung', legislation:'NEV (SR 734.26) und VEMV (SR 734.5)',
  notes:'MUSTER · Keine gültige Konformitätserklärung.', confirmed:false});
order.plantProofs = [validateProofs(f,plant)];
for (const [kind,name] of Object.entries({routine:'stuecknachweis',design:'bauartnachweis',declaration:'konformitaet'})) {
  await writeFile(new URL('muster-' + name + '.pdf',assets), await proofPdf(order,plant,kind));
}
