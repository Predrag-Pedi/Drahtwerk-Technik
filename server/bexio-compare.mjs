import {digest} from './security.mjs';
import {validId,problem} from './bexio-api.mjs';
import {compareTotals} from './bexio-rounding.mjs';
const cents=value=>value==null||value===''?NaN:Math.round(Number(value)*100);
const label=t=>String(t||'').trim().slice(0,200);
const plain=t=>label(t).replace(/[<>]/g,' ');

export function quoteBody(data,config,contact,reference){
 const {tax,owner,currency,mode}=config;
 if(tax.rate!==data.vat)problem('tax');
 const rows=mode==='total'?[{name:data.title,value:data.net}]:data.positions;
 return {title:plain(data.title),contact_id:contact,user_id:owner,currency_id:currency,api_reference:reference,
  mwst_type:tax.id?0:2,mwst_is_net:true,positions:rows.map(p=>({
   type:'KbPositionCustom',text:plain(p.name),amount:'1.000000',unit_price:(p.value/100).toFixed(2),
   discount_in_percent:'0.000000',...(tax.id?{tax_id:tax.id}:{})}))};
}
const comparable=p=>[String(p.text??'').trim(),Number(p.amount),cents(p.unit_price),Number(p.discount_in_percent||0),p.tax_id??null,!!p.is_optional];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function signature(q){
 return digest(JSON.stringify([q.title,q.contact_id,q.currency_id,q.mwst_type,q.mwst_is_net,
  q.positions.map(p=>[p.id,p.type,...comparable(p)])]));
}
function validateQuote(q,ref,id){
 if(!validId(q?.id)||q.id!==id||q.api_reference!==ref||!Array.isArray(q.positions)||
    q.positions.some(p=>p.type!=='KbPositionCustom'||!validId(p.id)))problem('conflict');
}
function compareQuote(q,body,data){
 if(q.mwst_type!==body.mwst_type||q.mwst_is_net!==body.mwst_is_net)return {kind:'tax'};
 if(q.contact_id!==body.contact_id||q.currency_id!==body.currency_id||q.title!==body.title)return {kind:'header'};
 if(!same(q.positions.map(comparable),body.positions.map(comparable))||
    q.positions.some((p,i)=>Number(p.unit_price)!==Number(body.positions[i].unit_price)))return {kind:'positions'};
 if(q.positions.some(p=>p.tax_value!=null&&Number(p.tax_value)!==data.vat))return {kind:'tax'};
 return compareTotals(q,data);
}
export {cents,label,comparable,same,signature,validateQuote,compareQuote};
