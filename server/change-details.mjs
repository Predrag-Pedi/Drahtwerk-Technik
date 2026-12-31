// History is a short, human-readable description, never a second copy of a
// drawing, customer database, PDF, signature or free-form internal note.
import {isDeepStrictEqual as equal} from 'node:util';
import {activities,vehicleUses} from '../platform/planning-model.mjs';
import {copperDimensions} from '../platform/busbars.mjs';
import {templateLabels} from '../cad/template.mjs';

const labels={
 deliveryNotes:'Lieferscheine',plantProofs:'Anlagennachweise',typeNumber:'Typennummer',routine:'Stücknachweis',design:'Bauartnachweis',
 declaration:'Konformitätserklärung',confirmed:'Freigabe zur Unterschrift',common:'Anlagendaten',measurements:'Messungen',
 name:'Name',title:'Bezeichnung',number:'Nummer',date:'Datum',order:'Auftragsnummer',project:'Projekt',
 customer:'Kunde',contact:'Kontaktperson',customerNumber:'Kundennummer',customerEmail:'E-Mail Kunde',
 customerAddress:'Kundenadresse',recipientAddress:'Empfängeradresse',customerPhone:'Telefon Kunde',status:'Status',
 validUntil:'Gültig bis',intro:'Einleitung',closing:'Schlusstext',notes:'Notizen',internalNotes:'Interne Notizen',
 description:'Beschreibung',offerDescription:'Schrankbeschreibung',markup:'Zuschlag',rate:'Stundensatz',
 discount:'Rabatt',hideDiscount:'Rabatt ausblenden',vatRate:'MWST',outputMode:'Preisdarstellung',
 deliveryDate:'Liefertermin',reference:'Kundenreferenz',archived:'Archiviert',orderNumber:'Auftragsnummer',
 plants:'Anlage',parts:'Feld',items:'Position',article:'Artikelnummer',price:'Preis',unit:'Einheit',type:'Typ',
 qty:'Menge',minutes:'Minuten',hours:'Stunden',materials:'Material',material:'Material',employee:'Mitarbeitende',
 work:'Arbeitsposition',activity:'Tätigkeit',completed:'Erledigt',km:'Kilometer',travelHours:'Fahrzeit',
 expenses:'Spesen',signature:'Unterschrift',signedAt:'Unterschriftszeit',company:'Firmendaten',
 inventory:'Lager',materialReceipts:'Wareneingang',customerMaterials:'Kundenmaterial',received:'Erhalten',
 contacts:'Kontaktperson',email:'E-Mail',mobile:'Mobiltelefon',phone:'Telefon',street:'Strasse',postcode:'PLZ',
 city:'Ort',address:'Adresse',country:'Land',role:'Funktion',author:'Bearbeiter',drawingLanguage:'Plansprache',
 boards:'Verteilung',distribution:'Verteilung',schema:'Schema',pages:'Blatt',elements:'Bauteil',
 connections:'Anschlüsse',connectionPoints:'Verbindungspunkte',links:'Verknüpfungen',wires:'Verbindung',
 tag:'Kennzeichen',text:'Text',textEdits:'Beschriftung',textOffsets:'Textposition',value:'Wert',kind:'Art',
 width:'Breite',height:'Höhe',depth:'Tiefe',rotation:'Drehung',x:'X-Position',y:'Y-Position',
 bus:'Sammelschienen',scale:'Massstab',ratedCurrent:'Nennstrom',dispo:'Disposition',planning:'Ausführung',
 template:'Vorlage',points:'Verlauf',functions:'Funktionen',terminals:'Klemmen',ip:'Schutzart',
 shape:'Form',size:'Grösse',label:'Bezeichnung',groups:'Gruppe',profiles:'Schienenprofil',rows:'Zeile',
 dimension:'Bezugsmasse',deduction:'Abzug',color:'Farbe',colour:'Farbe',wire:'Draht',folders:'Ordner',
 files:'Datei',images:'Dokument',info:'Hinweis',fileId:'Datei',path:'Datei',visible:'Sichtbar',
 slots:'Platzeinheiten',e908:'ZLS908',e906:'ZLS906',length:'Gesamtlänge',rail:'Schienenlänge',
 amps:'Strombelastbarkeit',diameter:'Durchmesser',thickness:'Dicke',brand:'Hersteller',location:'Ort',
 lines:'Position',minimum:'Mindestbestand',quantity:'Bestand',bars:'Stangen',barLengthMm:'Stangenlänge',
 kerfMm:'Schnittbreite',remnants:'Reststücke',booked:'Gebucht',missing:'Fehlmenge',locationsEnabled:'Lagerorte',
 orderId:'Auftragszuordnung',plantId:'Anlage',staffIds:'Mitarbeitende',vehicleId:'Fahrzeug',statusId:'Lieferstatus',
 groupId:'Gruppe',from:'Von',to:'Bis',start:'Beginn',end:'Ende',vehicles:'Fahrzeug',statuses:'Lieferstatus',
 plate:'Kennzeichen',purpose:'Verwendung',retired:'Ausgemustert',active:'Aktiv',firstDay:'Eintritt',lastDay:'Austritt',
 days:'Kalendertag',pause:'Pausenbeginn',resume:'Pausenende',weekdays:'Wochentage',holidays:'Feiertag',week:'Arbeitszeiten',weeklyHours:'Wochenstunden',
 vehicleUse:'Reservationsart',equipment:'Ausrüstung',arrival:'Ankunft',fieldCount:'Feldanzahl',weight:'Gewicht',
 skipHolidays:'Feiertage überspringen',except:'Ausnahmen',linked:'Verknüpfung',snapshot:'Berechnung',devices:'Gerät',fields:'Feld',documents:'Dokumente',pl:'Projektleitung',leader:'Projektleitung',
};
const status={progress:'In Bearbeitung',open:'Offen',approved:'Genehmigt',cancelled:'Storniert',completed:'Abgeschlossen',draft:'Entwurf',
 signed:'Unterschrieben',invoiced:'Abgerechnet',delivered:'Geliefert',detail:'Einzelpreise',plant:'Anlagenpreise',
 summary:'Feldpreise',totals:'Gesamtpreise',w:'Breite',h:'Höhe',d:'Tiefe',round:'Rund',rectangular:'Rechteckig'};
const privateFields=new Set(['routine','design','declaration','common','signature','logo','company','companyProfile','template','sourceOfferSnapshot','linkedFiles',
 'documents','points','textOffsets','attachments','data','paths','vertices','staffIds','weekdays','userId','image','binary']);
const ignored=new Set(['id','updated','updatedAt','updatedBy','modifiedAt','revision','_revision','createdAt','version']);
const visibleValues=new Set(['project','number','title','name','status','deliveryDate','date','validUntil','article','unit',
 'type','order','schema','tag','text','value','label','wire','size','color','colour','dimension','shape','outputMode',
 'drawingLanguage','reference','orderNumber','plate','activity','start','end','from','to','firstDay','lastDay','leader','vehicleUse','arrival','pause','resume']);
const units={amps:' A',ratedCurrent:' A',price:' CHF',rate:' CHF',markup:' %',discount:' %',vatRate:' %',rotation:'°',
 thickness:' mm',diameter:' mm',length:' mm',rail:' mm',deduction:' mm',barLengthMm:' mm',kerfMm:' mm',depth:' mm',hours:' h'};
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v);
const short=(s,max=80)=>typeof s==='string'?s.replace(/\s+/g,' ').trim().slice(0,max):'';
const date=v=>typeof v==='string'?v.replace(/^(\d{4})-(\d\d)-(\d\d)$/,'$3.$2.$1'):'';
const label=k=>Object.hasOwn(labels,k)?labels[k]:/^(ean|order|code)(100|40)$/.test(k)?
 k.replace(/^(ean|order|code)(\d+)$/,(_,a,b)=>({ean:'EAN',order:'Bestellnummer',code:'Artikelnummer'})[a]+' '+b+' A'):'Weitere Angaben';

function display(key,value,tool){
 if(value==null||value==='')return '–';
 if(typeof value==='boolean')return value?'Ja':'Nein';
 if(typeof value==='number')return value.toLocaleString('de-CH',{maximumFractionDigits:6})+(Object.hasOwn(units,key)?units[key]:'');
 if(typeof value!=='string'||(!visibleValues.has(key)&&!(/^(ean|order|code)(100|40)$/.test(key))))return;
 if(tool==='planning'&&key==='activity')return Object.hasOwn(activities,value)?activities[value]:undefined;
 if(tool==='planning'&&key==='vehicleUse')return Object.hasOwn(vehicleUses,value)?vehicleUses[value]:undefined;
 if(tool==='planning'&&!['arrival','pause','resume','start','end','from','to','firstDay','lastDay','plate'].includes(key))return;
 if(tool==='customers'&&key==='name')return;
 if(['status','shape','outputMode','dimension'].includes(key)&&Object.hasOwn(status,value))return status[value];
 if(value.length>140||/^(?:data:|blob:)/i.test(value))return;
 return date(short(value,140));
}

// Changes to the active CAD distribution alone do not change the installation.
function drawing(record){
 const {otherDistributions=[],...main}=record;
 const boards=[main,...(Array.isArray(otherDistributions)?otherDistributions:[])].map(d=>{
  const board={id:d?.distribution?.id??record.id,name:d?.distribution?.name??'Verteilung 1'};
  for(const key of ['pages','links','schema','ratedCurrent','planning'])board[key]=d?.[key];
  return board;
 });
 for(const key of ['distribution','pages','links','schema','ratedCurrent','planning'])delete main[key];
 return {...main,boards};
}

function itemTitle(key,x,i,tool,page){
 const base=label(key),fallback=base+' '+(i+1);
 if(key==='week'&&i<7)return ['Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'][i];
 if(!plain(x))return fallback;
 if(key==='days'&&x.date)return 'Kalendertag '+date(x.date);
 if(key==='deliveryNotes'&&tool==='orders')return 'Lieferschein '+short(x.number);
 if(key==='plantProofs'&&tool==='orders')return 'Anlage '+(i+1)+' · '+(short(page?.plants?.[i]?.name)||'Nachweise');
 if(key==='rows'&&tool==='copper')return 'Kupfer '+copperDimensions(x);
 if(key==='rows'&&tool==='smissline')return x.slots+' PE';
 if(key==='pages')return (x.type==='dispo'?'Disposition':x.type==='schema'?'Schema':'Plan')+' · Blatt '+(x.number??i+1);
 if(key==='profiles'&&x.depth)return 'Tiefe '+x.depth+' mm';
 if(key==='elements'){
  // Schema macros normally have no explicit tag. Use the same automatic
  // designation as the drawing, including the path and any manual override.
  if(tool==='cad'&&page?.type==='schema'&&Array.isArray(x.template?.labels)){
   const labels=x.template.labels,main=labels.find(l=>l.letter!=='X')||labels[0];
   if(main){
    const bmk=short(x.functions?.[main.key]?.bmk)||short(templateLabels(x,page)[main.key]);
    if(bmk)return bmk;
   }
  }
  return short(x.tag)||short(x.template?.name)||short(x.text)||fallback;
 }
 if(key==='contacts'||key==='work'||tool==='planning'&&!['groups','vehicles','statuses'].includes(key))return fallback;
 return short(x.name)||short(x.label)||short(x.article)||short(x.plate)||fallback;
}

export function differences(tool,previous,current){
 const details=[];
 let extra=0;
 const seen=new Set();
 function add(path,action='changed',values={}){
  const field=path.join(' · ').slice(0,260)||'Weitere Angaben';
  if(details.length>=40){extra++;return;}
  const detail={field,action,...values};
  const identity=JSON.stringify(detail);
  if(!seen.has(identity)){seen.add(identity);details.push(detail);}
 }
 function walk(a,b,path,key,depth,oldParent,newParent){
  if(Object.is(a,b))return;
  // Template geometry is hydrated asynchronously in the CAD editor. A
  // refreshed detail cache must not turn a read into an apparent user edit.
  if(tool==='cad'&&key==='template'&&plain(a)&&plain(b)){
   const {details:oldCache,...old}=a,{details:newCache,...next}=b;
   if(!equal(old,next))add(path);
   return;
  }
  if(depth>9||privateFields.has(key)||a?.__portalBinary||b?.__portalBinary){
   if(!equal(a,b))add(path);
   return;
  }
  if(Array.isArray(a)&&Array.isArray(b)){
   const stable=arr=>arr.every(x=>typeof x?.id==='string'&&x.id)&&new Set(arr.map(x=>x.id)).size===arr.length;
   const keyed=stable(a)&&stable(b);
   const index=arr=>new Map(arr.map((x,i)=>[keyed?x.id:i,x]));
   const before=index(a),after=index(b),parent=path.slice(0,-1);
   let i=0;
   for(const [id,x] of after){
    const prev=before.get(id),index=i++;
    if(key==='elements'&&x?.template&&equal(prev,x))continue;
    const sub=[...parent,itemTitle(key,x,index,tool,details.length<40?newParent:null)];
    if(!before.has(id))add(sub,'added');
    else walk(prev,x,sub,'',depth+1);
   }
   i=0;
   for(const [id,x] of before){
    if(!after.has(id))add([...parent,itemTitle(key,x,i,tool,details.length<40?oldParent:null)],'removed');
    i++;
   }
   if(keyed&&key!=='boards'&&a.length===b.length&&b.every(x=>before.has(x.id))&&b.some((x,i)=>a[i].id!==x.id))add(path,'reordered');
   return;
  }
  if(plain(a)&&plain(b)){
   for(const k of new Set([...Object.keys(a),...Object.keys(b)])){
    if(ignored.has(k)||tool==='cad'&&k==='grid')continue;
    const old=Object.hasOwn(a,k)?a[k]:undefined,next=Object.hasOwn(b,k)?b[k]:undefined;
    if(old===next||old==null&&next==null)continue;
    const title=label(k);
    // Named entries in template text edits are CAD source keys, not labels.
    const sub=key==='textEdits'||key==='materialReceipts'?path:[...path,title];
    if(k==='textEdits'&&(plain(old)||plain(next)))walk(old||{},next||{},sub,k,depth+1);
    else if((old==null&&Array.isArray(next))||(next==null&&Array.isArray(old)))walk(old??[],next??[],sub,k,depth+1);
    else if(key==='textEdits')walk(old,next,sub,'text',depth+1);
    else if(title==='Weitere Angaben'&&!plain(old)&&!plain(next)){
     if(!equal(old,next))add(sub);
    }
    else walk(old,next,sub,k,depth+1,a,b);
   }
   return;
  }
  const from=display(key,a,tool),to=display(key,b,tool);
  add(path,'changed',from!==undefined&&to!==undefined&&from!==to?{from,to}:{});
 }
 if(tool==='cad'&&plain(previous)&&plain(current)){
  const pages=previous.pages,after=current.pages;
  // The editor repairs decreasing page numbers on opening legacy drawings.
  // Keep the resulting BMK and number edits visible with their real cause.
  if(Array.isArray(pages)&&Array.isArray(after)&&pages.length===after.length&&
    pages.some((p,i)=>i&&p?.number<pages[i-1]?.number)&&
    after.every((p,i)=>p?.id===pages[i]?.id&&(!i||p?.number>after[i-1]?.number)))
   add(['Blattnummerierung'],'automatic');
  previous=drawing(previous);current=drawing(current);
 }
 walk(previous,current,[], '',0);
 if(extra)details.push({field:String(extra),action:'more'});
 return details;
}
