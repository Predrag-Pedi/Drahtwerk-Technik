import {demoPlan,swissDay} from './model.mjs';

export const demoStages={new:'Neu',contacted:'Kontaktiert',active:'Demo aktiv',customer:'Kunde geworden',declined:'Abgelehnt'};

// Both dates are calendar dates in Zurich, and the last day is included.
export function trialDays(company,today=swissDay()){
  if(company?.planId!==demoPlan.id||!company.enabled||company.startsOn>today)return null;
  return Math.max(0,Math.round((Date.parse(company.endsOn)-Date.parse(today))/86400000)+1);
}
export const endingSoon=days=>days>0&&days<=3;
export const trialText=days=>days===0?'Demo abgelaufen':days===1?'Demo endet heute':`Noch ${days} Demotage`;
