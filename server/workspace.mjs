import {introChapters,unseenChapters} from '../platform/tour-model.mjs';
import {fail} from './security.mjs';
import {mayReadTool} from '../platform/model.mjs';
import {tools,documentTools} from '../platform/tools.mjs';

// Keep only IDs in the personal history. Resolve names and permissions afresh,
// including after deleting a project or changing a licence or support session.
export function workspaceHandler({db,body,json,freshSession,requireArea,clock}) {
  const get = db.prepare('SELECT favourites,recent FROM workspaces WHERE company_id=? AND user_id=?');
  const favourites = db.prepare(`INSERT INTO workspaces(company_id,user_id,favourites) VALUES(?,?,?)
    ON CONFLICT(company_id,user_id) DO UPDATE SET favourites=excluded.favourites`);
  const history = db.prepare(`INSERT INTO workspaces(company_id,user_id,recent) VALUES(?,?,?)
    ON CONFLICT(company_id,user_id) DO UPDATE SET recent=excluded.recent`);

  // Return only display data, never whole projects, PDF content or signatures.
  function query(area,byId) {
    const offers=area==='offers';
    const data=offers?'o.value':'r.data';
    const id=offers?"o.value ->> '$.id'":'r.id';
    const key=area==='cad'?'order':'number', title=area==='cad'?'name':'project';
    return db.prepare(`SELECT ${id} AS id, ${data} ->> '$.${key}' AS number,
        ${data} ->> '$.${title}' AS title, ${data} ->> '$.customer' AS customer
      FROM records r ${offers?',json_each(r.data) o':''}
      WHERE r.company_id=? AND r.area=? ${offers?"AND r.id='offers' AND o.type='object'":''}
      ${byId?'AND '+id+'=?':'ORDER BY r.updated_at DESC'}`);
  }
  const readers=new Map(documentTools.map(key=>[key,{one:query(key,true),all:query(key,false)}]));
  const allowed=(s,key)=>Object.hasOwn(tools,key)&&mayReadTool(key,s.permissions[key]);
  function lookup(s,area,id) {
    if(!readers.has(area)||!allowed(s,area))return;
    requireArea(s,area);
    return readers.get(area).one.get(s.company.id,area,id);
  }
  function search(s,term) {
    const hits=[];
    for(const [area,reader] of readers) {
      if(!allowed(s,area))continue;
      requireArea(s,area);
      let count=0;
      for(const row of reader.all.iterate(s.company.id,area)) {
        if(typeof row.id!=='string'||!row.id)continue;
        if(![row.number,row.title,row.customer].some(v=>typeof v==='string'&&v.toLowerCase().includes(term)))continue;
        hits.push({area,...row});
        if(++count===8)break;
      }
    }
    return hits;
  }
  return async function workspace({req,res,s,method,path,url}) {
    const payload=method==='GET'?null:await body(req,4096);
    const current=method==='GET'?s:freshSession(req,s);
    if(!current.company)fail(403,'Kein Betrieb gewählt.');
    const keys=[current.company.id,current.user.id];
    if(method==='POST'&&path==='/api/company/workspace/tour'){
      if(current.support)return json(res,{chapters:[]});
      const previous=db.prepare('SELECT chapters,last_session FROM intro_tours WHERE company_id=? AND user_id=?').get(...keys);
      if(previous?.last_session===current.hash)return json(res,{chapters:[]});
      const available=introChapters(current);
      const chapters=unseenChapters(available,JSON.parse(previous?.chapters||'[]'));
      db.prepare(`INSERT INTO intro_tours(company_id,user_id,chapters,last_session) VALUES(?,?,?,?)
        ON CONFLICT(company_id,user_id) DO UPDATE SET chapters=excluded.chapters,last_session=excluded.last_session`)
        .run(...keys,JSON.stringify(available),current.hash);
      return json(res,{chapters});
    }
    const stored=get.get(...keys);
    const recent=JSON.parse(stored?.recent||'[]');
    if(method==='GET'&&path==='/api/company/workspace'){
      const stars=JSON.parse(stored?.favourites||'null');
      const items=[];
      // A tool header only needs the star state. Avoid reading any project data there.
      if(url.searchParams.get('view')!=='favourites') for(const {area,id,at} of recent) {
        const item=lookup(current,area,id);
        if(item)items.push({...item,area,at});
        if(items.length===5)break;
      }
      return json(res,{favourites:stars?.filter(k=>allowed(current,k))??null,recent:items});
    }
    if(method==='GET'&&path==='/api/company/workspace/search'){
      const term=(url.searchParams.get('q')||'').trim().toLowerCase();
      return json(res,term.length>=2&&term.length<=100?search(current,term):[]);
    }
    if(method==='PUT'&&path==='/api/company/workspace'){
      const selected=payload?.favourites;
      if(!Array.isArray(selected)||new Set(selected).size!==selected.length||
        selected.some(k=>typeof k!=='string'||!allowed(current,k)))fail(400,'Ungültige Favoriten.');
      favourites.run(...keys,JSON.stringify(selected));
      return json(res,{ok:true});
    }
    if(method==='POST'&&path==='/api/company/workspace/recent'){
      const {area,id}=payload||{};
      if(typeof id!=='string'||!id||id.length>200||!lookup(current,area,id))fail(404,'Dokument nicht verfügbar.');
      const items=recent.filter(r=>r.area!==area||r.id!==id);
      items.unshift({area,id,at:clock()});
      history.run(...keys,JSON.stringify(items.slice(0,10)));
      return json(res,{ok:true});
    }
    fail(405,'Methode nicht erlaubt.');
  };
}
