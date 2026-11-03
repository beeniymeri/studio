import fs from 'node:fs';
const r = JSON.parse(fs.readFileSync('results.json', 'utf8'));
const pick = (x) => { const a = { verdict: x.verdict, score: x.score, qty: x.qty, sizes: x.sizes, profin: x.profin, mode: 'ready-made template' }; const b = x.b && { ...x.b, mode: 'old layout typed in' }; return !b || a.score <= b.score ? a : b; };
const F = r.map((x) => ({ ...x, best: pick(x) }));
const type = (x) => x.key.split(' | ')[1];
const fam = (x) => {
  const t = type(x), s = x.best.sizes.join(' '), q = x.best.qty.join(' ');
  if (x.best.verdict === 'same') return 'same';
  if (/këndor/.test(t)) return 'corner';
  if (/sides: old 0/.test(q)) return 'empty';
  if (/mikrovale|furre|Furrë|Frigorifer/.test(t)) return 'appliance';
  if (x.gola && /fronts/.test(s + q)) return 'handleless';
  if (/glass frames/.test(s + q)) return 'glassframe';
  if (/drawer boxes/.test(s)) return 'drawerbox';
  if (x.gola && /top \/ rails/.test(s)) return 'handleless';
  return 'other';
};
const T = {}; for (const x of F) { const f = fam(x); (T[f] ||= { designs: 0, files: 0, ex: [] }); T[f].designs++; T[f].files += x.n; if (T[f].ex.length < 4) T[f].ex.push(x.rep); }
console.log(JSON.stringify(T, null, 1));
const csv = ['design;old templates;example;size;PROFIN match;how;verdict;part count differences;size differences', ...F.map((x) => [x.key, x.n, x.rep, x.size, x.best.profin, x.best.mode, x.best.verdict, x.best.qty.join(' / '), x.best.sizes.slice(0, 6).join(' / ')].map((v) => String(v ?? '').replace(/;/g, ',')).join(';'))].join('\r\n');
fs.writeFileSync('C:/Users/Acer/Desktop/claude/aj-archive/docs/catalogue-comparison.csv', '\uFEFF' + csv);
fs.writeFileSync('families.json', JSON.stringify(F.map((x) => ({ rep: x.rep, n: x.n, fam: fam(x), v: x.best.verdict })), null, 0));
