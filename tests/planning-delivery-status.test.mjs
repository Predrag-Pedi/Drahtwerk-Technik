import test from 'node:test';
import assert from 'node:assert/strict';
import {card,deliveryStatus} from '../platform/planning-view.mjs';
import {deliveryList} from '../platform/planning-overviews.mjs';

test('delivery calendar and list show the company status in its own colour alongside the staff colour',t=>{
 globalThis.document={documentElement:{lang:'de-CH'}};
 t.after(()=>{delete globalThis.document;});
 const day='2026-12-24',employee={id:'m1',name:'Team 1',colour:'#146b91'};
 const e={id:'e1',title:'Anlage',kind:'delivery',activity:'delivery',staffIds:['m1'],start:day,end:day,from:'',to:'',
  status:{name:'Lieferung & Montage',colour:'#edfaff'}};
 const month=card(e,[employee],false,{delivery:true,compact:true});
 const list=deliveryList({days:[day],events:[e],people:new Map([['m1',employee]])});
 for(const markup of [month,list]){
  assert.match(markup,/--(person|edge):#146b91/);
  assert.match(markup,/class="delivery-status".*--status:#edfaff;--status-ink:#000">Lieferung &amp; Montage</);
  assert.doesNotMatch(markup,/class="status-dot"/);
 }
 assert.doesNotMatch(card(e,[employee],false),/class="delivery-status"/);
 assert.match(deliveryStatus({status:{name:'Montage',colour:'#161747'}}),/--status-ink:#fff/);
 assert.equal(deliveryStatus({...e,status:null}),'');
 assert.equal(deliveryStatus({status:{name:'Fertig',colour:'invalid'}}),'');
});
