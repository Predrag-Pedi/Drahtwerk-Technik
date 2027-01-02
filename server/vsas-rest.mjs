import {vsasImporter} from '../offerten/vsas.mjs';

// No vendor URL or unverified field/unit defaults. A deployment must explicitly
// configure a complete snapshot feed. Keep all wire format details here.
export class FeedError extends Error {}
const invalid = () => { throw new FeedError('format'); };
const columns = ['VSASNR','TextD','StuekPreis','Aktiv','Waehrung','Zeit','Listenpreis','PreisMenge',
  'LangTextD','Artikelnummer','Bestellnummer','Hersteller','Produktgruppe','VSASArtikelgruppe',
  'ETIMKlasse','Bestelleinheit','StuecklistenFlagStueckliste'];
const field = (obj,path) => path.split('.').reduce((v,k)=>v && Object.hasOwn(v,k) ? v[k] : undefined,obj);
const validPath = path => typeof path==='string' && /^[\w-]+(?:\.[\w-]+)*$/.test(path);
const pageLimit = 16 * 1024 * 1024;

async function readPage(response) {
  if(!response.ok) {
    await response.body?.cancel();
    throw new FeedError([401,403].includes(response.status)?'access':'network');
  }
  if(Number(response.headers.get('content-length'))>pageLimit || !response.body) invalid();
  let size=0;
  const parts=[];
  for await(const part of response.body){
    size+=part.length;
    if(size>pageLimit) invalid();
    parts.push(part);
  }
  try { return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts))); }
  catch { invalid(); }
}

export function restFeed(config, request=globalThis.fetch) {
  const {url,auth,fields,items,total,next,cursor,timeUnit}=config;
  const endpoint=new URL(url);
  if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.hash||
     !['basic','bearer'].includes(auth)||!['minutes','hours','hoursPer100'].includes(timeUnit)||
     ![items,total].every(validPath)||!fields||!Object.values(fields).every(validPath)||
     !columns.slice(0,6).every(k=>Object.hasOwn(fields,k))||
     ((next!=null||cursor!=null)&&(!validPath(next)||!validPath(cursor)))) throw Error('VSAS-Konfiguration prüfen.');
  return {
    auth, identity:auth+' '+endpoint.href,
    async *pages(credentials,signal){
      const authorization=auth==='basic'
        ?'Basic '+Buffer.from(credentials.login+':'+credentials.password).toString('base64')
        :'Bearer '+credentials.password;
      const current=new URL(endpoint),seen=new Set(),tokens=new Set();
      let received=0,expected;
      for(let page=0;page<2000;page++){
        const response=await request(current.href,{method:'GET',headers:{Accept:'application/json',Authorization:authorization},
          redirect:'error',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(45000)])});
        const data=await readPage(response);
        const rows=field(data,items),count=field(data,total);
        if(!Array.isArray(rows)||!rows.length||!Number.isSafeInteger(count)||count<1||count>500000||
           (expected!==undefined&&count!==expected)||received+rows.length>count) invalid();
        expected=count;
        const importer=vsasImporter({timeUnit:timeUnit==='minutes'?'minutes':'hours'});
        importer.row(columns,1);
        for(const row of rows){
          if(!row||typeof row!=='object'||Array.isArray(row))invalid();
          const values=columns.map(name=>fields[name]?field(row,fields[name]):undefined);
          if(values[5]===undefined||values.some(v=>v!=null&&!['string','number','boolean'].includes(typeof v)))invalid();
          const id=String(values[0]??'').trim();
          if(!id||id.includes('\0')||id.length>180||seen.has(id)||!/^(?:0|1|true|false|yes|no)$/i.test(String(values[3])))invalid();
          seen.add(id);
          importer.row(values,++received+1);
        }
        const parsed=importer.finish();
        // Never publish a partially priced catalogue or infer a conversion rate.
        if(parsed.counts.imported+parsed.counts.inactive!==rows.length) invalid();
        for(const item of parsed.items){
          if(timeUnit==='hoursPer100'){item.minutes/=100;item.timeUnit=timeUnit;}
          item.source='vsas-api';
          if(!Number.isFinite(item.minutes)||!Number.isFinite(item.price))invalid();
        }
        const token=next?field(data,next):null;
        if(received===expected){
          if(token!=null&&token!=='')invalid();
          yield parsed.items;
          return;
        }
        if(typeof token!=='string'||!token||token.length>4096||tokens.has(token))invalid();
        // The feed may supply a cursor, never an alternative host for credentials.
        tokens.add(token);
        current.searchParams.set(cursor,token);
        yield parsed.items;
      }
      invalid();
    }
  };
}
