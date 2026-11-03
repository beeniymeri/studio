// Offer engine helpers (pure, no DOM): print labels in English / Albanian / German, print themes,
// the payment ledger (one function for screen and print), payment-slip numbering and the offer
// version history (immutable snapshots, at most 30, compare and restore).

export const PRINT_LANGS = { en: 'English', sq: 'Shqip', de: 'Deutsch' };
export const PRINT_THEMES = {
  navy: { label: 'Navy', main: '#244663', soft: '#e8eef4' },
  graphite: { label: 'Graphite', main: '#33393f', soft: '#eceef0' },
  green: { label: 'Forest green', main: '#1f5f4a', soft: '#e6f1ec' },
};

const L = {
  en: {
    OFFER: 'OFFER', SLIP: 'PAYMENT RECEIPT', Date: 'Date', valid: 'valid until', Client: 'Client', Project: 'Project', Description: 'Description', Qty: 'Qty', Unit: 'Unit', Price: 'Price', Disc: 'Disc. %', Total: 'Total',
    Subtotal: 'Subtotal', Global: 'Global discount', Net: 'Net after discount', VAT: 'VAT', Advance: 'Advance paid', Paid: 'Paid', Balance: 'Balance due', Notes: 'Notes & terms', For: 'For', ClientSign: 'Client',
    Print: 'Print / Save as PDF', Kitchen: 'Kitchen project', Version: 'Version', Ledger: 'Account statement', Debit: 'Charged', Credit: 'Paid', Running: 'Balance',
    Received: 'Received from', Amount: 'Amount', ForOffer: 'For offer', Kind: 'Payment type', advance: 'Advance', payment: 'Payment', refund: 'Refund', OfferTotal: 'Offer total', Signature: 'Signature',
    furniture: (n) => `Furniture: ${n} units, worktops and boards — materials and hardware`, labour: 'Assembly, delivery and installation', floor: (m, s, w) => `Floor: ${m} (${s}), incl. ${w} % waste`,
    laying: 'Floor laying', skirting: (s) => `Skirting ${s}`, cutouts: 'Worktop cut-outs and notches', joints: 'Worktop corner joints', transport: 'Transport', install: 'Installation',
    units: { set: 'set', box: 'box', pcs: 'pcs', 'm²': 'm²', m: 'm' },
  },
  sq: {
    OFFER: 'OFERTË', SLIP: 'FLETËPAGESË', Date: 'Data', valid: 'e vlefshme deri', Client: 'Klienti', Project: 'Projekti', Description: 'Përshkrimi', Qty: 'Sasia', Unit: 'Njësia', Price: 'Çmimi', Disc: 'Zbr. %', Total: 'Totali',
    Subtotal: 'Nëntotali', Global: 'Zbritja globale', Net: 'Neto pas zbritjes', VAT: 'TVSH', Advance: 'Avansi i paguar', Paid: 'Paguar', Balance: 'Mbetja për pagesë', Notes: 'Shënime & kushte', For: 'Për', ClientSign: 'Klienti',
    Print: 'Printo / Ruaj si PDF', Kitchen: 'Projekt kuzhine', Version: 'Versioni', Ledger: 'Pasqyra e llogarisë', Debit: 'Ngarkuar', Credit: 'Paguar', Running: 'Bilanci',
    Received: 'Pranuar nga', Amount: 'Shuma', ForOffer: 'Për ofertën', Kind: 'Lloji i pagesës', advance: 'Avans', payment: 'Pagesë', refund: 'Kthim', OfferTotal: 'Totali i ofertës', Signature: 'Nënshkrimi',
    furniture: (n) => `Mobilje: ${n} elemente, pllaka pune dhe panele — materiale dhe pajisje`, labour: 'Montimi, transporti dhe instalimi', floor: (m, s, w) => `Dysheme: ${m} (${s}), përfshirë ${w} % humbje`,
    laying: 'Shtrimi i dyshemesë', skirting: (s) => `Plintusë ${s}`, cutouts: 'Prerje dhe dhëmbëzime në pllakë pune', joints: 'Bashkime këndore të pllakës', transport: 'Transporti', install: 'Instalimi',
    units: { set: 'set', box: 'kuti', pcs: 'copë', 'm²': 'm²', m: 'm' },
  },
  de: {
    OFFER: 'ANGEBOT', SLIP: 'ZAHLUNGSBELEG', Date: 'Datum', valid: 'gültig bis', Client: 'Kunde', Project: 'Projekt', Description: 'Beschreibung', Qty: 'Menge', Unit: 'Einheit', Price: 'Preis', Disc: 'Rab. %', Total: 'Summe',
    Subtotal: 'Zwischensumme', Global: 'Gesamtrabatt', Net: 'Netto nach Rabatt', VAT: 'MwSt.', Advance: 'Anzahlung', Paid: 'Bezahlt', Balance: 'Offener Betrag', Notes: 'Hinweise & Bedingungen', For: 'Für', ClientSign: 'Kunde',
    Print: 'Drucken / Als PDF speichern', Kitchen: 'Küchenprojekt', Version: 'Version', Ledger: 'Kontoauszug', Debit: 'Belastet', Credit: 'Bezahlt', Running: 'Saldo',
    Received: 'Erhalten von', Amount: 'Betrag', ForOffer: 'Zum Angebot', Kind: 'Zahlungsart', advance: 'Anzahlung', payment: 'Zahlung', refund: 'Rückerstattung', OfferTotal: 'Angebotssumme', Signature: 'Unterschrift',
    furniture: (n) => `Möbel: ${n} Elemente, Arbeitsplatten und Platten — Material und Beschläge`, labour: 'Montage, Lieferung und Installation', floor: (m, s, w) => `Boden: ${m} (${s}), inkl. ${w} % Verschnitt`,
    laying: 'Bodenverlegung', skirting: (s) => `Sockelleiste ${s}`, cutouts: 'Arbeitsplatten-Ausschnitte und Aussparungen', joints: 'Arbeitsplatten-Eckverbindungen', transport: 'Transport', install: 'Installation',
    units: { set: 'Satz', box: 'Karton', pcs: 'Stk.', 'm²': 'm²', m: 'm' },
  },
};
/** Labels for a print language (falls back to English). */
export const labels = (lang) => ({ ...L.en, ...(L[lang] || {}) });

const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
export const PAYMENT_KINDS = ['advance', 'payment', 'refund'];

/**
 * Account statement for an offer: the offer total is charged, the advance written on the offer and
 * every advance / payment is a credit, refunds are debits. Sorted by date (oldest first, stable).
 * Returns { rows:[{date, kind, text, no, debit, credit, balance}], paid, balance }.
 */
export function ledger(offer, total, payments = [], lab = labels('en')) {
  const rows = [{ date: offer?.date || '', kind: 'offer', text: `${lab.OfferTotal}${offer?.number ? ` ${offer.number}` : ''}`, no: offer?.number || '', debit: round2(total), credit: 0 }];
  if (Number(offer?.advance) > 0) rows.push({ date: offer.date || '', kind: 'advance', text: lab.advance, no: '', debit: 0, credit: round2(offer.advance) });
  const ps = payments.map((p, i) => ({ p, i })).sort((a, b) => String(a.p.date || '').localeCompare(String(b.p.date || '')) || a.i - b.i);
  for (const { p } of ps) {
    const amt = Math.max(0, round2(p.amount));
    if (!amt) continue;
    const refund = p.kind === 'refund';
    rows.push({ date: p.date || '', kind: p.kind || 'payment', text: `${lab[p.kind] || lab.payment}${p.note ? ` — ${p.note}` : ''}`, no: p.no || '', debit: refund ? amt : 0, credit: refund ? 0 : amt });
  }
  let bal = 0, paid = 0;
  for (const r of rows) { bal = round2(bal + r.debit - r.credit); r.balance = bal; if (r.kind !== 'offer') paid = round2(paid + r.credit - r.debit); }
  return { rows, paid, balance: bal };
}

// ---------------------------------------------------------------- versions
export const MAX_VERSIONS = 30;
const strip = (o) => { const c = JSON.parse(JSON.stringify(o || {})); delete c.versions; delete c.payments; return c; };
/** Immutable snapshot of a computed offer (offerLines result). */
export function snapshot(R, { note = '', at = new Date().toISOString() } = {}) {
  const P = strip(R.P);
  return {
    at, note, number: P.offer?.number || '', date: P.offer?.date || '', status: P.offer?.status || '',
    P, lines: R.lines.map((l) => ({ name: l.name, qty: l.qty, unit: l.unit, price: l.price, discount: l.discount, total: l.total, cost: l.cost ?? null })),
    totals: { subtotal: R.subtotal, gd: R.gd, discountAmt: R.discountAmt, discounted: R.discounted, vatPct: R.vatPct, vat: R.vat, total: R.total, advance: R.advance, balance: R.balance, cost: R.cost ?? null },
  };
}
/** Add a snapshot to a version list (numbered 1, 2, …; the oldest drop out past 30). Returns the new list. */
export function addVersion(list = [], snap) {
  const v = (list.reduce((a, x) => Math.max(a, x.v || 0), 0) || 0) + 1;
  return [...list, { ...snap, v }].slice(-MAX_VERSIONS);
}
/** A computed-offer-like object from a snapshot (for printing an old version). */
export const fromSnapshot = (s) => ({ P: s.P, lines: s.lines, ...s.totals, version: s.v });
/** Line-by-line comparison of two offers (snapshots or computed): rows keyed by description. */
export function compare(a, b) {
  const la = a.lines || [], lb = b.lines || [], names = [...new Set([...la.map((l) => l.name), ...lb.map((l) => l.name)])];
  const rows = names.map((name) => {
    const x = la.find((l) => l.name === name), y = lb.find((l) => l.name === name);
    const ta = x?.total || 0, tb = y?.total || 0;
    return { name, a: x || null, b: y || null, diff: round2(tb - ta), state: !x ? 'added' : !y ? 'removed' : ta !== tb || x.qty !== y.qty ? 'changed' : 'same' };
  });
  const T = (o) => o.totals || o;
  const keys = ['subtotal', 'discountAmt', 'discounted', 'vat', 'total'];
  return { rows, totals: keys.map((k) => ({ key: k, a: T(a)[k] || 0, b: T(b)[k] || 0, diff: round2((T(b)[k] || 0) - (T(a)[k] || 0)) })) };
}
/** Restore: the offer terms and extra lines of a snapshot, keeping the current number, versions and payments. */
export function restoreOffer(curP, snap) {
  const P = JSON.parse(JSON.stringify(curP));
  const keep = { number: P.offer.number };
  P.offer = { ...JSON.parse(JSON.stringify(snap.P.offer || {})), ...keep };
  return P;
}
