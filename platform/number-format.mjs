export const numberAreas={offer:'offers',order:'orders',report:'reports',customer:'customers',plant:'orders',delivery:'orders'};
export const numberTitles={offer:'Offerte',order:'Auftrag',report:'Regierapport',customer:'Kunde',plant:'Typennummer',delivery:'Lieferschein'};
const optional=kind=>kind==='report'||kind==='customer'||kind==='plant';
const base=prefix=>({prefix,digits:5,includeYear:false,yearDigits:4,separator:'-',annual:false,mode:'plain',next:1,enabled:true,fromOffer:false,intro:'',closing:''});
export const documentDefaults=()=>({
 offer:{...base('AN-'),intro:'Wir offerieren Ihnen die nachfolgend beschriebenen Schaltanlagen.'},
 order:{...base('AU-'),intro:'Vielen Dank für Ihren Auftrag. Wir bestätigen Ihnen die folgenden Leistungen gemäss Ihrer Bestellung.'},
 delivery:base('LS-'),
 report:{...base('RR-'),enabled:false},
 customer:{...base('KD-'),enabled:false},
 plant:{...base('T-'),enabled:false}
});
export function settingsWithDefaults(saved){
 const out=documentDefaults();
 for(const kind of Object.keys(out))Object.assign(out[kind],saved?.[kind]);
 return out;
}

const invalid=message=>{throw Object.assign(Error(message),{status:400});};
// Identifiers are text throughout, including numeric codes longer than safe JS integers.
export function projectCode(raw){
 const code=typeof raw==='string'?raw.trim().normalize('NFC'):null;
 if(code===null||code.length>64||(code&&!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._+/-]*$/u.test(code))){
  invalid('Pro Feld sind bis zu 64 Zeichen möglich. Mit Buchstabe oder Ziffer beginnen. Erlaubte Trennzeichen sind Leerzeichen, Punkt, Bindestrich, Unterstrich, Plus und Schrägstrich.');
 }
 return code;
}

export function validateNumberSetting(kind,raw){
 const s={...documentDefaults()[kind],...raw};
 if(!raw||typeof raw!=='object'||typeof s.prefix!=='string'||s.prefix.length>20||!/^[\p{L}\p{N} _./-]*$/u.test(s.prefix))invalid('Präfix mit maximal 20 Zeichen eingeben.');
 if(optional(kind)&&s.prefix!==s.prefix.trimStart())invalid('Das Präfix darf nicht mit einem Leerzeichen beginnen.');
 if(!Number.isInteger(s.digits)||s.digits<1||s.digits>10||!Number.isSafeInteger(s.next)||s.next<0||s.next>9999999999)invalid('Bitte 1 bis 10 Stellen und einen Startwert ab 0 wählen.');
 if(!['plain','leader','centerLeader'].includes(s.mode)||![2,4].includes(s.yearDigits)||!['','-','.','/','_',' '].includes(s.separator))invalid('Unbekanntes Nummernformat.');
 for(const k of ['includeYear','annual','fromOffer','enabled'])if(typeof s[k]!=='boolean')invalid('Ungültige Option im Nummernkreis.');
 if(s.annual&&!s.includeYear)invalid('Bei jährlichem Neustart muss die Jahreszahl sichtbar sein.');
 if(s.mode!=='plain'&&s.next>=10**s.digits)invalid('Für den Startwert sind mehr Stellen nötig.');
 for(const k of ['intro','closing'])if(typeof s[k]!=='string'||s[k].length>10000)invalid('Vorlagentexte dürfen höchstens 10’000 Zeichen enthalten.');
 const {prefix,digits,next,includeYear,yearDigits,separator,annual,mode,intro,closing}=s;
 return {prefix,digits,next,includeYear,yearDigits,separator,annual,mode,intro,closing,enabled:!optional(kind)||s.enabled,fromOffer:kind==='order'&&s.fromOffer};
}
export function validateDocumentSettings(input,previous=documentDefaults()){
 const result={};
 previous=settingsWithDefaults(previous);
 for(const kind of Object.keys(numberAreas)){
  const raw=input?.[kind];
  if(!raw&&!optional(kind)&&kind!=='delivery')invalid('Vorlagen für Offerten und Aufträge erforderlich.');
  if(raw&&raw.mode===undefined&&(previous[kind].mode!=='plain'||previous[kind].annual||previous[kind].fromOffer))invalid('Bitte die aktuellen Dokumentvorlagen neu laden.');
  result[kind]=raw?validateNumberSetting(kind,raw):previous[kind];
 }
 return result;
}

export const scoped=s=>s.mode!=='plain'||s.annual;
export const eligible=(s,leader)=>Boolean(leader?.leaderNumber&&(s.mode!=='centerLeader'||leader.costCenter));
export function numberScope(s,year,leader){
 // Never use the display separator or the user's name as a counter key.
 if(!scoped(s))return '';
 return JSON.stringify([s.annual?year:'',s.mode==='centerLeader'?leader.costCenter.toLowerCase():'',s.mode==='plain'?'':leader.leaderNumber.toLowerCase()]);
}
export function leaderPart(setting,leader){
 if(!setting.mode||setting.mode==='plain')return '';
 if(!eligible(setting,leader))invalid('Bitte einen Projektleiter mit vollständigen Nummern wählen.');
 const center=setting.mode==='centerLeader'?leader.costCenter+(setting.separator??'-'):'';
 return center+leader.leaderNumber;
}
export function formatDocumentNumber(setting,year,leader,serial=setting.next){
 const {separator='-',yearDigits=4}=setting;
 const date=setting.includeYear?String(year).slice(-yearDigits)+separator:'';
 return setting.prefix+date+leaderPart(setting,leader)+String(serial).padStart(setting.digits,'0');
}
