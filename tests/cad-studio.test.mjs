import test from 'node:test';
import assert from 'node:assert/strict';
import {unitsPerMm} from '../cad/precision.mjs';
import {rulerStep} from '../cad/studio.mjs';

test('Rulers use the scale of the cursor readout and keep labelled divisions legible',()=>{
 for(const page of [{type:'schema'},...[1,5,7.5,10,20,50,100].map(scale=>({type:'dispo',scale}))]){
  for(const zoom of [.15,.5,1,2,8]){
   const px=unitsPerMm(page)*zoom,step=rulerStep(px);
   assert.ok(step*px>=54&&step*px<136);
   assert.ok([1,2,5].includes(Number(step.toExponential().split('e')[0])));
  }
 }
});
