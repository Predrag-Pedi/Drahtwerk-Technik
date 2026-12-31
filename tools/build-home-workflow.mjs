import {readFileSync,writeFileSync} from 'node:fs';
import {cadClips} from './home-cad-clips.mjs';
import {quoteTotal,workflowScene,workflowClips} from '../platform/workflow-demo.mjs';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function frame(caption, detail, content, index, scene = '') {
 return `<div class="clip-frame" data-frame${scene ? `="${esc(scene)}"` : ''}${index ? ' hidden' : ''} data-caption="${esc(caption)}" data-detail="${esc(detail || '')}">${content}</div>`;
}
const frames = steps => steps.map(([scene, caption, detail], index) => frame(caption, detail, workflowScene(scene), index, scene)).join('\n');
const replace=(html,key,content)=>{
 const start=`<!-- ${key}:start -->`,end=`<!-- ${key}:end -->`,block=`${start}\n${content}\n${end}`;
 if(html.includes(start))return html.replace(new RegExp(`${start}[\\s\\S]*?${end}`),()=>block);
 return html.replace(`<!-- ${key} -->`,block);
};
let home=readFileSync('home.html','utf8');
home = replace(home, 'offer-calculation', workflowScene('estimate'));
home = replace(home, 'offer-saved-total', `<b>${quoteTotal}</b>`);
const tabs = {offers:'Offerte', orders:'Auftrag', planning:'Einsatzplanung', schema:'Schema', dispo:'Dispo', together:'Schema + Dispo', pdf:'Schema-PDF', inventory:'Lager & Zuschnitt'};
home = replace(home, 'workflow-tabs', Object.entries(tabs).map(([id,label], i) =>
 `<button id="tab-${id}" type="button" role="tab" aria-selected="${i===0}" aria-controls="panel-${id}" tabindex="${i===0 ? 0 : -1}" data-demo="${id}">${label}</button>`
).join('\n'));
home = replace(home, 'workflow-panels', Object.entries(workflowClips).map(([id,c]) =>
 `<div id="panel-${id}" role="tabpanel" aria-labelledby="tab-${id}" tabindex="0" data-title="${esc(c.title)}" data-description="${esc(c.description)}" hidden><div class="clip main-clip flow-clip" id="clip-${id}" data-clip data-step-ms="6000"><div class="clip-stage">${frames(c.steps)}</div></div></div>`
).join('\n'));
home = replace(home, 'cad-panels', Object.entries(cadClips).map(([id,c]) => {
 const scenes = c.steps.map(([caption,detail,content], i) => frame(caption,detail,content,i)).join('\n');
 return `<div id="panel-${id}" role="tabpanel" aria-labelledby="tab-${id}" tabindex="0" data-title="${esc(c.title)}" data-description="${esc(c.description)}" hidden><div class="clip main-clip" id="clip-${id}" data-clip data-step-ms="6500"><div class="clip-stage">${scenes}</div></div></div>`;
}).join('\n'));
writeFileSync('home.html',home);
