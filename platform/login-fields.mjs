import {validPrefix,validLoginPart,suggestPrefix,namePart,nextLoginPart,migrationRows} from './login-names.mjs';
import {uiText} from '../ui/locale-text.mjs';

const prefixRules='2 bis 10 Buchstaben oder Ziffern, ohne Leerzeichen.';
const missing='Bitte zuerst ein Firmenkürzel im Betrieb festlegen.';
const duplicate='Dieser Anmeldename ist bereits vergeben.';
const clean=input=>input.value.trim().toLowerCase();

function checkPart(input,prefix,unavailable){
 const part=clean(input);
 const error=!validLoginPart(part,prefix)?'Vorname und Nachname mit einem Punkt trennen. Nur a–z, 0–9, Punkt, Bindestrich oder Unterstrich verwenden.':
   unavailable?duplicate:'';
 input.setCustomValidity(uiText(error));
 return error;
}
function partField(index,prefix,part,esc){
 return `<span class="login-identifier"><span class="login-stem" translate="no">${esc(prefix)}.</span>
   <input type="text" id="loginPart${index}" name="loginPart${index}" required value="${esc(part)}"
    maxlength="${63-prefix.length}" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="vorname.nachname"></span>`;
}

export function prefixFields(company,esc){
 return `<section class="login-settings" data-ui-text>
   <div class="prefix-fields">
    <label>Firmenkürzel<input name="loginPrefix" id="loginPrefix" value="${esc(company.loginPrefix)}" type="text"
     minlength="2" maxlength="10" autocomplete="off" autocapitalize="none" spellcheck="false"
     ${!company.id||company.loginPrefix?'required':''} aria-describedby="prefixHint prefixFeedback"></label>
    <button type="button" id="suggestPrefix">Kürzel vorschlagen</button>
   </div>
   <p class="muted small" id="prefixHint">${prefixRules}</p>
   <p class="login-feedback" id="prefixFeedback" role="status"></p>
   <div id="loginPreview"></div>
 </section>`;
}

export function wirePrefix(form,company,admin,esc){
 const {loginPrefix:input,name}=form.elements,preview=form.querySelector('#loginPreview');
 const feedback=form.querySelector('#prefixFeedback'),previous=company.loginPrefix||'';
 const used=new Set(admin.companies.filter(c=>c.id!==company.id).map(c=>c.loginPrefix).filter(Boolean));
 const taken=new Set(admin.users.map(u=>u.login));
 const edits=new Map();
 let automatic=!company.id,rows=[];
 function update(){
  const prefix=clean(input);
  const error=prefix&&!validPrefix(prefix)?'Firmenkürzel mit 2 bis 10 Buchstaben oder Ziffern eingeben.':
    used.has(prefix)?'Dieses Firmenkürzel ist bereits vergeben.':'';
  input.setCustomValidity(uiText(error));
  feedback.textContent=error;
  preview.replaceChildren();
  rows=[];
  if(error||!prefix)return;
  if(company.id&&prefix!==previous)rows=migrationRows(company,prefix,admin.users);
  if(!rows.length){
   preview.innerHTML=`<p class="login-example">Anmeldename <strong translate="no">${esc(prefix)}.vorname.nachname</strong></p>`;
   return;
  }
  preview.innerHTML=`<h3>Neue Anmeldenamen <span class="muted">(${rows.length})</span></h3>
   <p class="muted small">Prüfe die neuen Anmeldenamen und teile sie den Mitarbeitenden mit. Die Passwörter bleiben gleich.</p>
   <div class="login-list">${rows.map((row,i)=>`<label class="login-row">
    <span><strong translate="no">${esc(row.name)}</strong>${row.disabled?' <small>Deaktiviert</small>':''}<small translate="no">${esc(row.previous)}</small></span>
    ${partField(i,prefix,edits.get(row.id)??row.part,esc)}
   </label>`).join('')}</div>
   <label class="check login-confirm"><input type="checkbox" id="confirmLogins" required>
    Ich habe die Namen geprüft. Geänderte Konten werden auf allen Geräten abgemeldet.</label>`;
  const confirm=preview.querySelector('#confirmLogins');
  const entries=[...preview.querySelectorAll('.login-identifier input')];
  function validate(){
   const seen=new Set();
   for(const [i,field] of entries.entries()){
    const login=prefix+'.'+clean(field);
    // The old username may be retained by its current owner only.
    checkPart(field,prefix,seen.has(login)||(login!==rows[i].previous&&taken.has(login)));
    seen.add(login);
   }
  }
  entries.forEach((field,i)=>{
   field.oninput=()=>{edits.set(rows[i].id,field.value);confirm.checked=false;validate();};
  });
  validate();
 }
 function suggest(){input.value=suggestPrefix(name.value);update();}
 input.oninput=()=>{automatic=false;update();};
 input.onblur=()=>{input.value=clean(input);};
 name.oninput=()=>{if(automatic)suggest();};
 form.querySelector('#suggestPrefix').onclick=()=>{automatic=!company.id;suggest();input.focus();};
 update();
 return ()=>({
  loginPrefix:clean(input),previousLoginPrefix:previous,
  loginChanges:rows.map(({id,previous},i)=>({id,previous,part:clean(form.elements['loginPart'+i])}))
 });
}

export function loginFields(){
 return `<section class="login-settings" data-ui-text>
  <div id="userLogin"></div><p class="login-feedback" id="loginFeedback" role="status"></p>
 </section>`;
}

export function wireLogin(form,admin,esc,user=null){
 const {companyId,firstName,lastName}=form.elements;
 const box=form.querySelector('#userLogin'),feedback=form.querySelector('#loginFeedback');
 const taken=new Set(admin.users.filter(u=>u.id!==user?.id).map(u=>u.login));
 let prefix,field,manual=false;
 function show(){
  const error=checkPart(field,prefix,taken.has(prefix+'.'+clean(field)));
  feedback.textContent=error&&field.value&&manual?error:'';
  box.querySelector('output').textContent=prefix+'.'+(clean(field)||'vorname.nachname');
 }
 function propose(){
  if(!field||manual)return;
  field.value=nextLoginPart(prefix,namePart(firstName.value+' '+lastName.value),taken);
  show();
 }
 function selectCompany(){
  const company=admin.companies.find(c=>c.id===(user?.companyId||companyId.value));
  prefix=company?.loginPrefix;
  feedback.textContent='';
  if(!prefix){
   field=null;
   box.innerHTML=`<p>${missing}</p><button type="button" data-action="company-prefix" data-id="${esc(company?.id)}">Firmenkürzel festlegen</button>`;
   return;
  }
  const part=user?user.login.slice(prefix.length+1):'';
  box.innerHTML=`<label>Anmeldename${partField('',prefix,part,esc)}</label>
   <div class="login-example"><output translate="no"></output>
   ${user?'':'<button type="button" id="resetLogin">Aus Namen bilden</button>'}</div>`;
  field=form.elements.loginPart;
  field.oninput=()=>{manual=true;show();};
  field.onblur=()=>{field.value=clean(field);};
  if(user)show();
  else {
   box.querySelector('#resetLogin').onclick=()=>{manual=false;propose();};
   manual=false;
   propose();
  }
 }
 if(!user){
  companyId.onchange=selectCompany;
  firstName.oninput=lastName.oninput=propose;
 }
 selectCompany();
 return ()=>{
  if(!prefix)throw Error(missing);
  return {loginPrefix:prefix,loginPart:clean(field)};
 };
}
