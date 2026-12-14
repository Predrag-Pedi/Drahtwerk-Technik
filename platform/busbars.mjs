// ABB SMISSLINE TP, 2CCC451027C0106, p. 1.1/36. Use the published
// combinations and both measured lengths, including the gap at 10 PE.
// PE, ZLS908, ZLS906, overall mm, busbar mm, 100/40 A types, order numbers and EANs.
const smissline = [
  [6, 0, 1, 148, 103, 'ZLS201E6', 'ZLS203E6', '2CCF800158R0001', '2CCF800218R0001', '7612270016778', '7612270017966'],
  [8, 1, 0, 186, 139, 'ZLS201E8', 'ZLS203E8', '2CCF800159R0001', '2CCF800219R0001', '7612270016983', '7612270018178'],
  [12, 0, 2, 256, 211, 'ZLS201E12', 'ZLS203E12', '2CCF800160R0001', '2CCF800220R0001', '7612270016211', '7612270017409'],
  [14, 1, 1, 292, 247, 'ZLS201E14', 'ZLS203E14', '2CCF800161R0001', '2CCF800221R0001', '7612270016310', '7612270017508'],
  [16, 2, 0, 328, 283, 'ZLS201E16', 'ZLS203E16', '2CCF800162R0001', '2CCF800222R0001', '7612270016334', '7612270017522'],
  [18, 0, 3, 364, 319, 'ZLS201E18', 'ZLS203E18', '2CCF800163R0001', '2CCF800223R0001', '7612270016358', '7612270017546'],
  [20, 1, 2, 401, 355, 'ZLS201E20', 'ZLS203E20', '2CCF800164R0001', '2CCF800224R0001', '7612270016372', '7612270017560'],
  [22, 2, 1, 437, 391, 'ZLS201E22', 'ZLS203E22', '2CCF800165R0001', '2CCF800225R0001', '7612270016396', '7612270017584'],
  [24, 3, 0, 473, 427, 'ZLS201E24', 'ZLS203E24', '2CCF800666R0001', '2CCF800226R0001', '7612270016419', '7612270017607'],
  [26, 1, 3, 509, 463, 'ZLS201E26', 'ZLS203E26', '2CCF800167R0001', '2CCF800227R0001', '7612270016433', '7612270017621'],
  [28, 2, 2, 545, 499, 'ZLS201E28', 'ZLS203E28', '2CCF800168R0001', '2CCF800228R0001', '7612270016457', '7612270017645'],
  [30, 3, 1, 581, 535, 'ZLS201E30', 'ZLS203E30', '2CCF800169R0001', '2CCF800229R0001', '7612270016471', '7612270017669'],
  [32, 4, 0, 617, 571, 'ZLS201E32', 'ZLS203E32', '2CCF800170R0001', '2CCF800230R0001', '7612270016495', '7612270017683'],
  [34, 2, 3, 653, 607, 'ZLS201E34', 'ZLS203E34', '2CCF800171R0001', '2CCF800231R0001', '7612270016518', '7612270017706'],
  [36, 3, 2, 689, 643, 'ZLS201E36', 'ZLS203E36', '2CCF800172R0001', '2CCF800232R0001', '7612270016532', '7612270017720'],
  [38, 4, 1, 725, 679, 'ZLS201E38', 'ZLS203E38', '2CCF800173R0001', '2CCF800233R0001', '7612270016556', '7612270017744'],
  [40, 5, 0, 761, 715, 'ZLS201E40', 'ZLS203E40', '2CCF800174R0001', '2CCF800234R0001', '7612270016570', '7612270017768'],
  [42, 3, 3, 797, 751, 'ZLS201E42', 'ZLS203E42', '2CCF800175R0001', '2CCF800235R0001', '7612270016594', '7612270017782'],
  [44, 4, 2, 833, 787, 'ZLS201E44', 'ZLS203E44', '2CCF800176R0001', '2CCF800236R0001', '7612270016617', '7612270017805'],
  [46, 5, 1, 869, 823, 'ZLS201E46', 'ZLS203E46', '2CCF800177R0001', '2CCF800237R0001', '7612270016631', '7612270017829'],
  [48, 6, 0, 905, 859, 'ZLS201E48', 'ZLS203E48', '2CCF800178R0001', '2CCF800238R0001', '7612270016655', '7612270017843'],
  [50, 4, 3, 941, 895, 'ZLS201E50', 'ZLS203E50', '2CCF800179R0001', '2CCF800239R0001', '7612270016679', '7612270017867'],
  [52, 5, 2, 977, 932, 'ZLS201E52', 'ZLS203E52', '2CCF800180R0001', '2CCF800240R0001', '7612270016693', '7612270017881'],
  [54, 6, 1, 1013, 968, 'ZLS201E54', 'ZLS203E54', '2CCF800181R0001', '2CCF800241R0001', '7612270016716', '7612270017904'],
  [56, 7, 0, 1049, 1004, 'ZLS201E56', 'ZLS203E56', '2CCF800182R0001', '2CCF800242R0001', '7612270016730', '7612270017928'],
  [58, 5, 3, 1085, 1040, 'ZLS201E58', 'ZLS203E58', '2CCF800183R0001', '2CCF800243R0001', '7612270016754', '7612270017942'],
  [60, 6, 2, 1122, 1076, 'ZLS201E60', 'ZLS203E60', '2CCF800184R0001', '2CCF800244R0001', '7612270016785', '7612270017973'],
  [62, 7, 1, 1158, 1112, 'ZLS201E62', 'ZLS203E62', '2CCF800185R0001', '2CCF800245R0001', '7612270016808', '7612270017997'],
  [64, 8, 0, 1194, 1148, 'ZLS201E64', 'ZLS203E64', '2CCF800186R0001', '2CCF800246R0001', '7612270016822', '7612270018017'],
  [66, 6, 3, 1230, 1184, 'ZLS201E66', 'ZLS203E66', '2CCF800187R0001', '2CCF800247R0001', '7612270016846', '7612270018031'],
  [68, 7, 2, 1266, 1220, 'ZLS201E68', 'ZLS203E68', '2CCF800188R0001', '2CCF800248R0001', '7612270016860', '7612270018055'],
  [70, 8, 1, 1302, 1256, 'ZLS201E70', 'ZLS203E70', '2CCF800189R0001', '2CCF800249R0001', '7612270016884', '7612270018079'],
  [72, 9, 0, 1338, 1292, 'ZLS201E72', 'ZLS203E72', '2CCF800190R0001', '2CCF800250R0001', '7612270016907', '7612270018093'],
  [74, 7, 3, 1374, 1328, 'ZLS201E74', 'ZLS203E74', '2CCF800191R0001', '2CCF800251R0001', '7612270016921', '7612270018116'],
  [76, 8, 2, 1410, 1364, 'ZLS201E76', 'ZLS203E76', '2CCF800192R0001', '2CCF800252R0001', '7612270016945', '7612270018130'],
  [78, 9, 1, 1446, 1400, 'ZLS201E78', 'ZLS203E78', '2CCF800193R0001', '2CCF800253R0001', '7612270016969', '7612270018154'],
  [80, 10, 0, 1482, 1436, 'ZLS201E80', 'ZLS203E80', '2CCF800194R0001', '2CCF800254R0001', '7612270016990', '7612270018185'],
  [82, 8, 3, 1518, 1472, 'ZLS201E82', 'ZLS203E82', '2CCF800195R0001', '2CCF800255R0001', '7612270017010', '7612270018208'],
  [84, 9, 2, 1554, 1508, 'ZLS201E84', 'ZLS203E84', '2CCF800196R0001', '2CCF800256R0001', '7612270017034', '7612270018222'],
  [86, 10, 1, 1590, 1544, 'ZLS201E86', 'ZLS203E86', '2CCF800197R0001', '2CCF800257R0001', '7612270017058', '7612270018246'],
  [88, 11, 0, 1626, 1580, 'ZLS201E88', 'ZLS203E88', '2CCF800198R0001', '2CCF800258R0001', '7612270017072', '7612270018260'],
  [90, 9, 3, 1662, 1616, 'ZLS201E90', 'ZLS203E90', '2CCF800199R0001', '2CCF800259R0001', '7612270017096', '7612270018284'],
  [92, 10, 2, 1698, 1652, 'ZLS201E92', 'ZLS203E92', '2CCF800200R0001', '2CCF800260R0001', '7612270017119', '7612270018307'],
  [94, 11, 1, 1734, 1688, 'ZLS201E94', 'ZLS203E94', '2CCF800201R0001', '2CCF800261R0001', '7612270017133', '7612270018321'],
  [96, 12, 0, 1770, 1724, 'ZLS201E96', 'ZLS203E96', '2CCF800202R0001', '2CCF800262R0001', '7612270017157', '7612270018345'],
  [98, 10, 3, 1806, 1760, 'ZLS201E98', 'ZLS203E98', '2CCF800203R0001', '2CCF800263R0001', '7612270017171', '7612270018369'],
  [100, 11, 2, 1843, 1796, 'ZLS201E100', 'ZLS203E100', '2CCF800204R0001', '2CCF800264R0001', '7612270016006', '7612270017195'],
  [102, 12, 1, 1879, 1832, 'ZLS201E102', 'ZLS203E102', '2CCF800205R0001', '2CCF800265R0001', '7612270016020', '7612270017218'],
  [104, 13, 0, 1915, 1868, 'ZLS201E104', 'ZLS203E104', '2CCF800206R0001', '2CCF800266R0001', '7612270016044', '7612270017232'],
  [106, 11, 3, 1951, 1904, 'ZLS201E106', 'ZLS203E106', '2CCF800207R0001', '2CCF800267R0001', '7612270016068', '7612270017256'],
  [108, 12, 2, 1987, 1940, 'ZLS201E108', 'ZLS203E108', '2CCF800208R0001', '2CCF800268R0001', '7612270016082', '7612270017270'],
].map(([slots, e908, e906, length, rail, code100, code40, order100, order40, ean100, ean40]) => ({
  id: 'abb-' + slots, slots, e908, e906, length, rail, code100, code40, order100, order40, ean100, ean40,
}));

// Existing E-Cu F30 table: width, thickness (mm), current rating (A).
const copper = [
  [12, 2, 108], [15, 2, 128], [15, 3, 162], [20, 2, 162],
  [20, 3, 204], [20, 5, 274], [20, 10, 427], [25, 3, 245],
  [25, 5, 327], [30, 3, 285], [30, 5, 379], [30, 10, 573],
  [40, 3, 366], [40, 5, 482], [40, 10, 715], [50, 5, 583],
  [50, 10, 852], [60, 5, 688], [60, 10, 985], [80, 5, 885],
  [80, 10, 1240], [100, 5, 1080], [100, 10, 1490], [120, 10, 1740],
  [160, 10, 2220], [200, 10, 2690],
].map(([width, thickness, amps]) => ({
  id: 'cu-' + width + '-' + thickness, shape: 'rectangular', width, thickness, amps, visible: true,
}));

export const isBusbarTable = tool => tool === 'smissline' || tool === 'copper';

export function standardBusbars(tool) {
  const rows = tool === 'smissline' ? smissline : copper;
  return {rows: rows.map(row => ({...row}))};
}

function validMeasure(value) {
  return Number.isFinite(value) && value > 0 && value <= 10000 &&
    Math.abs(value * 1000 - Math.round(value * 1000)) < 1e-8 && value >= 0.001;
}

function validEAN(value) {
  return /^\d{13}$/.test(value) &&
    [...value].reduce((sum, digit, i) => sum + Number(digit) * (i % 2 ? 3 : 1), 0) % 10 === 0;
}

function smisslineRow(row) {
  const {id, slots, e908, e906, length, rail} = row;
  if (![slots, e908, e906].every(Number.isSafeInteger) || slots <= 0 || e908 < 0 || e906 < 0 ||
      slots !== e908 * 8 + e906 * 6) {
    throw Error('Die Platzeinheiten müssen der Summe aus ZLS908 × 8 und ZLS906 × 6 entsprechen.');
  }
  if (!validMeasure(length) || !validMeasure(rail) || rail >= length) {
    throw Error('Die Schienenlänge muss positiv und kleiner als die Länge inkl. Endstücke sein.');
  }
  const result = {id, slots, e908, e906, length, rail};
  for (const type of ['100', '40']) {
    for (const field of ['code', 'order', 'ean']) {
      const key = field + type;
      const value = row[key] ?? '';
      if (typeof value !== 'string' || value.length > 80 || /[\x00-\x1f]/.test(value) ||
          (field === 'code' && !value.trim())) throw Error('Bitte die Artikelbezeichnungen prüfen.');
      result[key] = value.trim();
    }
    const code = result['code' + type];
    if (/^ZLS20[13]E\d+$/i.test(code) && code.toUpperCase() !== (type === '100' ? 'ZLS201E' : 'ZLS203E') + slots) {
      throw Error('Der ABB-Typ passt nicht zu Stromstärke und Platzeinheiten.');
    }
    const ean = result['ean' + type];
    if (ean && !validEAN(ean)) throw Error('Bitte die 13-stellige EAN und ihre Prüfziffer kontrollieren.');
  }
  return result;
}

// Older templates only contain rectangular bars. Keep only the active dimensions on save.
function copperRow({id, shape = 'rectangular', width, thickness, diameter, amps, visible = true}) {
  if (typeof visible !== 'boolean') throw Error('Ungültige Sichtbarkeit der Kupferschiene.');
  if (shape === 'round') {
    if (!validMeasure(diameter) || !validMeasure(amps)) {
      throw Error('Durchmesser und Strombelastbarkeit müssen positive Zahlen sein.');
    }
    return {id, shape, diameter, amps, visible};
  }
  if (shape !== 'rectangular') throw Error('Ungültige Form der Kupferschiene.');
  if (![width, thickness, amps].every(validMeasure)) {
    throw Error('Breite, Dicke und Strombelastbarkeit müssen positive Zahlen sein.');
  }
  return {id, shape, width, thickness, amps, visible};
}

function copperKey(row) {
  return row.shape === 'round' ? 'd' + row.diameter : row.width + 'x' + row.thickness;
}

function compareCopper(a, b) {
  if (a.shape !== b.shape) return a.shape === 'round' ? 1 : -1;
  if (a.shape === 'round') return a.diameter - b.diameter;
  return a.width - b.width || a.thickness - b.thickness;
}

export function copperArea(row) {
  if (row.shape === 'round') return Math.PI * (row.diameter / 2) ** 2;
  return row.width * row.thickness;
}

const formatMM = value => value == null ? '–' : value.toLocaleString('de-CH');

export function copperDimensions(row) {
  if (row.shape === 'round') return 'Ø ' + formatMM(row.diameter) + ' mm';
  return formatMM(row.width) + ' × ' + formatMM(row.thickness) + ' mm';
}

export function copperAreaLabel(row) {
  const area = copperArea(row);
  if (!(area > 0)) return '– mm²';
  const maximumFractionDigits = row.shape === 'round' && area >= 1 ? 2 : 6;
  return area.toLocaleString('de-CH', {maximumFractionDigits}) + ' mm²';
}

// Shared by the editor, API and lookup. Reject ambiguous data before replacing a saved table.
export function busbarTable(tool, value) {
  if (!isBusbarTable(tool) || !Array.isArray(value?.rows) || !value.rows.length || value.rows.length > 500) {
    throw Error('Eine Tabelle muss zwischen 1 und 500 Positionen enthalten.');
  }
  const ids = new Set(), keys = new Set();
  const rows = value.rows.map((entry, index) => {
    try {
      if (typeof entry?.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(entry.id) || ids.has(entry.id)) {
        throw Error('Ungültige Eintrags-ID.');
      }
      ids.add(entry.id);
      const row = tool === 'smissline' ? smisslineRow(entry) : copperRow(entry);
      const key = tool === 'smissline' ? row.slots : copperKey(row);
      if (keys.has(key)) throw Error(tool === 'smissline'
        ? 'Jede Anzahl Platzeinheiten darf nur einmal vorkommen.'
        : 'Jede Schienendimension darf nur einmal vorkommen.');
      keys.add(key);
      return row;
    } catch (error) {
      error.rowIndex = index;
      throw error;
    }
  });
  rows.sort(tool === 'smissline' ? (a, b) => a.slots - b.slots : compareCopper);
  return {rows};
}

export function selectSmissline(rows, units) {
  if (!Number.isFinite(units) || units <= 0) return;
  return rows.find(row => row.slots >= units);
}

// Company templates saved before visibility was introduced have no flag.
export const copperVisible = row => row.visible !== false;

export function selectCopper(rows, amps, selectedId) {
  if (selectedId) return rows.find(row => row.id === selectedId && copperVisible(row));
  if (!Number.isFinite(amps) || amps <= 0) return;
  return rows.filter(row => copperVisible(row) && row.amps >= amps)
    .sort((a, b) => copperArea(a) - copperArea(b) || a.amps - b.amps)[0];
}
