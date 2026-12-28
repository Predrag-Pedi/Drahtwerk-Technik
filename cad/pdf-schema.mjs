import {fuseLimits} from './fuse-systems.mjs';

export const pdfKinds={
 unknown:'Typ offen',ls:'LS',fils:'FI/LS',fi:'FI',fuse:'Schmelzsicherung',switch:'Hauptschalter',
 spd:'Überspannungsschutz',meter:'Zähler',rse:'RSE', 'rse-fuse':'RSE-Sicherung',
 terminal:'Einspeiseklemme',coil:'Schütz',relay:'Steuerrelais',timeRelay:'Zeitrelais',transformer:'Stromwandler'
};
const tagPattern=/^[-=+]?(\d{0,4})(F|Q|S|P|Y|K|X|T)(\d{1,5}(?:\.\d{1,3}){0,2}[a-z]?)(?=$|\s)/i;
const ancillary=/\b(?:Inhaltsverzeichnis|Inhaltsübersicht|Inhaltsverz\.|Symbol(?:verzeichnis|[- ]?legende)|Deckblatt|Änderungsliste|Klemmen(?:liste|plan|belegung)|Kabel(?:liste|übersicht|verzeichnis)|SPS[- ]*Übersicht|(?:Artikel)?stückliste|Materialliste|Betriebsmittelliste|Geräteliste|Sicherungsliste|Allgemeine Hinweise|Anschluss- und Umgebungsbedingungen|Revisionsliste)\b/i;
const drawings=/\b(?:Disposition|Dispo|Aufbauplan|Schrankansicht|Frontansicht|Türansicht|Ansicht von (?:unten|oben|vorne)|Apparateanordnung|Montageplan|Schaltschrankaufbau)\b/i;
const compact=s=>s.normalize('NFKC').replace(/[−–]/g,'-').trim();
const amps=/\b(?:[BCDZK]\s*)?(\d{1,4}(?:[.,]\d+)?)\s*A\b/i;
const curve=/(?:^|[\s,;/])(?:LS\s*)?[BCDKZ]\s*(\d{1,3})(?:\s*A)?\b/i;
const nh=/\b(?:NH|DIN)[\s-]*(000|00|[123])\b/i;
const letterTag=t=>t.match(tagPattern);
const defaultFuse=amp=>Object.keys(fuseLimits).find(k=>amp>0&&amp<=fuseLimits[k])||'';
const fixtureId=/^[A-Za-z0-9._+/-]{1,40}$/;
export const maxDevices=500, maxPdfPages=600;

function readPage(page){
 // Coordinates are in thousandths of a rotated page, always from the top left.
 const items=page.items.map(t=>({...t,str:compact(t.str).slice(0,300)})).filter(t=>t.str);
 if(!items.length)return {ignored:'empty'};
 const labels=items.map(t=>t.str).join('\n');
 // RSE drawings can contain a small control legend in the middle of the sheet.
 const legend=/\bLegende\b/i.test(labels)&&!(/\b(?:RSE|TRE|Rundsteuerempfänger)\b/i.test(labels)&&/\b\d+P\d+\b/.test(labels)&&amps.test(labels));
 if(legend||ancillary.test(labels)||drawings.test(labels))return {ignored:'other'};
 const body=items.filter(t=>t.y>50&&t.y<917&&t.x>=5&&t.x<=987);
 const tags=[];
 for(const item of body){
  const m=letterTag(item.str);
  if(!m)continue;
  const [,sheet,l,no]=m,letter=l.toUpperCase(),tag=(sheet+letter+no).toUpperCase();
  // Terminal strip repetitions, phase labels and housing coordinates are not apparatus.
  if(letter==='X'&&(!/^(?:0|1)$/.test(no)||!/\b(?:Einspeisung|Zuleitung|Hauptklemme)\b/i.test(labels)))continue;
  if(!sheet&&!m[0].startsWith('-')&&/^[ST]$/.test(letter)&&/^[1-4]$/.test(no))continue;
  tags.push({...item,tag,letter,no,sheet,rest:item.str.slice(m[0].length).trim()});
 }
 if(!tags.length)return {ignored:'unmatched'};
 if(tags.length>maxDevices)throw Error('Zu viele Kennzeichen auf einer Seite. Bitte die Verteilung einzeln einlesen.');
 // Labels are often several PDF objects, e.g. "13A", "/", "C" and the N terminal pair.
 const candidates=tags.map(t=>{
  const local=body.filter(i=>i!==t&&Math.abs(i.x-t.x)<=96&&Math.abs(i.y-t.y)<=85&&!letterTag(i.str));
  const near=local.filter(i=>i.x>=t.x-72&&i.x<=t.x+62&&i.y>=t.y-35&&i.y<=t.y+62)
    .sort((a,b)=>Math.hypot(a.x-t.x,a.y-t.y)-Math.hypot(b.x-t.x,b.y-t.y));
  const description=[t.rest,...near.map(i=>i.str)].join(' ');
  const data=[t.rest,...near.map(i=>i.str)];
  const ratio=t.letter==='T'&&data.map(s=>s.match(/\b(\d{2,4})\s*\/\s*[15]\s*A\b/i)).find(Boolean);
  const current=ratio?Number(ratio[1]):Number((data.map(s=>s.match(amps)?.[1]||s.match(curve)?.[1]).find(Boolean)||'0').replace(',','.'));
  const hasCurve=data.some(s=>curve.test(s)||/^[BCDKZ]$/.test(s)||/\d\s*A\s*[-/]\s*[BCDKZ]\b/i.test(s));
  const terminals=new Set(local.filter(i=>i.x>=t.x+4&&i.x<t.x+91).map(i=>i.str));
  const explicit=description.match(/\b([1-4])\s*(?:pol(?:ig)?|L|P)\s*(\+?\s*N)?\b/i);
  const parallel=body.filter(i=>i.x>t.x&&i.x<t.x+125&&Math.abs(i.y-t.y)<75&&i.str==='N').length>=3;
  const three=['3','4','5','6'].every(v=>terminals.has(v))||parallel;
  const poles=Number(explicit?.[1])||(three?3:1);
  const neutral=!!explicit?.[2]||terminals.has('N')||/\bLN\b/i.test(description);
  const size=description.match(nh)?.[1];
  const fuseType=size?'NH'+size:/\bD\s*III\b/i.test(description)?'DIII':/\bD\s*II\b/i.test(description)?'DII':'';
  const ma=/\d+\s*mA\b/i.test(description),rse=/\b(?:RSE|TRE|Rundsteuerempfänger)\b/i.test(description);
  // A device label may also appear at auxiliary contacts and in cable lists.
  // Prefer explicit part markings over a generic letter or a cross-reference.
  const extended=body.filter(i=>Math.abs(i.x-t.x)<64&&i.y>=t.y&&i.y-t.y<=156);
  const marking=extended.find(i=>/\b(?:FLT-CP|QUINT-|NSX\s?\d|ET\s?200SP|CBM E\d|6ES7|iSW\b|MRI11|Redundanzmodul|Stromüberwachungsrelais)/i.test(i.str))?.str||'';
  const notes=[];
  let kind='unknown';
  switch(t.letter){
   case 'P':case 'Y':
    if(rse)kind='rse';
    else if(/\bZFA\b/i.test(description))notes.push('Zählerfernauslesung prüfen');
    else if(/kWh|zähler/i.test(description)||local.some(i=>/kWh|zähler/i.test(i.str)))kind='meter';
    else if(/MRI11|überwachungsrelais/i.test(description))notes.push('Überwachungsrelais prüfen');
    else if(t.sheet&&t.letter==='P'){kind='meter';notes.push('Messgerät prüfen');}
    break;
   case 'X':kind='terminal';notes.push('Einspeisung prüfen');break;
   case 'Q':case 'S':
    if(/NSX\s?\d|Leistungsschalter/i.test(description))notes.push('Leistungsschalter separat planen');
    else if(/Redundanzmodul|QUINT-ORING/i.test(description))notes.push('Redundanzmodul separat planen');
    else if(current||/hauptschalter|lasttrenn/i.test(description)){
     kind='switch';
     if(!/hauptschalter|lasttrenn/i.test(description))notes.push('Schaltertyp prüfen');
    }
    break;
   case 'T':
    if(/QUINT-PS|Netzteil/i.test(description))notes.push('Netzteil separat planen');
    else if(ratio||/stromwandler/i.test(description)||['k','K','l','L'].every(k=>terminals.has(k))){
     kind='transformer';if(!ratio)notes.push('Wandlerverhältnis prüfen');
    }
    break;
   case 'K':
    if(/ET\s?200SP|6ES7/i.test(marking))notes.push('SPS-Modul separat planen');
    else if(/zeitrelais/i.test(description))kind='timeRelay';
    else if(/schütz/i.test(description)||[25,40,63,100,250].includes(current))kind='coil';
    else if(/steuerrelais|koppelrelais/i.test(description)||terminals.has('A1')&&terminals.has('A2')&&near.some(i=>Math.abs(i.x-t.x)<28&&/\b(?:24|230)\s*V\s*(?:AC|DC)\b/i.test(i.str))){
     kind='relay';notes.push('Relaistyp und Breite prüfen');
    }
    break;
   case 'F':
    if(/FLT-CP/i.test(marking)){kind='spd';notes.push('Ableiter und Breite prüfen');}
    else if(/CBM E\d/i.test(marking))notes.push('Elektronische Absicherung separat planen');
    else if(/\biSW\b/i.test(description))notes.push('Lastschalter prüfen');
    else if(/\bSPD\b|Überspannung|Blitzschutz/i.test(description)||local.some(i=>Math.abs(i.y-t.y)<22&&/Überspannungsschutz/i.test(i.str)))kind='spd';
    else if(/\bFI\s*[-/]?\s*LS\b|RCBO/i.test(description)||ma&&hasCurve)kind='fils';
    else if(/\bFI\b|RCD|RCCB/i.test(description)||ma){kind='fi';if(ma&&!/\bFI\b|RCCB/i.test(description))notes.push('FI oder FI/LS prüfen');}
    else if(fuseType||/schmelz|diazed|trennmesser/i.test(description))kind='fuse';
    else if(hasCurve||/\bLS\b|leitungs(?:schutz|schalter)/i.test(description))kind='ls';
    else if(current){kind=current>63?'fuse':'ls';notes.push('Schutzgerät prüfen');}
    break;
  }
  if(['ls','fi','fils'].includes(kind)&&!explicit&&!three&&!(terminals.has('1')&&terminals.has('2')))notes.push('Polzahl prüfen');
  if(kind==='fils'&&parallel)notes.push('Mehrfachabgang prüfen');
  if(kind==='fuse'&&!fuseType)notes.push('Baugrösse prüfen');
  if(/\bRes(?:erve)?\.?(?:\s|$)/i.test(description))notes.push('Reserve prüfen');
  if(kind==='switch'&&current&&!explicit&&!three)notes.push('Polzahl prüfen');
  const hint=marking||data.filter(v=>v&&v.length<38&&/[\d]\s*(?:m?A|kWh)|\bFI|LS|^\d?P|DIN|NH|RSE|kWh|Überspannung|^[BCDKZ]$/i.test(v)).slice(0,4).join(' ');
  return {...t,page:page.number,current:current<=6300?current:0,poles,neutral,kind,notes,hint:hint.slice(0,90),fuseType};
 });
 for(const row of candidates){
  if(row.letter!=='F'&&row.kind!=='transformer')continue;
  const parents=candidates.filter(m=>['meter','rse'].includes(m.kind)&&m.sheet===row.sheet);
  const meter=parents.find(m=>m.no===row.no&&Math.abs(m.x-row.x)<100);
  if(meter&&row.y<meter.y&&['unknown','ls','fuse'].includes(row.kind)){
   row.kind=meter.kind==='rse'?'rse-fuse':'fuse';row.meter=meter.tag;
   row.notes=[...(row.fuseType?[]:[meter.kind==='rse'?'RSE-Sicherung prüfen':'Bezügersicherung prüfen']),...row.notes.filter(n=>n==='Reserve prüfen')];
  }else if(row.kind==='transformer'&&(meter||parents.length===1)){
   row.meter=(meter||parents[0]).tag;row.notes.push('Wandlerzuordnung prüfen');
  }else if(['fils','ls'].includes(row.kind)){
   const below=parents.filter(m=>row.y>m.y+70&&row.x>=m.x&&row.x-m.x<125);
   if(below.length===1){row.meter=below[0].tag;row.notes.push('Zählerzuordnung prüfen');}
  }
 }
 return {candidates};
}

export function analyseSchema(pages){
 const unique=new Map(),empty=[],unmatched=[];
 let excluded=0;
 for(const page of pages){
  const {candidates,ignored}=readPage(page);
  if(ignored){
   if(ignored==='empty')empty.push(page.number);
   else if(ignored==='unmatched')unmatched.push(page.number);
   else excluded++;
   continue;
  }
  for(const c of candidates){
   const prior=unique.get(c.tag);
   if(prior){
    if(prior.page===c.page&&prior.x===c.x&&prior.y===c.y||c.kind==='terminal')continue;
    const score=r=>(r.kind==='unknown'?0:5)+(r.current?1:0)+(r.hint?1:0)+(r.notes.some(n=>n.includes('separat planen'))?3:0);
    const keep=score(prior)>=score(c)?prior:c;
    if(!keep.notes.includes('BMK mehrfach vorhanden'))keep.notes.push('BMK mehrfach vorhanden');
    unique.set(c.tag,keep);
   }else unique.set(c.tag,c);
   if(unique.size>maxDevices)throw Error('Mehr als 500 Kennzeichen. Bitte die gewünschte Verteilung separat exportieren.');
  }
 }
 const rows=Array.from(unique.values(),c=>{
  const {tag,kind,page,current,neutral,poles,hint,meter=''}=c;
  if(kind==='unknown')c.notes.push('Gerätetyp offen');
  if(!current&&['switch','ls','fils','fi','fuse','coil'].includes(kind))c.notes.push('Strom fehlt');
  if(kind==='transformer'&&!meter)c.notes.push('Zähler fehlt');
  const fuseType=kind==='fuse'?c.fuseType||defaultFuse(current):'';
  return {tag,kind,page,current,poles,neutral,hint,meter,fuseType,note:c.notes.join(' · '),include:kind!=='unknown',checked:false};
 }).sort((a,b)=>a.page-b.page||a.tag.localeCompare(b.tag,'de',{numeric:true}));
 const issue={excluded,empty,unmatched};
 return {rows,...issue};
}

export function validatePdfSchema(input){
 function invalid(){throw Error('PDF-Geräteliste prüfen. Kennzeichen müssen eindeutig sein.');}
 const tags=new Set();
 if(!Array.isArray(input?.rows)||input.rows.length>maxDevices||!Number.isInteger(input.excluded)||input.excluded<0||input.excluded>maxPdfPages)invalid();
 const pages=ns=>{if(!Array.isArray(ns)||ns.length>maxPdfPages||ns.some(n=>!Number.isInteger(n)||n<1||n>maxPdfPages))invalid();return ns.slice();};
 const rows=input.rows.map(row=>{
  if(!row||typeof row.tag!=='string'||!fixtureId.test(row.tag)||tags.has(row.tag.toUpperCase())||
   !Object.hasOwn(pdfKinds,row.kind)||typeof row.kind!=='string'||!Number.isInteger(row.page)||row.page<1||row.page>maxPdfPages||
   !Number.isFinite(row.current)||row.current<0||row.current>6300||![1,2,3,4].includes(row.poles)||
   typeof row.neutral!=='boolean'||typeof row.include!=='boolean'||typeof row.checked!=='boolean'||
   typeof row.hint!=='string'||row.hint.length>90||typeof row.note!=='string'||row.note.length>220||
   typeof row.meter!=='string'||row.meter&&!fixtureId.test(row.meter)||typeof row.fuseType!=='string'||row.fuseType&&!Object.hasOwn(fuseLimits,row.fuseType))invalid();
  tags.add(row.tag.toUpperCase());
  const {tag,kind,page,current,poles,neutral,include,checked,hint,note,meter,fuseType}=row;
  return {tag,kind,page,current,poles,neutral,include,checked,hint,note,meter,fuseType};
 });
 return {rows,excluded:input.excluded,empty:pages(input.empty),unmatched:pages(input.unmatched)};
}

export function blockedReason(row,rows){
 if(!row.include)return row.kind==='unknown'?row.note.split(' · ').find(n=>n!=='BMK mehrfach vorhanden')||'Typ offen':'Ausgelassen';
 if(row.kind==='unknown')return 'Gerätetyp offen';
 if(row.kind==='fils'&&row.poles===2&&!row.neutral)return 'Keine passende FI/LS-Vorlage';
 if(row.kind==='ls'&&row.poles===4&&row.neutral)return 'Polzahl prüfen';
 if(row.kind==='switch'&&(!row.current||row.current>1600))return 'Schalterstrom prüfen';
 if(row.kind==='coil'&&!(row.current>=20&&row.current<=50||[63,100,250].includes(row.current)))return 'Keine passende Schützvorlage';
 if(row.kind==='fuse'&&!row.current)return row.note.includes('Reserve')?'Reserve ohne Stromangabe':'Strom fehlt';
 if(row.kind==='fuse'&&(!row.fuseType||row.current>fuseLimits[row.fuseType]))return 'Baugrösse prüfen';
 if(row.meter&&(!['transformer','fuse','ls','fils','rse-fuse'].includes(row.kind)||row.meter===row.tag))return 'Zählerzuordnung prüfen';
 if((row.meter||row.kind==='transformer')&&!rows.some(m=>m.include&&['meter','rse'].includes(m.kind)&&m.tag===row.meter))return 'Zähler fehlt';
 return '';
}
export function pdfDevices(schema){
 const rows=schema.rows,devices=[],warnings=[];
 const source=r=>({page:'pdf-'+r.page,element:'pdf-'+(r.kind==='transformer'?r.meter:r.tag),key:r.tag});
 for(const row of rows){
  const {tag,page,current,poles,neutral,meter,fuseType}=row;
  const problem=blockedReason(row,rows);
  if(problem)continue;
  const kind=row.kind==='rse'?'meter':row.kind;
  const parent=rows.find(m=>m.tag===meter);
  const meterSource=parent?source(parent):undefined;
  const id=source(row);
  if(kind==='transformer')id.page=meterSource.page;
  const meterFed=!!parent&&['ls','fils'].includes(kind);
  devices.push({tag,kind,current,poles,neutral,fuseType,meterSource,meterFed,
   name:pdfKinds[row.kind]+(current?' '+current+' A':''),source:id,pageNumber:page,include:true,
   width:kind==='meter'?180:54,height:kind==='meter'?260:90,depth:75,
   confirmed:false,manufacturer:'auto',lsMode:'allpole',breakerSystem:'conventional',fuseSystem:'conventional',
   circuitName:'',supplyKey:meterSource?.element||'pdf:bus',meterState:'prepared',incoming:kind==='terminal',phase:''});
 }
 const omitted=rows.length-devices.length,open=rows.filter(r=>!blockedReason(r,rows)&&r.note&&!r.checked).length;
 if(omitted||open||schema.empty.length)warnings.push('Schema-PDF · '+omitted+' ausgelassen · '+open+' zu prüfen · '+schema.empty.length+' Seiten ohne Text.');
 return {devices,warnings};
}
