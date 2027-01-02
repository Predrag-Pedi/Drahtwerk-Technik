import {offer} from '../offerten/core.mjs';
export function quote(id='sample'){
 const doc={...offer(),id,number:'OF-01001',customer:'Muster Elektro AG',customerEmail:'info@muster.invalid',project:'Werkhalle'};
 doc.plants[0].parts[0].items=[{id:'x',article:'SKU',name:'Intern',unit:'Stk.',qty:1,price:100,minutes:0}];
 return doc;
}
// Local fixtures only. All hosts below are intercepted by the injected transport.
export function mockBexio(){
 let nr=100;
 const f={
  remote:10,contacts:[{id:7,nr:'K-0017',mail:'info@muster.invalid',name_1:'Muster Elektro AG',city:'Baden'}],
  calls:[],quotes:new Map(),orders:[],deliveries:[],tokens:0
 };
 f.fetch=async (url,{method,body,headers,redirect})=>{
  const {origin,pathname:path}=new URL(url);
  if(redirect!=='error')throw Error('Unexpected redirect policy');
  if(origin==='https://auth.bexio.com'){
   if(path.endsWith('/token')){
    const form=new URLSearchParams(body);
    if(form.get('client_secret')!=='fixture-secret'||(f.tokens&&form.get('grant_type')==='refresh_token'&&form.get('refresh_token')!=='refresh-'+f.tokens))return new Response(null,{status:400});
    f.lastGrant=form;
    f.tokens++;
    return Response.json({access_token:'access-'+f.tokens,refresh_token:'refresh-'+f.tokens,expires_in:300});
   }
   if(path.endsWith('/userinfo'))return Response.json({company_name:'SchaltBase Testbetrieb',company_id:f.remote,company_user_id:11});
  }
  if(origin!=='https://api.bexio.com'||headers.Authorization!=='Bearer access-'+f.tokens)throw Error('Unexpected request');
  const data=body&&JSON.parse(body);
  f.calls.push({method,path,data});
  const override=await f.intercept?.(path,method,data);
  if(override)return override;
  if(path==='/3.0/currencies')return Response.json([{id:1,name:'CHF'}]);
  if(path==='/3.0/taxes')return Response.json([{id:9,type:'sales_tax',display_name:'UN81 · Umsatzsteuer',code:'UN81',value:8.1}]);
  if(path==='/2.0/contact/search')return Response.json(f.contacts.filter(c=>data[0].criteria==='like'||c.mail===data[0].value));
  if(path.startsWith('/2.0/contact/'))return Response.json(f.contacts.find(c=>c.id===Number(path.split('/').at(-1))));
  if(path.startsWith('/2.0/kb_order/')){
   const sale=f.orders.find(o=>o.id===Number(path.split('/')[3]));
   if(!sale)return new Response(null,{status:404});
   if(method==='GET')return Response.json(sale);
   if(!path.endsWith('/delivery')||method!=='POST'||!data.positions?.length)throw Error('Unexpected order operation');
   const positions=data.positions.map(({id})=>sale.positions.find(p=>p.id===id));
   if(positions.some(p=>!p))return new Response(null,{status:422});
   const result={id:++nr,document_nr:'LS-00'+nr,kb_item_status_id:10,positions,contact_id:sale.contact_id};
   f.deliveries.push(result);
   return Response.json(result);
  }
  if(!path.startsWith('/2.0/kb_offer'))throw Error('Unexpected resource');
  const [, , ,id,sub,pos]=path.split('/');
  let q=f.quotes.get(Number(id));
  if(!id&&method==='POST'){
   q={...data,id:++nr,document_nr:'AN-00'+nr,kb_item_status_id:1,positions:data.positions.map((p,i)=>({...p,id:i+1}))};
   f.quotes.set(q.id,q);
  }else if(!q)return new Response(null,{status:404});
  else if((sub==='issue'||sub==='accept')&&method==='POST'){
   const required=sub==='issue'?1:2;
   if(q.kb_item_status_id!==required||data!==undefined)
    return Response.json({error_code:422,message:'Invalid quote status'},{status:422});
   q.kb_item_status_id=required+1;
   return Response.json({success:true});
  }else if(sub==='order'&&method==='POST'){
   // Exercise a strict conversion flow. A draft must never pass as an accepted quotation.
   if(q.kb_item_status_id!==3)return Response.json({error_code:422,message:'Invalid quote status'},{status:422});
   const sale={...q,id:++nr,document_nr:'AU-00'+nr,kb_item_status_id:5,positions:q.positions.map((p,i)=>({...p,id:i+500}))};
   f.orders.push(sale);
   return Response.json(sale);
  }else if(sub==='kb_position_custom'){
   if(method==='DELETE')q.positions=q.positions.filter(p=>p.id!==Number(pos));
   else if(pos)Object.assign(q.positions.find(p=>p.id===Number(pos)),data);
   else q.positions.push({...data,id:q.positions.length+1,type:'KbPositionCustom'});
  }else if(sub)return new Response(null,{status:404});
  else if(method==='POST')Object.assign(q,data);
  q.total_net=q.positions.reduce((v,p)=>v+Number(p.unit_price),0).toFixed(2);
  q.total=(Number(q.total_net)*(q.mwst_type===2?1:1.081)+(f.extra||0)).toFixed(2);
  return Response.json(q,{status:id?200:201});
 };
 return f;
}
