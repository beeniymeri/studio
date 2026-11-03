// PROFIN Render — physical material presets for kitchen surfaces.
//
// The library (js/core/materials.js) names a preset per material (`physicalPreset(key)`); compile-materials.js
// starts from the Three.js material (colour, textures, roughness …) and lets the preset override the physical
// parameters of the record. Materials without a preset keep the plain mapping.
//
// Preset fields (all optional):
//   roughness, metallic, specular (F0 scale), ior, transmission
//   clearcoat, clearcoatRoughness           a separate smooth coat over the base (lacquer, varnish, glaze)
//   sheen ([r, g, b] or a number × base tint), sheenRoughness     fabric rim light
//   anisotropy (0–1), anisotropyRotation (rad)  brushed metals: the highlight stretches across the brushing,
//                                            which runs along the texture v (the part's long side)
//   diffuseRoughness (0–1)                   rough-diffuse (flatter, slightly retro-reflective matt surfaces)
//   color ([r, g, b] linear)                 replaces the colour (metal reflectance, glass tint)
//   absorption (m)                           solid glass: `color` is reached after this distance inside
//   thin (bool)                              glass without volume
//   roughMap (0–1)                           derive a roughness map from the colour texture: grout, seams, pores
//                                            and pits get rougher and lose the coat (strength)
//   normalScale (×)                          multiplies the relief of the procedural normal map

const LINEAR_GLASS_TINT = [0.88, 0.95, 0.92]; // float glass: green after 0.1 m (visible on the edges only)

export const PRESETS = {
  // ---- lacquered and laminated boards (fronts, carcass)
  'lacquer-gloss': { roughness: 0.3, specular: 1, clearcoat: 1, clearcoatRoughness: 0.03, diffuseRoughness: 0 },
  'lacquer-satin': { roughness: 0.45, specular: 1, clearcoat: 1, clearcoatRoughness: 0.2, diffuseRoughness: 0.1 },
  'lacquer-matt': { roughness: 0.58, specular: 0.8, clearcoat: 0, diffuseRoughness: 0.2 },
  'supermatt': { roughness: 0.85, specular: 0.5, clearcoat: 0, diffuseRoughness: 0.4 },
  melamine: { roughness: 0.5, specular: 0.9, clearcoat: 0, diffuseRoughness: 0.1 },
  'melamine-wood': { roughness: 0.5, specular: 0.9, clearcoat: 0, diffuseRoughness: 0.1, roughMap: 0.35 },
  // ---- wood (veneer with a satin lacquer, oiled solid wood, lacquered parquet)
  'veneer-oak': { roughness: 0.6, specular: 0.8, clearcoat: 0.9, clearcoatRoughness: 0.26, diffuseRoughness: 0.15, roughMap: 0.6, normalScale: 1.2 },
  'veneer-walnut': { roughness: 0.55, specular: 0.8, clearcoat: 0.9, clearcoatRoughness: 0.23, diffuseRoughness: 0.15, roughMap: 0.6, normalScale: 1.2 },
  'oiled-wood': { roughness: 0.55, specular: 0.9, clearcoat: 0.35, clearcoatRoughness: 0.4, diffuseRoughness: 0.15, roughMap: 0.5 },
  parquet: { roughness: 0.55, specular: 0.9, clearcoat: 0.7, clearcoatRoughness: 0.24, diffuseRoughness: 0.1, roughMap: 0.9 },
  // ---- stone, tiles, concrete, paint
  'stone-polished': { roughness: 0.35, specular: 1, clearcoat: 1, clearcoatRoughness: 0.05, diffuseRoughness: 0, roughMap: 0.3 },
  'quartz-polished': { roughness: 0.3, specular: 1, clearcoat: 1, clearcoatRoughness: 0.06, diffuseRoughness: 0, roughMap: 0.3 },
  'stone-honed': { roughness: 0.55, specular: 0.9, clearcoat: 0, diffuseRoughness: 0.15, roughMap: 0.3 },
  'tiles-glazed': { roughness: 0.35, specular: 1, clearcoat: 1, clearcoatRoughness: 0.04, diffuseRoughness: 0, roughMap: 1 },
  'tiles-matt': { roughness: 0.5, specular: 0.9, clearcoat: 0.35, clearcoatRoughness: 0.3, diffuseRoughness: 0.1, roughMap: 1 },
  concrete: { roughness: 0.8, specular: 0.7, clearcoat: 0, diffuseRoughness: 0.45, roughMap: 0.6 },
  'concrete-polished': { roughness: 0.45, specular: 0.9, clearcoat: 0.5, clearcoatRoughness: 0.15, diffuseRoughness: 0.2, roughMap: 0.6 },
  'paint-matt': { roughness: 0.9, specular: 0.5, clearcoat: 0, diffuseRoughness: 0.3 },
  ceramic: { roughness: 0.3, specular: 1, clearcoat: 1, clearcoatRoughness: 0.04, diffuseRoughness: 0 },
  enamel: { roughness: 0.35, specular: 1, clearcoat: 0.8, clearcoatRoughness: 0.08 },
  'ceramic-glass': { metallic: 0, roughness: 0.25, specular: 1, clearcoat: 1, clearcoatRoughness: 0.02 },
  // ---- metals (colour = measured-like reflectance at normal incidence, linear)
  'steel-brushed': { metallic: 1, roughness: 0.32, anisotropy: 0.8, color: [0.56, 0.57, 0.58] },
  'metal-black-matt': { metallic: 0, roughness: 0.45, specular: 0.9, diffuseRoughness: 0.15 }, // powder coat
  'powder-coat': { metallic: 0, roughness: 0.4, specular: 1, diffuseRoughness: 0.1 },
  anodised: { metallic: 1, roughness: 0.35, anisotropy: 0.4 },
  chrome: { metallic: 1, roughness: 0.05, color: [0.6, 0.61, 0.62] },
  'brass-brushed': { metallic: 1, roughness: 0.3, anisotropy: 0.6, color: [0.8, 0.62, 0.3] },
  bronze: { metallic: 1, roughness: 0.38 },
  copper: { metallic: 1, roughness: 0.25, color: [0.93, 0.62, 0.5] },
  aluminium: { metallic: 1, roughness: 0.32, anisotropy: 0.5, color: [0.75, 0.76, 0.77] },
  mirror: { metallic: 1, roughness: 0, color: [0.92, 0.93, 0.93] },
  // ---- soft goods
  fabric: { roughness: 0.95, specular: 0.4, sheen: 0.9, sheenRoughness: 0.45, diffuseRoughness: 0.6 },
  leather: { roughness: 0.5, specular: 0.8, clearcoat: 0.25, clearcoatRoughness: 0.4, diffuseRoughness: 0.2 },
  // ---- glass (doors 4 mm, windows 6 mm: the geometry has real thickness, so the glass is solid)
  'glass-clear': { transmission: 1, metallic: 0, roughness: 0, ior: 1.52, specular: 1, color: LINEAR_GLASS_TINT, absorption: 0.1, thin: false },
  'glass-frosted': { transmission: 1, metallic: 0, roughness: 0.55, ior: 1.52, specular: 1, color: LINEAR_GLASS_TINT, absorption: 0.1, thin: false },
  'glass-satin': { transmission: 1, metallic: 0, roughness: 0.25, ior: 1.52, specular: 1, color: LINEAR_GLASS_TINT, absorption: 0.1, thin: false },
  // tinted: the material colour is what a 4 mm sheet lets through
  'glass-tinted': { transmission: 1, metallic: 0, roughness: 0, ior: 1.52, specular: 1, absorption: 0.004, thin: false },
};

/** Preset by id (null when unknown). */
export const presetById = (id) => (id && PRESETS[id]) || null;

// ---------------------------------------------------------------- derived roughness maps
// Weight w ∈ [0, 1] per texel from the colour texture's luminance ratio k = lum / mean (≈ 1 on the plain
// surface): 1 → fully rough and uncoated (grout, open seams), 0 → the preset roughness.
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const ROUGH_FROM_LUMA = {
  tiles: (k) => 1 - smooth(0.74, 0.86, k),          // grout lines are 0.72 × the tile colour
  parquet: (k) => 0.9 * (1 - smooth(0.6, 0.75, k)) + 0.15 * (1 - smooth(0.85, 1.0, k)), // seams, then grain
  wood: (k) => 0.55 * (1 - smooth(0.8, 1.0, k)),     // darker grain lines and flecks are open pores
  concrete: (k) => 0.8 * (1 - smooth(0.7, 0.85, k)) + 0.2 * (1 - smooth(0.85, 1.0, k)), // pits
  marble: (k) => 0.35 * (1 - smooth(0.7, 0.95, k)),  // veins are slightly duller
  granite: (k) => 0.25 * Math.abs(1 - k),
};
