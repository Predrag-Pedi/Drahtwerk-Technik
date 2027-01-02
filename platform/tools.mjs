// The same IDs drive licences, navigation, favourites and document links.
export const tools = {
  rails:      ['Schienenrechner', 'schienenrechner.html', 'Profile und Zuschnittlängen', 'rail'],
  wireColors: ['Drahtfarben', 'drahtfarben.html', 'Leiter und Klemmen nachschlagen', 'colors'],
  inventory:  ['Lager', 'lager.html', 'Bestand und Lagerplätze', 'stock'],
  wires:      ['Litzenquerschnitte', 'technik.html#litzen', 'Strom und Querschnitt', 'wires'],
  copper:     ['Kupferschienen', 'technik.html#kupfer', 'Abmessungen und Stromwerte', 'copper'],
  spacing:    ['Aufbauabstände', 'aufbauabstaende.html', 'Bilder und PDF nach Ordner', 'dims'],
  smissline:  ['ABB Smissline', 'technik.html#abb', 'Stecksockel und Schienenlängen', 'abb'],
  uniway:     ['Hager Uniway', 'technik.html#uniway', 'Systemlängen und Platzeinheiten', 'uni'],
  ew:         ['EW-Vorschriften', 'ew.html', 'Unterlagen je Elektrizitätswerk', 'ew'],
  offers:     ['Offerten', 'offerten.html', 'Material und Arbeitszeit kalkulieren', 'quotes'],
  orders:     ['Aufträge', 'auftraege.html', 'Aufträge und Liefertermine', 'orders'],
  deliveries: ['Lieferscheine', 'lieferscheine.html', 'Lieferungen und Paketversand', 'truck'],
  planning:   ['Einsatzplanung', 'planung.html', 'Mitarbeiterplan und Lieferplan für Montage und Umbau', 'calendar'],
  reports:    ['Regierapporte', 'regierapport.html', 'Arbeit, Material und Anfahrt', 'reports'],
  customers:  ['Kundenstamm', 'kunden.html', 'Firmen und Kontaktpersonen', 'clients'],
  cad:        ['Schema & Dispo', 'cad.html', 'Schaltpläne und Aufbau', 'cad'],
  heat:       ['Wärmeberechnung', 'waermeberechnung.html', 'Analyse und Nachweise', 'heat'],
};
export const workshop = ['rails','wireColors','inventory','wires','copper','spacing','smissline','uniway','ew'];
export const office = ['offers','orders','deliveries','planning','reports','customers','cad','heat'];
export const documentTools = ['orders','offers','reports','cad'];
export function initialFavourites(allowed) {
  return [...new Set(['cad','orders','rails','offers',...workshop,...office])].filter(allowed).slice(0,4);
}
export function documentLink(area,id) {
  if (!documentTools.includes(area) || typeof id !== 'string' || !id) return null;
  return tools[area][1]+'?id='+encodeURIComponent(id);
}
