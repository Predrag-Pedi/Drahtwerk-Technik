import {shiftBooking,durationDays} from './planning-model.mjs';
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

export function enableDrag(calendar,{find,drop}) {
  let drag, suppress=false;
  const hint=document.createElement('div');
  hint.className='plan-drag-tip';
  function cancel() {
    if (!drag) return;
    const {bar,preview,parts,pointer}=drag;
    drag=null;
    if (bar.hasPointerCapture(pointer)) bar.releasePointerCapture(pointer);
    preview?.remove();
    for (const part of parts) part.classList.remove('drag-source');
    hint.remove();
  }
  calendar.addEventListener('pointerdown',e=>{
    if (!e.isPrimary || e.button!==0 || drag) return;
    suppress=false;
    const bar=e.target.closest('[data-adjustable]');
    const event=bar&&find(bar.dataset.event);
    if (!event) return;
    const row=bar.closest('.week-row'),grid=row.parentElement;
    const slots=Array.from(row.querySelectorAll('.day-slot'),s=>s.getBoundingClientRect());
    // Inactive staff have no add buttons, but existing bookings can still be adjusted.
    const dates=Array.from(grid.querySelectorAll('.week-day'),el=>el.dataset.day);
    const edge=e.target.closest('[data-edge]')?.dataset.edge||'move';
    const parts=Array.from(row.querySelectorAll('[data-adjustable]')).filter(b=>b.dataset.event===event.id);
    drag={bar,event,edge,staffId:row.dataset.row,parts,pointer:e.pointerId,
      slots,dates,x:e.clientX,y:e.clientY,grid,left:grid.scrollLeft};
    bar.setPointerCapture(e.pointerId);
  });
  calendar.addEventListener('pointermove',e=>{
    if (!drag||e.pointerId!==drag.pointer) return;
    const {bar,event,edge,dates,slots,grid,x,left}=drag;
    let dx=e.clientX-x+grid.scrollLeft-left;
    // A phone's end grip is at the screen edge. Dragging down/up there adds/removes days.
    const dy=e.clientY-drag.y;
    if (slots.length===1&&edge!=='move'&&Math.abs(dy)>Math.abs(dx)) dx=dy;
    if (!suppress&&Math.abs(dx)<6) return;
    suppress=true;
    const range=shiftBooking(event,edge,dayOffset(slots,x,dx));
    drag.range=range;
    // A booking can run through several shared cells. Draw one preview over
    // the whole range, keeping pointer capture and the other bookings in place.
    if (!drag.preview) {
      const preview=drag.preview=bar.cloneNode(true);
      preview.classList.add('dragging');
      preview.setAttribute('aria-hidden','true');
      preview.tabIndex=-1;
      for (const part of drag.parts) part.classList.add('drag-source');
      bar.closest('.week-row').append(preview);
    }
    if (slots.length>1) {
      const clamp=d=>d<dates[0]?0:d>dates[6]?6:dates.indexOf(d);
      drag.preview.style.gridColumn=`${clamp(range.start)+2} / ${clamp(range.end)+3}`;
    } else drag.preview.style.gridColumn='2';
    const n=durationDays(range);
    hint.textContent=fmt(range.start)+(n>1?' – '+fmt(range.end):'')+' · '+n+' '+uiText(n===1?'Tag':'Tage');
    if (!hint.isConnected) document.body.append(hint);
    hint.style.left=Math.max(8,Math.min(innerWidth-hint.offsetWidth-8,e.clientX-hint.offsetWidth/2))+'px';
    hint.style.top=Math.max(8,e.clientY-60)+'px';
  });
  calendar.addEventListener('pointerup',e=>{
    if (!drag||e.pointerId!==drag.pointer) return;
    const {event,range,staffId}=drag;
    cancel();
    if (range&&(event.start!==range.start||event.end!==range.end)) drop(event,range,staffId);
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
