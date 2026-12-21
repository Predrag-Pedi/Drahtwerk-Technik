import {validDay} from '../platform/planning-model.mjs';
import {fail} from './security.mjs';

// Public Swiss data only. No addresses, accounts or selected locations are sent to the provider.
const cache=new Map();
async function load(path) {
  const hit=cache.get(path);
  if (hit?.until>Date.now())return hit.data;
  const request=fetch('https://openholidaysapi.org/'+path,{signal:AbortSignal.timeout(12000),redirect:'error'})
    .then(async res=>{
      if(!res.ok)throw Error();
      const data=await res.json();
      if(!Array.isArray(data)||!data.length)throw Error();
      return data;
    });
  cache.set(path,{until:Date.now()+86400000,data:request});
  try {return await request;} catch(e){cache.delete(path);throw e;}
}
const label=a=>String(a?.find(n=>n.language==='DE')?.text||a?.[0]?.text||'').slice(0,120);
export function swissData(subdivisions,holidays,year) {
  const regions=[];
  function visit(rows,parents=[]) {
    for(const r of rows) {
      if(!/^CH-[A-Z]{2}(?:-[A-ZÄÖÜ0-9]+)*$/.test(r.code)||!label(r.name))continue;
      const names=[...parents,label(r.name)];
      regions.push({code:r.code,label:names.at(-1),parent:parents.slice(1).join(' / '),type:label(r.category)});
      if(r.children)visit(r.children,names);
    }
  }
  visit(subdivisions);
  const dates=holidays.filter(h=>validDay(h.startDate)&&+h.startDate.slice(0,4)===year&&label(h.name)).map(h=>({
    date:h.startDate,label:label(h.name),optional:h.type==='Optional',
    part:h.temporalScope==='HalfDay'?'pm':'full',all:h.nationwide===true,
    codes:(h.subdivisions||[]).map(s=>s.code).filter(c=>typeof c==='string')
  }));
  if(!regions.length||!dates.length)throw Error();
  return {regions,dates};
}
export async function swissHolidays(year) {
  if(!Number.isInteger(year)||year<1900||year>2100)fail(400,'Feiertagsjahr prüfen.');
  try {
    const [regions,holidays]=await Promise.all([load('Subdivisions?countryIsoCode=CH&languageIsoCode=DE'),
      load(`PublicHolidays?countryIsoCode=CH&validFrom=${year}-01-01&validTo=${year}-12-31&languageIsoCode=DE`)]);
    return swissData(regions,holidays,year);
  } catch {
    fail(503,'Abruf nicht möglich. Feiertage manuell erfassen oder später erneut versuchen.');
  }
}
