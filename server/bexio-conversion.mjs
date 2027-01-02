import {problem} from './bexio-api.mjs';

// Only called for an approved SchaltBase order after the amount check.
// Each action is conditional on a fresh read. In particular, an interrupted
// conversion can resume at pending or confirmed without reissuing a quote.
export async function convertQuote(quote,request,check,createOrder){
 const path='/2.0/kb_offer/'+quote.id;
 let current=quote;
 for(const [from,action,to] of [[1,'issue',2],[2,'accept',3]]){
  if(current.kb_item_status_id!==from)continue;
  const result=await request(path+'/'+action,{method:'POST'});
  if(result?.success!==true)problem('rejected');
  current=await request(path);
  if(current?.kb_item_status_id!==to)problem('conflict');
  check(current);
 }
 if(current.kb_item_status_id!==3)problem('conflict');
 // Reference only the positions just checked against the approved snapshot.
 const positions=current.positions.map(({id,type,amount})=>({id,type,amount:Number(amount)}));
 return createOrder(path+'/order',{positions});
}
