import {recordChanges} from './changes.mjs';
import {randomUUID} from 'node:crypto';
import {digest,fail} from './security.mjs';
import {audit} from './db.mjs';

// One short-lived undo per company on this connection. Temporary rows participate
// in the same transaction as the booking and never go into company backups.
export function bookingUndo({db,clock,save,setDeliveryDate,requireArea}) {
  db.exec(`CREATE TEMP TABLE IF NOT EXISTS planning_undo (
    company TEXT PRIMARY KEY, author TEXT, token TEXT, expires INTEGER,
    version TEXT, changes TEXT
  )`);
  const event=db.prepare("SELECT id,data,revision FROM records WHERE company_id=? AND area='planningEvents' AND id=?");
  const remove=db.prepare("DELETE FROM records WHERE company_id=? AND area='planningEvents' AND id=?");
  // Also detect changes made by other connections and by the order editor.
  const versions=db.prepare(`SELECT area,id,revision,updated_at FROM records WHERE company_id=?
    AND area IN ('planningStaff','planningEvents','planningCalendar','orders') ORDER BY area,id`);
  const version=company=>digest(JSON.stringify(versions.all(company)));
  const discard=company=>db.prepare('DELETE FROM planning_undo WHERE company=? OR expires<=?').run(company,clock());

  function begin(s,id) {
    const company=s.company.id;
    const before=id?event.get(company,id):null;
    const changes={before,created:[]};
    return {
      created(key){changes.created.push(key);},
      order(o){changes.order={id:o.id,date:o.deliveryDate||'',revision:o.revision+1};},
      finish(){
        discard(company);
        const token=randomUUID(),ttl=10*60*1000;
        db.prepare('INSERT INTO planning_undo VALUES (?,?,?,?,?,?)')
          .run(company,s.user.id,token,clock()+ttl,version(company),JSON.stringify(changes));
        // Only the tab that saved the booking receives the handle.
        return {token,ttl};
      }
    };
  }
  function restore(s,token) {
    const company=s.company.id;
    const row=db.prepare('SELECT * FROM planning_undo WHERE company=? AND author=?').get(company,s.user.id);
    if(!row||row.token!==token||row.expires<=clock()||row.version!==version(company))
      fail(409,'Rückgängig nicht mehr möglich. Die Planung wurde geändert oder die Zeit ist abgelaufen.');
    const {before,created,order}=JSON.parse(row.changes);
    for(const id of created) {
      recordChanges(db,s,clock,'planningEvents',id,event.get(company,id)?.data,undefined);
      remove.run(company,id);
      audit(db,s.user.id,company,'planning.undo',id);
    }
    if(before) {
      const current=event.get(company,before.id);
      const original=JSON.parse(before.data);
      // A dispatcher without the order module can remove and restore an
      // existing assignment. Changing its order association still needs access.
      if(current&&original.orderId&&original.orderId!==JSON.parse(current.data).orderId)requireArea(s,'orders');
      // Never rewind a revision, even when restoring a deleted appointment.
      if(!current)db.prepare("DELETE FROM recycle WHERE company_id=? AND area='planningEvents' AND record_id=?").run(company,before.id);
      save(s,'planningEvents',before.id,original,current?.revision??before.revision);
      audit(db,s.user.id,company,'planning.undo',before.id);
    }
    if(order)setDeliveryDate(s,order.id,order.revision,order.date);
    discard(company);
  }
  return {begin,restore,discard};
}
