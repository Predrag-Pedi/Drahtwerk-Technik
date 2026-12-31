// Delivery progress is independent of the commercial status and receipt signature.
export function deliveryProgress(order){
 const notes=order.deliveryNotes||[],plants=order.plants||[];
 const delivered=new Set(notes.flatMap(note=>note.plants.map(p=>p.id)));
 const count=plants.filter(p=>delivered.has(p.id)).length,total=plants.length;
 const status=count===0?'open':count===total?'full':'partial';
 return {delivered,count,total,status,unsigned:notes.filter(n=>!n.signature).length};
}
export const deliveryLabels={open:'Nicht geliefert',partial:'Teilweise geliefert',full:'Vollständig geliefert'};
export function deliveryMatches(note,event){
 return event.kind==='delivery'&&(!event.plantId||note.plants.some(p=>p.id===event.plantId));
}
export const deliverySummary=n=>({id:n.id,number:n.number,date:n.date,signed:!!n.signature});
