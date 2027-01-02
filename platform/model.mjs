export const modules={workshop:'Werkstatt & EW',cad:'Schema & Dispo',offers:'Offerten & Aufträge',heat:'Wärmeberechnung',reports:'Regierapporte',inventory:'Lagerverwaltung',planning:'Einsatzplanung'};
export const workshopTools={rails:'Schienenrechner',ew:'EW-Vorschriften',wireColors:'Drahtfarben',wires:'Litzenquerschnitte',copper:'Kupferschienen',smissline:'ABB Smissline',uniway:'Hager Uniway',spacing:'Aufbauabstände'};
export const technicalTabs={litzen:'wires',kupfer:'copper',abb:'smissline',uniway:'uniway'};
export const permissionLabels={...workshopTools,cad:modules.cad,offers:'Offerten',orders:'Aufträge',planning:modules.planning,heat:modules.heat,reports:modules.reports,customers:'Kundenstamm',inventory:modules.inventory};
// Personal access is a planning-only view, scoped on the server to the linked staff record.
export const mayReadTool=(key,level)=>level==='read'||level==='write'||(key==='planning'&&level==='own');
export const permissionKeys=['workshop',...Object.keys(permissionLabels)];
export const licenseModule=key=>Object.prototype.hasOwnProperty.call(workshopTools,key)?'workshop':key==='orders'?'offers':key;
export const planAllows=(plan,key)=>key==='customers'?['offers','cad','heat','reports'].some(k=>plan?.modules.includes(k)):Boolean(plan?.modules.includes(licenseModule(key)));
export const initialPlans=[
 {id:'basis',name:'Basis',modules:['workshop','reports','inventory'],seats:3},
 {id:'planung',name:'Planung',modules:['workshop','cad','reports','inventory'],seats:5},
 {id:'komplett',name:'Komplett',modules:Object.keys(modules),seats:10}
];
// Reserved namespace outside the editable plan IDs and the public prices.
export const demoPlan={id:'internal:demo',name:'Demo',modules:Object.keys(modules),seats:6};
export const profileFields={name:'Firmenname auf Dokumenten',street:'Strasse / Nr.',postcode:'PLZ',city:'Ort',country:'Land',email:'E-Mail',phone:'Telefon',website:'Webseite',vat:'MWST-Nummer'};
export const emptyProfile=()=>Object.fromEntries([...Object.keys(profileFields),'logo'].map(k=>[k,'']));
export const swissDay=(date=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Zurich'}).format(date);
export function licenseActive(company,day=swissDay()){return Boolean(company?.enabled&&company.startsOn<=day&&company.endsOn>=day);}
export const adminWriteTools=['orders','inventory','planning'];
// Stored tool rights, including older accounts with a single workshop setting.
// Copying these settings must never include the administrator's implicit rights.
export function configuredPermissions(permissions,plan){
 const result=Object.fromEntries(permissionKeys.map(k=>{
  if(!planAllows(plan,k))return [k,'none'];
  const fallback=k==='orders'?permissions?.offers:licenseModule(k)==='workshop'?permissions?.workshop:undefined;
  return [k,permissions?.[k]??fallback??'none'];
 }));
 if(planAllows(plan,'customers')&&permissions?.customers===undefined){
  const levels=['cad','offers','heat','reports'].map(k=>result[k]);
  result.customers=levels.includes('write')?'write':levels.includes('read')?'read':'none';
 }
 return result;
}
export function permissionsFor(user,company,plan){
 const activePlan=licenseActive(company)?plan:null;
 const result=user.role==='developer'?Object.fromEntries(permissionKeys.map(k=>[k,'write'])):configuredPermissions(user.permissions,activePlan);
 if(user.role==='admin')for(const key of adminWriteTools)if(planAllows(activePlan,key))result[key]='write';
 result.workshop=Object.keys(workshopTools).some(k=>result[k]==='write')?'write':Object.keys(workshopTools).some(k=>result[k]==='read')?'read':'none';return result;
}
export function pageTool(path,hash=''){
 if(/^(schienenrechner\.html)/.test(path))return 'rails';
 if(/^(EW\/|ew\/|ew\.html|ew-.*\.json)/.test(path))return 'ew';
 if(/^(drahtfarben\.(html|txt))/.test(path))return 'wireColors';
 if(/^(Aufbauabstaende\/|aufbauabstaende\.html|aufbau-.*\.json)/.test(path))return 'spacing';
 if(path==='technik.html')return Object.prototype.hasOwnProperty.call(technicalTabs,hash.slice(1))?technicalTabs[hash.slice(1)]:'technical';
 return pageModule(path);
}
export function pageModule(path){if(path==='planung.html')return 'planning';if(path==='lager.html')return 'inventory';if(path==='auftraege.html')return 'orders';if(path==='lieferscheine.html')return 'deliveries';if(path==='kunden.html')return 'customers';if(/^(regie\/|regierapport\.html)/.test(path))return 'reports';if(/^(cad(?:\/|\.html))/.test(path))return 'cad';if(/^(offerten(?:\/|\.html))/.test(path))return 'offers';if(/^(waerme\/|waermeberechnung\.html)/.test(path))return 'heat';if(/^(EW\/|ew\/|Aufbauabstaende\/|(?:technik|ew|schienenrechner|drahtfarben|aufbauabstaende)\.html|(?:ew|aufbau)-.*\.json)/.test(path))return 'workshop';return null;}
