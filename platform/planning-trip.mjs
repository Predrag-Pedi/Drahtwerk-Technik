import {esc,vehicleSpecs} from './planning-view.mjs';
import {fieldKinds} from './planning-model.mjs';
import {vehicleConflict,plantConflict,deliveryHints,excessWeight} from './planning-resources.mjs';

const $=id=>document.getElementById(id);
const option=(id,name)=>`<option value="${esc(id)}" translate="no">${esc(name)}</option>`;
const inputs=['contact','phone','arrival','fieldCount','weight','equipment'];
export function tripFields({resources},draft) {
  const vehicles=resources.vehicles.filter(v=>!v.retired||v.id===draft.vehicleId);
  return `<label id="statusField">Lieferstatus<select id="statusId"><option value="">Ohne Status</option>
      ${resources.statuses.map(v=>option(v.id,v.name)).join('')}</select></label>
    <label id="vehicleField">Fahrzeug<select id="vehicleId"><option value="">Ohne Fahrzeug</option>
      ${vehicles.map(v=>option(v.id,[v.name,v.plate,v.purpose].filter(Boolean).join(' · '))).join('')}</select></label>
    <div id="vehicleSpecs" class="wide"></div>
    <div class="wide" id="tripWarnings" role="status"></div>
    <details id="tripDetails" class="wide" ${inputs.some(key=>draft[key])?'open':''}>
      <summary>Lieferdetails</summary>
      <div class="fields">
        <label>Kontakt vor Ort<input id="contact" maxlength="150" value="${esc(draft.contact)}"></label>
        <label>Telefon<input id="phone" type="tel" maxlength="60" value="${esc(draft.phone)}"></label>
        <label>Ankunft vor Ort<input id="arrival" type="time" value="${esc(draft.arrival)}"></label>
        <p>Für die Fahrzeugreservation gelten Abfahrt und Ende. Ohne Zeitangabe ist der ganze Tag reserviert.</p>
        <label>Anzahl Felder<input id="fieldCount" type="number" min="1" max="10000000" step="1" value="${esc(draft.fieldCount)}"></label>
        <label>Gewicht (kg)<input id="weight" type="number" min="0.01" max="10000000" step="any" value="${esc(draft.weight)}" aria-describedby="weightHint"><small id="weightHint"></small></label>
        <label class="wide">Hilfsmittel<input id="equipment" maxlength="300" value="${esc(draft.equipment)}"></label>
        <button type="button" class="wide" id="takeAddress" hidden>Adresse und Kontakt aus Auftrag übernehmen</button>
      </div>
    </details>`;
}
export function initTrip(state,draft,order,writable) {
  const vehicle=$('vehicleId'),status=$('statusId'),plant=$('plantId');
  vehicle.value=draft.vehicleId||'';
  status.value=draft.statusId||'';
  const selectedVehicle=id=>state.resources.vehicles.find(v=>v.id===id);
  $('takeAddress').onclick=()=>{
    const o=order();
    if(o?.address)$('place').value=o.address.replace(/\s*\n\s*/g,', ').slice(0,200);
    if(o?.contact)$('contact').value=o.contact.slice(0,150);
  };
  let lastOrder;
  function source() {
    const o=order(),field=fieldKinds.includes($('kind').value),id=$('order').value;
    if(lastOrder!==id){
      const plants=o?.plants||[];
      plant.innerHTML='<option value="">Gesamter Auftrag</option>'+plants.map(p=>option(p.id,p.name)).join('');
      if(id&&draft.orderId===id&&draft.plantId){
        if(!plants.some(p=>p.id===draft.plantId))plant.innerHTML+=option(draft.plantId,draft.plantName||'–');
        plant.value=draft.plantId;
      }
      lastOrder=id;
    }
    $('plantField').hidden=plant.options.length<2||!id;
    plant.disabled=!o;
    for(const key of ['statusField','vehicleField','tripDetails'])$(key).hidden=!field;
    for(const key of inputs)$(key).disabled=!field;
    $('takeAddress').hidden=!writable||!(o?.address||o?.contact);
    $('fromTitle').textContent=field?'Abfahrt':'Beginn';
    $('placeTitle').textContent=field?'Lieferadresse / Einsatzort':'Einsatzort';
  }
  function read(kind) {
    const data=plant.value&&$('order').value?{plantId:plant.value}:{};
    if(fieldKinds.includes(kind)) {
      data.vehicleId=vehicle.value;
      data.statusId=status.value;
      for(const key of inputs)if($(key).value&&!(key==='arrival'&&$('wholeDay').checked))data[key]=['weight','fieldCount'].includes(key)?$(key).valueAsNumber:$(key).value;
    }
    return data;
  }
  function check(event,calendar) {
    $('arrival').disabled=$('tripDetails').hidden||$('wholeDay').checked;
    status.style.borderLeftColor=state.resources.statuses.find(s=>s.id===status.value)?.colour||'';
    const v=selectedVehicle(event.vehicleId);
    vehicle.title=v?.purpose||'';
    $('vehicleSpecs').innerHTML=vehicleSpecs(v);
    const excess=excessWeight(v,event.weight);
    $('weightHint').innerHTML=excess?`<span>Nutzlast überschritten</span> · +${excess} kg`:'';
    const clash=vehicleConflict(event,state.events,calendar.holidays);
    const repeated=plantConflict(event,state.events,calendar.holidays);
    const hints=deliveryHints(event,state.events,false,calendar.holidays);
    $('tripWarnings').innerHTML=(clash?`<p class="over-limit">Fahrzeug ist für diesen Zeitraum bereits reserviert.</p>`:'')+
      (repeated?'<p class="over-limit">Diese Anlage ist an diesem Tag bereits eingeplant.</p>':'')+
      (excess?`<p class="over-limit"><b>Nutzlast überschritten</b> · +${excess} kg</p>`:'')+
      hints.map(h=>`<p>${h}</p>`).join('');
    return !!(clash||repeated);
  }
  return {source,read,check};
}
