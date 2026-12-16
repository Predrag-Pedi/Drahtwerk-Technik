import {MM, W, H} from './geometry.mjs?v=20261119-7';
import {selectionBounds} from './selection.mjs?v=20261119-7';
import {clampZoom} from './navigation.mjs?v=20261119-7';

// Distances on the schema refer to the printed sheet, in Dispo to the full-sized cabinet.
export const unitsPerMm = page => MM / (page.type === 'dispo' ? page.scale : 1);

export function extent(page, items) {
  let result = null;
  for (const item of items) {
    const box = selectionBounds(page, item);
    if (!box) continue;
    if (!result) result = {...box};
    else {
      result.left = Math.min(result.left, box.left);
      result.top = Math.min(result.top, box.top);
      result.right = Math.max(result.right, box.right);
      result.bottom = Math.max(result.bottom, box.bottom);
    }
  }
  return result;
}

export function offsetMm(page, box, x, y) {
  const factor = unitsPerMm(page), dx = x * factor, dy = y * factor;
  if (!box || !Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy)) {
    throw Error('Bitte einen Versatz eingeben.');
  }
  if (box.left+dx < 0 || box.top+dy < 0 || box.right+dx > W || box.bottom+dy > H) {
    throw Error('Die Auswahl würde über den Blattrand hinausragen.');
  }
  return {dx,dy};
}

export function fitRegion(box, width, height) {
  const w = Math.max(1,box.right-box.left), h = Math.max(1,box.bottom-box.top);
  return {
    zoom: clampZoom(Math.min((width-48)/w, (height-48)/h)),
    x: (box.left+box.right)/2,
    y: (box.top+box.bottom)/2
  };
}
