import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,catalogue,money,quote,cheapest} from '../platform/pricing.mjs';

test('six seats included, started blocks of three, annual savings include extras',()=>{
 const c=catalogue(defaults);
 for(const [users,seats,monthly] of [[1,6,4900],[6,6,4900],[7,9,6100],[9,9,6100],[10,12,7300],[20,21,10900],[30,30,14500]]){
  const regular=quote(c,'workshop',users),annual=quote(c,'workshop',users,true);
  assert.equal(regular.seats,seats);assert.equal(regular.total,monthly);assert.equal(regular.savings,0);
  assert.equal(annual.savings,monthly*12/10);assert.equal(annual.total,monthly*12-annual.savings);
 }
 assert.equal(money(30950),'CHF 309.50');
 const adjusted={...c,included:8,step:2,extra:199,discount:13};
 assert.equal(quote(adjusted,'office',9,true).total,63674);
});

test('custom only includes selected modules, recommendations cover all of them',()=>{
 const c=catalogue(defaults);
 assert.equal(quote(c,'custom',6,true,['cad']).total,41040);
 assert.equal(cheapest(c,7,true,['cad']).packageId,'custom');
 assert.equal(cheapest(c,12,false,['reports','offers']).packageId,'custom');
 assert.equal(cheapest(c,12,false,['reports','offers','inventory']).packageId,'office');
 assert.equal(cheapest(c,30,true,['reports','offers','inventory','cad']).packageId,'office-cad');
 assert.equal(cheapest(c,6,false,Object.keys(c.custom.prices)).packageId,'all');
 for(const list of [[],['unknown'],['offers','offers'],null])assert.throws(()=>quote(c,'custom',6,false,list));
 for(const users of [0,-1,1.5,NaN,10001])assert.throws(()=>quote(c,'office',users));
 for(const bad of [{discount:105},{included:0},{extra:-1},{step:0},{packages:[]},{custom:{name:'a',price:0}}])assert.throws(()=>catalogue({...c,...bad}));
});
