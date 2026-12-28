// All examples belong to one open exercise. Never serialise a customer's work
// or any practice input into the tab's cross-page tour handover.
import {swissDay,mayReadTool} from './model.mjs';
import {templateTools} from './workshop-model.mjs';

export function sampleOffer(){
 return {
  id:'offer-example',number:'OF-DEMO-01',date:swissDay(),customer:'SchaltBase Demo',
  project:'Verteilung Werkstatt',address:'Werkstatt',status:'approved',
  intro:'',closing:'',markup:0,rate:100,discount:0,vatRate:8.1,outputMode:'plant',
  plants:[{id:'hv',name:'Hauptverteilung',parts:[{id:'field',name:'Feld 1',items:[
   {id:'example',article:'',name:'FI/LS 1P+N',qty:2,unit:'Stk.',price:65,minutes:15}
  ]}]}]
 };
}
export function sampleOrder(offer=sampleOffer()){
 return {...structuredClone(offer),id:'order-example',number:'AU-DEMO-01',documentType:'order',
  sourceOfferId:offer.id,sourceOfferNumber:offer.number,status:'open',intro:'',closing:'',
  deliveryDate:'',internalNotes:'',reference:'',companyProfile:{name:'SchaltBase Demo'}};
}
export function practiceData(permissions,source={}){
 const date=swissDay(),order=source.order||sampleOrder();
 const member='Team 01';
 const report={id:'report-example',value:{
  version:1,number:'RR-DEMO-01',status:'draft',date,employee:member,customer:order.customer,
  project:order.project,location:order.address,km:20,travelHours:0.5,expenses:0,completed:true,notes:'',
  work:[{date,employee:member,activity:'Verdrahtung geprüft',hours:2}],
  materials:[{article:'',description:'FI/LS 1P+N',quantity:2,unit:'Stk.'}]
 }};
 const customer={id:'customer-example',value:{name:'SchaltBase Demo',number:'KD-DEMO-01',
  contacts:[{name:'Werkstatt',email:'werkstatt@example.org'}]}};
 return {permissions:{...permissions},member,order:structuredClone(order),records:{
  offers:permissions.offers==='write'?[]:[sampleOffer()],
  customers:[customer],reports:permissions.reports==='write'?[]:[report]
 }};
}

// Used by the exercise document only. Unrecognised operations fail closed.
export function memoryClient(data){
 const {permissions,records}=data;
 const stock={items:[],orders:[],movements:[],settings:{locationsEnabled:false}};
 const templates=new Map();
 if(permissions.inventory==='read')stock.items.push({article:'DEMO-01',name:'FI/LS 1P+N',minimum:5,quantity:3,unit:'Stk.',kind:'quantity'});
 const can=(key,write=false)=>write?permissions[key]==='write':mayReadTool(key,permissions[key]);
 function plan(){
  if(data.planning)return data.planning;
  const {order}=data;
  const own=permissions.planning==='own';
  const staff=['#1d58d5','#07846d','#8156c9'].map((colour,i)=>({
   id:'member'+i,name:'Team 0'+(i+1),role:i?'Montage':'Werkstatt',active:true,colour
  }));
  const resources={groups:[],statuses:[{id:'confirmed',name:'Bestätigt',colour:'#078357'}],
   vehicles:[{id:'van',name:'Transporter',plate:'DEMO',purpose:'Lieferung'}]};
  const events=can('planning',true)?[]:[{id:'booking',kind:'delivery',activity:'delivery',staffIds:['member0'],
   start:swissDay(),end:swissDay(),from:'',to:'',title:'Verteilung Werkstatt',location:'Werkstatt',notes:''}];
  return data.planning={staff:own?staff.slice(0,1):staff,events,resources,own,myStaffId:'member0',
   orders:can('orders')?[{...order,revision:1}]:[]};
 }
 const listRecords=async area=>structuredClone(records[area]||[]);
 async function readRecord(area,id){
  if(area==='offers')return id==='offers'?listRecords(area):undefined;
  return structuredClone(records[area]?.find(row=>row.id===id)?.value);
 }
 async function writeRecord(area,id,value){
  if(!can(area,true)||!Object.hasOwn(records,area))throw Error('Keine Schreibrechte.');
  const copy=structuredClone(value);
  if(area==='offers'&&id==='offers')records.offers=copy;
  else if(area==='reports'||area==='customers'){
   const number=area==='reports'?'RR-DEMO-02':'KD-DEMO-02';
   copy.number=number;copy.numberAssigned=true;
   records[area]=[{id,value:copy},...records[area].filter(row=>row.id!==id)];
   return {number};
  }else throw Error('Unbekannte Übung.');
  return {};
 }
 async function api(path,{method='GET',body}={}){
  if(data.tool==='workshopTemplates'){
   const tool=Object.keys(templateTools).find(k=>path==='/company/workshop/'+k&&can(k,true));
   if(tool&&method==='PUT'){
    const result={source:'company',revision:1,value:structuredClone(body.value)};
    if(tool==='ew'||tool==='spacing')result.standard={folders:[]};
    templates.set(tool,result);
    return structuredClone(result);
   }
   if(method==='GET'&&templates.has(tool))return structuredClone(templates.get(tool));
   if(method==='GET'&&tool==='wireColors')return {value:{groups:[{id:'example',name:'Demo',rows:[]}]},revision:0,source:'standard'};
   if(method==='GET'&&(tool==='spacing'||tool==='ew'))return {value:{folders:[]},standard:{folders:[]},revision:0,source:'standard'};
   if(method==='GET'&&['spacing','ew'].some(k=>can(k,true)&&path==='/company/workshop/'+k+'/files'))
    return {files:[],limitBytes:0,usedBytes:0};
  }
  if(method==='GET'){
   if(path.startsWith('/company/changes?'))return {entries:[]};
   if(path.startsWith('/company/project-view/'))return {scope:'all',leaders:[],owners:[],cover:[]};
   if(path.startsWith('/company/numbering/'))return {enabled:true,leaders:[]};
   if(path==='/company/planning')return structuredClone(plan());
   if(path==='/company/workshop/rails'){
    const {railProfiles}=await import('./workshop-model.mjs');
    return {value:railProfiles(),source:'standard',revision:0};
   }
   if(path==='/company/workshop/smissline'||path==='/company/workshop/copper'){
    const {standardBusbars}=await import('./busbars.mjs');
    return {value:standardBusbars(path.split('/').at(-1)),source:'standard',revision:0};
   }
   if(path==='/company/inventory')return structuredClone(stock);
   if(path==='/company/catalog')return {revision:1,count:0,chunks:0};
   if(path==='/company/inventory/availability')return [];
   if(path==='/company/orders')return can('orders')&&data.tool==='orders'?[{id:data.order.id,value:structuredClone(data.order),revision:1}]:[];
   if(path==='/company/orders/choices'&&can('orders'))return [{...structuredClone(data.order),location:data.order.address}];
   if(path==='/company/orders/'+data.order.id+'/links')return {};
  }
  if(method==='POST'&&path==='/company/planning/events'&&can('planning',true)){
   const state=plan(),v=body.value,o=state.orders.find(order=>order.id===v.orderId);
   state.events.push({...v,id:'booking',revision:1,number:o?.number||'',project:o?.project||'',
    title:v.title||o?.project||'',plantName:o?.plants.find(p=>p.id===v.plantId)?.name||''});
   return structuredClone(state);
  }
  if(method==='POST'&&path==='/company/inventory/items'&&can('inventory',true)){
   stock.items.push(structuredClone(body.value));return {};
  }
  if(method==='POST'&&path==='/company/offer-number'&&can('offers',true))
   return {number:'OF-DEMO-01',template:{intro:'',closing:''}};
  if(method==='POST'&&path==='/company/inventory/preview')return [];
  if(method==='PATCH'&&path==='/company/orders/'+data.order.id&&can('orders',true)){
   Object.assign(data.order,structuredClone(body.value));
   return {revision:2,value:structuredClone(data.order)};
  }
  throw Error('In der Übung nicht verfügbar.');
 }
 return {api,can,listRecords,readRecord,writeRecord};
}
