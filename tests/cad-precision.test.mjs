import test from 'node:test';
import assert from 'node:assert/strict';
import {MM} from '../cad/geometry.mjs';
import {extent,fitRegion,offsetMm,unitsPerMm} from '../cad/precision.mjs';

const box = {left:100,right:400,top:200,bottom:500};

test('exact shifts use sheet mm for diagrams and physical mm for cabinet layouts',()=>{
  assert.equal(unitsPerMm({type:'schema',scale:10}),MM);
  for(const scale of [1,2,5,7.5,10,20,50,100]){
    const page={type:'dispo',scale};
    const {dx,dy}=offsetMm(page,box,12.5,-0.1);
    assert.ok(Math.abs(dx*scale/MM-12.5)<1e-9);
    assert.ok(Math.abs(dy*scale/MM+0.1)<1e-9);
  }
  for(const args of [[0,0],[NaN,0],[1,Infinity],[0,300],[-40,0]]){
    assert.throws(()=>offsetMm({type:'schema'},box,...args));
  }
});

test('selection zoom encloses all selected items without exceeding editor limits',()=>{
  const rect={kind:'rect',height:50,width:50,rotation:0};
  const page={type:'schema',elements:[{...rect,x:100,y:200,id:'a'},{...rect,x:350,y:450,id:'b'}],wires:[]};
  assert.equal(extent(page,[]),null);
  assert.deepEqual(extent(page,page.elements.map(e=>({kind:'element',id:e.id}))),box);
  assert.deepEqual(fitRegion(box,648,900),{zoom:2,x:250,y:350});
  assert.equal(fitRegion({...box,right:101,bottom:201},320,450).zoom,8);
});
