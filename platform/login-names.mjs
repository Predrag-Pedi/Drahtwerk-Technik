// The same rules generate the preview and validate the final login on the server.
// Display names, user IDs and project references stay independent of the login.
export const validPrefix=value=>typeof value==='string'&&/^[a-z0-9]{2,10}$/.test(value);
export const validLoginPart=(part,prefix)=>typeof part==='string'&&part.length+prefix.length+1<=64&&
  /^[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9][a-z0-9_-]*)+$/.test(part);

function latin(value) {
  return value.toLowerCase().normalize('NFC').replaceAll('ä','ae').replaceAll('ö','oe')
    .replaceAll('ü','ue').replaceAll('ß','ss').replaceAll('æ','ae').replaceAll('œ','oe')
    .replaceAll('ø','o').replaceAll('ł','l').replace(/[đð]/g,'d').normalize('NFKD').replace(/\p{M}/gu,'');
}
export function suggestPrefix(name) {
  // Drop legal forms before splitting CamelCase, in particular the final H of GmbH.
  const stem=name.trim().replace(/\s+(?:ag|gmbh|s[àa]rl|sa|sagl|kg)\.?$/i,'');
  const words=stem.replace(/([a-zäöü])([A-ZÄÖÜ])/g,'$1 $2').split(/[^\p{L}0-9]+/u)
    .map(word=>latin(word).replace(/[^a-z0-9]/g,'')).filter(Boolean);
  return (words.length>1?words.map(w=>w[0]).join(''):words.join('').slice(0,4)).slice(0,10);
}
export function namePart(name) {
  return latin(name).replace(/['’]/g,'').replace(/[^a-z0-9]+/g,'.').replace(/^\.|\.$/g,'');
}
export function nextLoginPart(prefix,base,taken) {
  const max=63-prefix.length;
  if(!base||!validPrefix(prefix))return '';
  for(let i=1;;i++){
    const suffix=i===1?'':String(i);
    const part=base.slice(0,max-suffix.length).replace(/[._-]+$/,'')+suffix;
    if(!taken.has(prefix+'.'+part))return part;
  }
}

export function migrationRows(company,prefix,users) {
  const taken=new Set(users.map(u=>u.login.toLowerCase()));
  return users.filter(u=>u.companyId===company.id&&u.role!=='developer').map(u=>{
    const current=u.login.toLowerCase();
    const oldPrefix=company.loginPrefix||prefix;
    const rest=current.slice(oldPrefix.length+1);
    const existing=current.startsWith(oldPrefix+'.')&&(company.loginPrefix||rest.includes('.'))?rest:current;
    // Keep personal suffixes (including existing disambiguation numbers).
    // For an email or a short alias, derive the proposal from the display name.
    const base=!current.includes('@')&&existing.includes('.')&&validLoginPart(existing,'')?
      existing:namePart(u.name)||namePart(existing.split('@')[0]);
    taken.delete(current);
    const part=nextLoginPart(prefix,base,taken);
    taken.add(current);
    taken.add(prefix+'.'+part);
    return {id:u.id,name:u.name,previous:u.login,part,disabled:u.enabled===false};
  });
}
