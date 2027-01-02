// SchaltBase stores CHF as integer Rappen. bexio returns decimal CHF strings
// and may round the final payable amount to the nearest five Rappen.
function decimal(value){
 if(typeof value==='number')return value;
 return typeof value==='string'&&/^-?\d+(?:\.\d+)?$/.test(value)?Number(value):NaN;
}
const cents=v=>Math.round(decimal(v)*100);

export function compareTotals(doc,data){
 const expected=data.gross,actual=cents(doc.total);
 if(decimal(doc.total_net)!==data.net/100)return {kind:'net',expected:data.net,actual:cents(doc.total_net)};
 if(!data.rounding&&decimal(doc.total)===expected/100)return null;
 const base=expected-(data.rounding||0);
 const mismatch=actual===expected?{kind:'adjustment'}:{kind:'gross',expected,actual};
 if(data.rounding&&actual!==expected)return mismatch;
 const delta=actual-base;
 if(!Number.isSafeInteger(actual)||decimal(doc.total)!==actual/100||
    actual!==Math.round(base/5)*5||!delta||Math.abs(delta)>2)return mismatch;

 // A small difference alone is not evidence. Require the matching signed
 // adjustment and unchanged VAT. The API can report VAT before cent rounding.
 const vat=decimal(doc.total_taxes),adjustment=decimal(doc.total_rounding_difference);
 if(!Number.isFinite(adjustment)||!Number.isFinite(vat))return mismatch;
 if(cents(vat)!==base-data.net)return {kind:'vat',expected:base-data.net,actual:cents(vat)};
 if(doc.taxs!=null){
  if(!Array.isArray(doc.taxs)||doc.taxs.some(t=>decimal(t?.percentage)!==data.vat))return {kind:'tax'};
  if(doc.taxs.length&&cents(doc.taxs.reduce((sum,t)=>sum+decimal(t.value),0))!==cents(vat))return {kind:'tax'};
 }
 const rawDelta=(actual-data.net)/100-vat;
 // Allow for the four-decimal precision of total_taxes when reconciling
 // unrounded adjustments, never for a different payable amount.
 if(adjustment!==delta/100&&!(Math.abs(adjustment-rawDelta)<=0.000051&&Math.abs(adjustment)<=0.025))
  return mismatch;
 return data.rounding?null:{kind:'rounding',expected,actual};
}
