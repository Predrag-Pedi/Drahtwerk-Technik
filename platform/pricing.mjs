import {modules} from './model.mjs';

// Monetary amounts are integer Swiss centimes, including the stored contract.
// Round once on the full annual invoice, never on each licence or module.
export const tools=['workshop','planning','offers','reports','inventory','cad','heat'];
export const toolNames={...modules,planning:'Einsatz-, Liefer- & Fahrzeugplanung',workshop:'Werkstatt-Tools & EW-Vorschriften'};
export const defaults={
 revision:1,included:6,step:3,extra:1200,discount:10,
 packages:[
  {id:'workshop',name:'Werkstatt',price:4900,modules:['workshop','planning','inventory']},
  {id:'office',name:'Büro',price:5900,modules:['offers','reports','inventory']},
  {id:'office-cad',name:'Büro + CAD',price:8900,modules:['offers','reports','inventory','cad']},
  {id:'all',name:'Komplett',price:11900,modules:[...tools]}
 ],
 custom:{name:'Individuell',price:900,prices:{workshop:1600,planning:3000,offers:3300,reports:1500,inventory:1200,cad:2900,heat:500}}
};
const amount=new Intl.NumberFormat('de-CH',{minimumFractionDigits:2,maximumFractionDigits:2});
export const money=rappen=>'CHF '+amount.format(rappen/100).replace(/\.00$/,'');
const insist=(ok,message)=>{if(!ok)throw new Error(message);};
function integer(value,min,max,message){
 insist(Number.isSafeInteger(value)&&value>=min&&value<=max,message);
 return value;
}
const price=value=>integer(value,0,10000000,'Preis in CHF prüfen.');
function selection(keys){
 insist(Array.isArray(keys)&&keys.length>0&&keys.every(key=>tools.includes(key))&&new Set(keys).size===keys.length,'Mindestens ein gültiges Modul auswählen.');
 return [...keys];
}

// Project only public fields. Drafts, contracts and unrelated input never go
// into the catalogue served by the public endpoint.
export function catalogue(input){
 const names=new Set(),ids=new Set(['custom']);
 function common(row){
  const name=typeof row?.name==='string'?row.name.trim():'';
  insist(name.length>0&&name.length<=50&&!/[\u0000-\u001f]/.test(name)&&!names.has(name.toLowerCase()),'Eindeutige Paketnamen mit bis zu 50 Zeichen angeben.');
  names.add(name.toLowerCase());
  return {name,price:price(row.price)};
 }
 insist(Array.isArray(input?.packages)&&input.packages.length>=1&&input.packages.length<=8,'Ein bis acht Pakete sind möglich.');
 const packages=input.packages.map(row=>{
  const id=row?.id;
  insist(typeof id==='string'&&/^[a-z0-9-]{1,50}$/.test(id)&&!ids.has(id),'Paketkennung prüfen.');
  ids.add(id);
  return {id,...common(row),modules:selection(row.modules)};
 });
 const custom={...common(input.custom),prices:Object.fromEntries(tools.map(k=>[k,price(input.custom.prices?.[k])]))};
 return {
  revision:integer(input.revision,1,Number.MAX_SAFE_INTEGER,'Version prüfen.'),
  included:integer(input.included,1,10000,'Inklusive Benutzerplätze prüfen.'),
  step:integer(input.step,1,100,'Grösse der Erweiterung prüfen.'),
  extra:price(input.extra),discount:integer(input.discount,0,99,'Jahresrabatt zwischen 0 und 99 % angeben.'),
  packages,custom
 };
}

// The control counts individual accounts from 1, independent of billable blocks.
export const scalePosition=(users,max)=>100*(users-1)/(max-1);
export function scaleMarks({included,step},max,width){
 const marks=[1,max];
 const candidates=[included,included+step,included+2*step,20,30,included+3*step];
 // Keep targets separate when the developer changes the block size or the
 // entered count extends the scale. Give the endpoints and included seats priority.
 if(max>30)for(let i=1;i<5;i++)candidates.push(Math.round(max*i/5));
 const gap=Math.max(24,Math.min(40,width*.08),String(max).length*9+6);
 for(const n of candidates){
  if(n>1&&n<max&&marks.every(m=>width*Math.abs(n-m)/(max-1)>=gap))marks.push(n);
 }
 return marks.sort((a,b)=>a-b);
}

export function quote(c,id,users,annual=false,selected=[]){
 integer(users,1,10000,'Anzahl aktiver Benutzerkonten prüfen.');
 insist(typeof annual==='boolean','Zahlungsweise prüfen.');
 const custom=id==='custom',p=custom?c.custom:c.packages.find(p=>p.id===id);
 insist(p,'Paket wählen.');
 const modules=custom?selection(selected):[...p.modules];
 const blocks=Math.max(0,Math.ceil((users-c.included)/c.step));
 const seats=c.included+blocks*c.step;
 insist(seats<=10000,'Für diese Teamgrösse bitte direkt Kontakt aufnehmen.');
 const base=p.price+(custom?modules.reduce((sum,key)=>sum+p.prices[key],0):0);
 const extra=blocks*c.extra,monthly=base+extra;
 const savings=annual?Math.round(monthly*12*c.discount/100):0;
 const total=annual?monthly*12-savings:monthly;
 return {packageId:id,name:p.name,modules,users,annual,blocks,seats,base,extra,monthly,total,savings,
  equivalent:annual?Math.round(total/12):total,revision:c.revision};
}

export function cheapest(c,users,annual,selected){
 const options=c.packages.filter(p=>selected.every(k=>p.modules.includes(k))).map(p=>quote(c,p.id,users,annual));
 options.push(quote(c,'custom',users,annual,selected));
 return options.sort((a,b)=>a.total-b.total||a.modules.length-b.modules.length)[0];
}
