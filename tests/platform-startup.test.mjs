import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const startup=readFileSync(new URL('../platform/startup.js',import.meta.url),'utf8');
function page({pathname='/auftraege.html',busy=true,online=true,editing=false}={}){
 const listeners={},entries=[],panels=[];
 const location={origin:'https://example.test',pathname,href:'https://example.test'+pathname,reload(){assert.fail('a failed import must not reload the page');}};
 const document={
  head:{append(script){entries.push(script);}},
  body:{children:[],append(panel){panels.push(panel);}},
  querySelector:()=>editing,
  getElementById:id=>id==='documentList'?{getAttribute:()=>String(busy)}:null,
  createElement:()=>({style:{},setAttribute(){},focus(){},append(...nodes){this.nodes=nodes;}})
 };
 runInNewContext(startup,{
  document,URL,location,navigator:{onLine:online},window:{addEventListener(type,fn){listeners[type]=fn;}},
  performance:{getEntriesByType:()=>[
   {initiatorType:'script',name:'https://other.test/dist.mjs',responseStatus:404},
   {initiatorType:'script',name:'/offerten/core.mjs?query=private',responseStatus:503}
  ]}
 });
 const trigger=event=>listeners[event]({target:{tagName:'SCRIPT',type:'module',src:'/platform/documents.mjs?v=1'}});
 return {trigger,panels,entries};;
}
test('orders retry once on a fresh base and report a nested asset without query data',()=>{
 const orders=page();
 orders.trigger('error');
 assert.equal(orders.entries.length,1);
 assert.equal(orders.panels.length,0);
 orders.trigger('error');
 assert.equal(orders.entries.length,1);
 assert.equal(orders.panels.length,1);
 assert.match(orders.panels[0].nodes[3].textContent,/\/offerten\/core\.mjs \(HTTP 503\)$/);
 assert.equal(orders.entries[0].src,'/order-modules/platform/documents.mjs');
 assert.equal(orders.entries[0].type,'module');
});
test('never auto-reload an open editor, another tool, offline users or a loaded list',()=>{
 for(const options of [{editing:true},{pathname:'/offerten.html'},{online:false},{busy:false}]){
  const p=page(options);
  p.trigger('error');
  assert.equal(p.entries.length,0);assert.equal(p.panels.length,1);
 }
});
