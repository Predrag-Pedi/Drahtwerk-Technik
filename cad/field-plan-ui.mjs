import {action,dialog,el,selectField,textField} from './plan-dialog.mjs';
import {fieldSystems,validateFieldPlan} from './field-plan.mjs';
import {defaultConfig,validateDispoConfig} from './dispo.mjs?v=20261119-9';

export function openFieldPlan(doc,page,save){
 const {box,body,footer,error,show}=dialog('Felder zuordnen',doc.distribution.name+' · Dispo '+page.number,'plan-allocation');
 const c={...defaultConfig(),...page.dispoConfig},prior=c.fieldPlan||[];
 const sheets=doc.pages.filter(p=>p.type==='schema'&&!p.standardType);
 const options=[['','Automatisch'],...Array.from({length:12},(_,i)=>[String(i+1),'Feld '+(i+1)])];
 const assignments=new Map(),settings=new Map(),panel=el('div',null,'field-options');
 body.append(el('p','Wähle ein Feld für alle Geräte eines Schemablatts. Die übrigen Geräte werden automatisch verteilt. Die Aufteilung gilt für alle Varianten dieser Dispo.','plan-hint'));
 if(!sheets.length)body.append(el('p','Zuerst ein Schemablatt anlegen.','plan-hint'));
 if(prior.some(row=>row.pages.some(id=>!sheets.some(p=>p.id===id))))body.append(el('p','Ein zugeordnetes Blatt fehlt. Beim Speichern entfällt seine Zuordnung.','plan-hint'));
 for(const p of sheets){
  const selected=prior.find(r=>r.pages.includes(p.id));
  const {field,input}=selectField(p.number+' · '+p.title,options,String(selected?.field||''));
  field.classList.add('page-field');field.firstChild.translate=false;
  input.onchange=render;assignments.set(p.id,input);body.append(field);
 }
 body.append(panel);
 const used=()=>[...new Set([...assignments.values()].map(v=>Number(v.value)).filter(Boolean))].sort((a,b)=>a-b);
 function render(){
  panel.replaceChildren();error.textContent='';
  if(used().length)panel.append(el('h3','System und Platzreserve'),el('p','Ein leeres Prozentfeld verwendet die Reserve der Variante. Feste Vorgaben bleiben auch beim Systemwechsel erhalten.','plan-hint'));
  for(const n of used()){
   if(!settings.has(n)){
    const row=prior.find(r=>r.field===n),card=el('div',null,'field-allocation');
    const system=selectField('Aufbau',Object.entries(fieldSystems),row?.system||'auto');
    const reserve=textField('Reserve (%)',row?.reserve??'',5,'number');
    Object.assign(reserve.input,{min:'0',max:'60',step:'any',placeholder:String(c.reserve)});
    card.append(el('strong','Feld '+n),system.field,reserve.field);
    settings.set(n,{card,system:system.input,reserve:reserve.input});
   }
   panel.append(settings.get(n).card);
  }
 }
 function apply(compare){
  try{
   const fieldPlan=validateFieldPlan(used().map(field=>{
    const {system,reserve}=settings.get(field);
    if(!reserve.checkValidity())throw Error('Feld '+field+' braucht einen Wert zwischen 0 und 60 %.');
    const pages=[...assignments].filter(([,input])=>Number(input.value)===field).map(([id])=>id);
    return {field,system:system.value,reserve:reserve.value===''?null:Number(reserve.value),pages};
   }));
   const config=validateDispoConfig({...c,fieldPlan});
   box.close();save(config,compare);
  }catch(ex){error.textContent=ex.message;}
 }
 footer.append(action('Alles automatisch',()=>{for(const input of assignments.values())input.value='';render();}),
  action('Speichern',()=>apply(false)),action('Varianten vergleichen',()=>apply(true),'primary'));
 render();show();
}
