import {isDeepStrictEqual} from 'node:util';
import {fail} from './security.mjs';

// An order belongs to the project. The plant mapping follows distribution IDs,
// independent of the active editor tab, distribution names and plant order.
export function checkCadOrder(db,s,id,value,old,requireArea){
 const previous=old&&JSON.parse(old.data);
 if(!previous?.orderId&&!value?.orderId)return;
 if(!value||typeof value!=='object'||Array.isArray(value)||value.id!==id)
  fail(400,'Ungültige CAD-Projektdatei.');
 const changed=value.orderId!==previous?.orderId||!isDeepStrictEqual(value.plantIds,previous?.plantIds);
 if(changed){
  requireArea(s,'orders');
  if(s.support)fail(403,'Keine Berechtigung für diese Ablage.');
 }
 if(value.orderId===''){
  delete value.plantIds;
  return;
 }
 if(typeof value.orderId!=='string'||!value.plantIds||typeof value.plantIds!=='object'||Array.isArray(value.plantIds))
  fail(400,'CAD-Verknüpfung prüfen.');
 const order=db.prepare(`SELECT data->>'$.number' AS number, data->>'$.status' AS status,
  (SELECT json_group_array(p.value->>'$.id') FROM json_each(records.data,'$.plants') p) AS plants
  FROM records WHERE company_id=? AND area='orders' AND id=?`).get(s.company.id,value.orderId);
 // Existing drawings remain editable while their order is in the recycle bin.
 // The filing queue is paused until that same order is restored.
 if(changed&&(!order?.number||order.status==='cancelled'))fail(409,'Dieser Auftrag ist nicht verfügbar.');
 const plants=order&&new Set(JSON.parse(order.plants));
 const others=value.otherDistributions??[];
 if(!Array.isArray(others))fail(400,'Ungültige CAD-Projektdatei.');
 const boards=[value,...others].map(book=>book?.distribution?.id);
 if(boards.length!==new Set(boards).size||boards.length!==Object.keys(value.plantIds).length||
    boards.some(key=>typeof key!=='string'||!key||!Object.hasOwn(value.plantIds,key)||plants&&!plants.has(value.plantIds[key])))
  fail(400,'Bitte für jede Verteilung eine Anlage des Auftrags wählen.');
 value.order=order?.number||previous.order;
}
