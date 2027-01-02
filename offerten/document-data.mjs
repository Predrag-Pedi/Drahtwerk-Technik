import {offerPricing,offerText,priceMode,money} from './core.mjs?v=20261111-16';

export const localDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?value.split('-').reverse().join('.'):value;
export const documentName=d=>d.documentType==='delivery'?'Lieferschein':d.documentType==='report'?'Regierapport':d.documentType==='order'?'Auftragsbestätigung':'Offerte';
export const documentTitle=d=>[documentName(d),d.number].filter(Boolean).join(' ');
export function attachmentName(d){
 const name=[documentTitle(d),d.project||d.customer].filter(Boolean).join(' - ');
 const clean=name.replace(/[^\p{L}\p{M}\p{N} ._-]+/gu,' ').replace(/\s+/g,' ').trim();
 return [...clean].slice(0,100).join('').trimEnd()+'.pdf';
}

// The preview, rich-text copy, PDF and attachment use the same selling prices.
// Never include purchasing prices, staff notes or stock movements here.
export function documentData(d,value){
 const mode=priceMode(value),order=d.documentType==='order';
 offerText(d,mode); // Also validates the document and rejects empty quotations.
 const pricing=offerPricing(d),t=pricing.totals;
 const kind=order?'Auftragstotal':'Angebotstotal';
 const facts=[
  ['Datum',localDate(d.date)],
  [order?'Lieferdatum':'Gültig bis',localDate(order?d.deliveryDate:d.validUntil)],
  ['Kundennummer',d.customerNumber],
  ...(order?[['Offerte',d.sourceOfferNumber],['Ihre Referenz',d.reference]]:[])
 ].filter(([,v])=>v);
 const totals=[];
 if(d.discount&&!d.hideDiscount)totals.push(['Zwischentotal',t.subtotal],[`Rabatt ${d.discount} %`,-t.discount]);
 totals.push([kind+' exkl. MWST',t.total],['Zzgl. MWST '+money(t.vatRate)+' %',t.vat]);
 if(t.rounding)totals.push(['5-Rappen-Rundung',t.rounding]);
 totals.push([kind+' inkl. MWST',t.gross]);
 return {mode,detail:mode==='detail',title:documentTitle(d),facts,pricing,totals,
  recipient:[d.customer,d.contact,d.recipientAddress].filter(Boolean)};
}
