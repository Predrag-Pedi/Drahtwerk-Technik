// Delivery progress is independent of the commercial status and receipt signature.
export function deliveryProgress(order){
 const notes=order.deliveryNotes||[],plants=order.plants||[];
 const delivered=new Set(notes.flatMap(note=>note.plants.map(p=>p.id)));
 const count=plants.filter(p=>delivered.has(p.id)).length,total=plants.length;
 const status=count===0?'open':count===total?'full':'partial';
 return {delivered,count,total,status,unsigned:notes.filter(needsSignature).length};
}
export const deliveryLabels={open:'Nicht geliefert',partial:'Teilweise geliefert',full:'Vollständig geliefert'};
export function deliveryMatches(note,event){
 return event.kind==='delivery'&&(!event.plantId||note.plants.some(p=>p.id===event.plantId));
}
export const deliverySummary=n=>({id:n.id,number:n.number,date:n.date,signed:!!n.signature,...(n.requiresSignature===false?{requiresSignature:false}:{})});

// Older slips always required a signature. A waiver never counts as a signed receipt.
export const receiptText=n=>n.items?.length?'Ich bestätige den Empfang der aufgeführten Lieferung.':'Ich bestätige den Empfang der oben aufgeführten Anlagen.';
export const needsSignature=n=>n.requiresSignature!==false&&!n.signature&&!n.signed;
export const receiptLabel=n=>n.signature||n.signed?'Unterschrieben':needsSignature(n)?'Unterschrift ausstehend':'Ohne Unterschrift';
// Target text areas in mm from the folded sheet's top left, with the
// address upright. These are print guides, not the pouch's outer dimensions.
const smallWindow={x:28,y:49,width:62,height:28};
export const pockets={
 none:{name:'A4 · Ohne Falzmarken',folds:[]},
 dl:{name:'DIN lang / C6/5',folds:[99,198],address:smallWindow,hint:'Fenster unten links. Erst an der unteren Marke nach hinten falten, dann an der oberen.'},
 c5:{name:'C5',folds:[148.5],address:{x:36,y:73,width:80,height:36},hint:'Fenster unten links. Die untere Hälfte nach hinten falten.'},
 c6:{name:'C6',folds:[148.5],vertical:105,address:smallWindow,hint:'Fenster unten links. Erst die rechte, dann die untere Hälfte nach hinten falten. Anschliessend um 90° nach rechts drehen.'}
};
export const addressText=r=>[r.extra,r.street,[r.postcode,r.city].filter(Boolean).join(' '),r.country].filter(Boolean).join('\n');
export function splitLocation(value=''){
 // Keep a free-form site address intact when no postal code can be identified.
 const lines=value.split(/\r?\n|,\s*(?=\d{4,6}\s)/).map(v=>v.trim()).filter(Boolean);
 const i=lines.findIndex(v=>/^\d{4,6}\s+\S/.test(v));
 if(i<0)return {street:lines.join(', ')};
 const [postcode,...city]=lines[i].split(/\s+/);
 return {extra:lines.slice(0,Math.max(0,i-1)).join(', '),street:lines[i-1]||'',postcode,city:city.join(' '),country:lines.slice(i+1).join(', ')};
}
