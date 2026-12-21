export const sourceKey=s=>JSON.stringify([s.page,s.element,s.key]);
export function deviceFacts(d){
 // Capture the specification before a variant applies a manufacturer/system
 // override. Intentional changes of the build variant are not schema edits.
 return JSON.stringify([d.kind,d.current||0,d.name,d.circuitName,d.manufacturer,d.poles,d.neutral,d.fuseType,
  d.protectionArticle?.article,d.fuseSystem,d.breakerSystem,d.smisslineHK,d.smisslineNeutral,d.smisslineFeedCurrent,d.smisslineFeedFrom,d.lsMode]);
}

export const conventionalNH=e=>e.dispoKind==='fuse'&&e.fuseType==='NH00'&&e.fuseSystem==='conventional';
export const singlePoleLS=e=>e.dispoKind==='ls'&&e.lsMode==='individual'&&e.templateRotation!==90&&e.rotation!==90;
export const buildAccessories={
 'smissline-feed':'Smissline-Einspeisung','smissline-accessory':'Smissline-Zubehör',
 'bus-support':'Sammelschienenträger','neutral-disconnector':'N-Trenner'
};
