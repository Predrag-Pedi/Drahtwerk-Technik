import {shiftBooking,durationDays,isAway} from './planning-model.mjs';
import {fmt} from './planning-view.mjs';
import {uiText} from '../ui/locale-text.mjs';

// Convert pointer travel to days using actual column centres. Weekends can be narrower.
// On a phone only one day is visible, so use a fixed step with live date feedback.
function dayOffset(slots,x,dx) {
  if (slots.length===1) return Math.round(dx/36);
  const anchor=Math.max(0,slots.findLastIndex(s=>x>=s.left));
  const first=slots[0],last=slots.at(-1);
  const slot=slots[anchor];
  const destination=slot.left+slot.width/2+dx;
  if (destination<first.left) return Math.floor((destination-first.left)/first.width)-anchor;
  if (destination>=last.right) return slots.length+Math.floor((destination-last.right)/last.width)-anchor;
  return slots.findIndex(s=>destination<s.right)-anchor;
}

export function enableDrag(calendar,{find,drop,trip}) {
  let drag, suppress=false;
  const hint=document.createElement('div');
  hint.className='plan-drag-tip';
  function cancel() {
    if (!drag) return;
    const {bar,preview,parts,pointer}=drag;
    drag.destination?.classList.remove('trip-target');
    drag=null;
    if (bar.hasPointerCapture(pointer)) bar.releasePointerCapture(pointer);
    preview?.remove();
    for (const part of parts) part.classList.remove('drag-source');
    hint.remove();
  }
  calendar.addEventListener('pointerdown',e=>{
    if (!e.isPrimary || e.button!==0 || drag) return;
    suppress=false;
    const bar=e.target.closest('[data-adjustable],[data-trip-drag]');
    const event=bar&&find(bar.dataset.event);
    if (!event) return;
    const origin=bar.closest('[data-trip-date]');
    if(origin){
      drag={origin,bar,parts:[bar],event,pointer:e.pointerId,x:e.clientX,y:e.clientY};
      bar.setPointerCapture(e.pointerId);
      return;
    }
    const row=bar.closest('.week-row'),grid=row.parentElement;
    const slots=Array.from(row.querySelectorAll('.day-slot'),s=>s.getBoundingClientRect());
    // Inactive staff have no add buttons, but existing bookings can still be adjusted.
    const dates=Array.from(grid.querySelectorAll('.week-day'),el=>el.dataset.day);
    const edge=e.target.closest('[data-edge]')?.dataset.edge||'move';
    const parts=Array.from(row.querySelectorAll('[data-adjustable]')).filter(b=>b.dataset.event===event.id);
    drag={bar,row,event,edge,staffId:row.dataset.row,parts,pointer:e.pointerId,
      slots,dates,x:e.clientX,y:e.clientY,grid,left:grid.scrollLeft};
    bar.setPointerCapture(e.pointerId);
  });
  calendar.addEventListener('pointermove',e=>{
    if (!drag||e.pointerId!==drag.pointer) return;
    const {bar,event,edge,dates,slots,grid,x,left}=drag;
    if(drag.origin){
      if(!suppress&&Math.hypot(e.clientX-x,e.clientY-drag.y)<8)return;
      suppress=true;
      const scroller=bar.closest('.fleet-grid')||calendar;
      const rect=scroller.getBoundingClientRect();
      if(e.clientY>rect.bottom-32)scroller.scrollTop+=18;
      if(e.clientY<rect.top+32)scroller.scrollTop-=18;
      if(e.clientX>rect.right-32)scroller.scrollLeft+=18;
      if(e.clientX<rect.left+32)scroller.scrollLeft-=18;
      drag.destination?.classList.remove('trip-target');
      const cell=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-trip-date]');
      const fleet=drag.origin.classList.contains('vehicle-day');
      drag.destination=cell&&calendar.contains(cell)&&(!fleet||cell.dataset.slotVehicle)?cell:null;
      if(!drag.destination){hint.remove();return;}
      cell.classList.add('trip-target');
      bar.classList.add('drag-source');
      const days=(Date.parse(cell.dataset.tripDate)-Date.parse(drag.origin.dataset.tripDate))/86400000;
      drag.range=shiftBooking(event,'move',days);
      drag.copy=e.ctrlKey||e.altKey;
      showHint(e,fmt(drag.range.start)+(drag.copy?' · '+uiText('Kopieren'):''));
      return;
    }
    const across=edge==='move'&&!isAway(event.kind);
    const bounds=grid.getBoundingClientRect();
    if(across&&suppress) {
      if(e.clientY>bounds.bottom-28)grid.scrollTop+=14;
      if(e.clientY<bounds.top+42)grid.scrollTop-=14;
    }
    let dx=e.clientX-x+grid.scrollLeft-left;
    // A phone's end grip is at the screen edge. Dragging down/up there adds/removes days.
    const dy=e.clientY-drag.y;
    if (slots.length===1&&edge!=='move'&&Math.abs(dy)>Math.abs(dx)) dx=dy;
    if (!suppress&&Math.abs(dx)<6&&(!across||Math.abs(dy)<9)) return;
    suppress=true;
    const range=shiftBooking(event,edge,dayOffset(slots,x,dx));
    const under=across&&document.elementFromPoint(e.clientX,e.clientY)?.closest('.week-row');
    const target=under&&grid.contains(under)?under:drag.row;
    drag.targetId=target.dataset.row;
    drag.copy=across&&(e.ctrlKey||e.altKey);
    drag.range=range;
    // A booking can run through several shared cells. Draw one preview over
    // the whole range, keeping pointer capture and the other bookings in place.
    if (!drag.preview) {
      const preview=drag.preview=bar.cloneNode(true);
      preview.classList.add('dragging');
      preview.setAttribute('aria-hidden','true');
      preview.tabIndex=-1;
      for (const part of drag.parts) part.classList.add('drag-source');
    }
    if(drag.preview.parentElement!==target)target.append(drag.preview);
    if (slots.length>1) {
      const clamp=d=>d<dates[0]?0:d>dates[6]?6:dates.indexOf(d);
      drag.preview.style.gridColumn=`${clamp(range.start)+2} / ${clamp(range.end)+3}`;
    } else drag.preview.style.gridColumn='2';
    const n=durationDays(range);
    let text=fmt(range.start)+(n>1?' – '+fmt(range.end):'')+' · '+n+' '+uiText(n===1?'Tag':'Tage');
    if(target!==drag.row)text+=' · '+target.querySelector('.person-label strong').textContent;
    if(drag.copy)text+=' · '+uiText('Kopieren');
    showHint(e,text);
  });
  function showHint(e,text){
    hint.textContent=text;
    if(!hint.isConnected)document.body.append(hint);
    hint.style.left=Math.max(8,Math.min(innerWidth-hint.offsetWidth-8,e.clientX-hint.offsetWidth/2))+'px';
    hint.style.top=Math.max(8,e.clientY-60)+'px';
  }
  calendar.addEventListener('pointerup',e=>{
    if (!drag||e.pointerId!==drag.pointer) return;
    const {event,range,staffId,targetId,copy,origin,destination}=drag;
    cancel();
    if(origin){
      if(destination&&destination!==origin)trip(event,range,destination.dataset.slotVehicle,copy);
      return;
    }
    if(range&&(event.start!==range.start||event.end!==range.end||targetId!==staffId||copy))
      drop(event,range,staffId,targetId,copy);
  });
  for (const type of ['pointercancel','lostpointercapture']) calendar.addEventListener(type,e=>{
    if (drag&&drag.pointer===e.pointerId) cancel();
  });
  window.addEventListener('blur',cancel);
  document.addEventListener('keydown',e=>{if (e.key==='Escape') cancel();});
  // A pointer release also fires click. A simple tap or keyboard click must still open the editor.
  calendar.addEventListener('click',e=>{
    if (suppress&&e.detail) { e.preventDefault(); e.stopImmediatePropagation(); }
  },true);
  return {cancel,get active(){return !!drag;}};
}
