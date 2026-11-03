// Side by side: an old template's parts vs a PROFIN template rebuilt at the same size (args: OLD PROFIN [layout])
import fs from 'node:fs';
const DATA = 'C:/Users/Acer/Desktop/claude/aj-archive/source/modules/armendi_cabinet_studio_pro/aj_cabinet/data';
const C = await import('file:///C:/Users/Acer/Desktop/claude/profin-studio/js/core/catalog.js');
const rd = (f) => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const [oldCode, pfCode] = process.argv.slice(2);
const t = rd(`${DATA}/templates/${oldCode}.json`), s = t.spec;
console.log(`OLD ${oldCode} ${s.width_mm}×${s.height_mm}×${s.depth_mm} · ${t.name}`);
console.log('  zones', JSON.stringify(s.front_layout?.zones?.map((z) => `${z.kind}${z.height_mm ? ' ' + z.height_mm : ''}`)), 'doors', s.front_layout?.door_count, 'corner', JSON.stringify(s.corner).slice(0, 160));
for (const p of t.parts) console.log(`  ${p.role.padEnd(18)} ${p.length}×${p.width}×${p.thickness} ×${p.quantity}  ${p.name}`);
console.log('  hw', t.hardware.map((h) => `${h.quantity} ${h.name}`).join(', '));
const it = C.CATALOG.find((c) => c.code === pfCode), d = C.fromCatalog(it);
const spec = { ...d.spec, w: s.width_mm, h: s.height_mm, d: s.depth_mm };
const r = C.buildDef({ ...d, spec });
console.log(`PROFIN ${pfCode} (${d.spec.type}) ${spec.w}×${spec.h}×${spec.d} · ${it.name}  zones ${JSON.stringify(d.spec.zones)}`);
for (const p of r.parts) console.log(`  ${p.role.padEnd(18)} ${p.L}×${p.W}×${p.T} ×${p.qty}  ${p.name}`);
console.log('  hw', r.hardware.map((h) => `${h.qty} ${h.name}`).join(', '));
