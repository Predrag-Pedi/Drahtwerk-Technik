import test from 'node:test';
import assert from 'node:assert/strict';
import {defaults,catalogue,money,quote,cheapest,scalePosition,scaleMarks} from '../platform/pricing.mjs';

test('price slider labels match the active user count along the entire track',()=>{
 const c=catalogue(defaults);
 for(const width of [240,448]){
  assert.deepEqual(scaleMarks(c,30,width),[1,6,9,12,15,20,30]);
 }
 assert.equal(scalePosition(1,30),0);
 assert.equal(scalePosition(30,30),100);
 for(const n of [6,9,12,15,20])assert.equal(scalePosition(n,30),100*(n-1)/29);
 assert.ok(scaleMarks(c,60,448).includes(12));
 assert.equal(scalePosition(12,60),1100/59);
});

test('price slider keeps distinct readable marks for custom and extended ranges',()=>{
 for(const [config,max,width] of [[{included:8,step:1},30,240],[defaults,60,448],[defaults,10000,240]]){
  const marks=scaleMarks(config,max,width);
  assert.equal(marks[0],1);
  assert.equal(marks.at(-1),max);
  for(let i=1;i<marks.length;i++){
   const pixels=width*(scalePosition(marks[i],max)-scalePosition(marks[i-1],max))/100;
   assert.ok(pixels>=24);
  }
 }
});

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
