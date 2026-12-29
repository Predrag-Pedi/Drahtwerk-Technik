import {changeNotice} from './change-notice.mjs';
import {api, account, serverMode} from './client.mjs';
import {busbarTable, isBusbarTable, standardBusbars} from './busbars.mjs';
import {railProfiles, parseWireColors, standardDocuments, templateTools} from './workshop-model.mjs';

export function templateNotice(tool, result, error = '', notice = document.getElementById('workshopTemplateNotice')) {
  if (!notice) {
    notice = document.createElement('div'); notice.id = 'workshopTemplateNotice';
    notice.style.cssText = 'margin:12px 0;padding:12px 16px;border:1px solid var(--theme-border,#c9dcec);border-radius:10px;background:var(--theme-raised,#f1f7fc);color:var(--theme-label,#173c62);font-size:14px;display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap';
    (document.querySelector('main') || document.body).prepend(notice);
  }
  const anchor=tool==='rails'?notice.closest('.rail-settings')||notice:notice;
  changeNotice(anchor,tool,error?null:'');
  notice.replaceChildren();
  notice.removeAttribute('role');
  const text = document.createElement('span');
  if (error) text.textContent = error;
  else if (isBusbarTable(tool)) {
    text.dataset.uiText = '';
    text.textContent = result.source === 'company' ? 'Eigene Firmenvorlage' :
      tool === 'smissline' ? 'ABB SMISSLINE TP · 2CCC451027C0106 · 1.1/36' : 'Gemeinsamer Standard';
  } else {
    text.dataset.uiText='';
    if(result.source==='company'){
      const company=document.createElement('span');company.translate=false;company.textContent=account.company.name;
      text.append('Firmenvorlage',' · ',company);
    }else text.append('Gemeinsamer Standard');
    text.append(' · ',templateTools[tool]);
  }
  if (error) notice.setAttribute('role', 'alert');
  notice.append(text);
  if (error) {
    const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Erneut laden';
    retry.onclick = () => location.reload(); notice.append(retry);
  }
  if (serverMode && account?.company && account.permissions[tool] === 'write') {
    const link = document.createElement('a'); link.href = '/portal.html?section=workshop&tool=' + tool;
    link.dataset.uiText = ''; link.textContent = 'Firmenvorlage bearbeiten'; notice.append(link);
  }
}
export async function loadWorkshop(tool, notice) {
  try {
    let result;
    if (serverMode) result = await api('/company/workshop/' + tool, {timeoutMs: 15000});
    else if (isBusbarTable(tool)) result = {value: standardBusbars(tool), source: 'standard', revision: 0};
    else if (tool === 'rails') result = {value: railProfiles(), source: 'standard', revision: 0};
    else {
      const path = {wireColors: 'drahtfarben.txt', ew: 'ew-dateien.json', spacing: 'aufbau-dateien.json'}[tool];
      const response = await fetch(path, {cache: 'no-store'});
      if (!response.ok) throw Error('Werkstattvorlage konnte nicht geladen werden.');
      const value = tool === 'wireColors' ? parseWireColors(await response.text()) : standardDocuments(tool, await response.json());
      result = {value, source: 'standard', revision: 0};
    }
    if (!result?.value || typeof result.value !== 'object') throw Error('Die Werkstattvorlage konnte nicht vollständig geladen werden. Bitte erneut laden.');
    if (isBusbarTable(tool)) result.value = busbarTable(tool, result.value);
    templateNotice(tool, result, '', notice); return result;
  } catch (error) {templateNotice(tool, null, error.message, notice); throw error;}
}
