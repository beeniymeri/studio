# PROFIN Render — design

PROFIN's own physically based renderer. It runs today in the web app (WebGPU, Chrome/Edge) and is written so the
same WGSL shaders can be reused natively in the future Windows app (wgpu or Dawn). Only the thin host layer
(JavaScript here) has to be rewritten there.

Product name: **PROFIN Render**. Don't use any other renderer's name in the product.

## Goals (in priority order)

1. **Speed on ordinary PCs.** Reference machine: Intel UHD 630 (gen-9). A clean, denoised 1280×720 interior
   within ~15 s; a final 1920×1080 within ~2 min. UI stays responsive while rendering (time-budgeted dispatches).
2. **Live light mixing.** Every light belongs to a light group; each group accumulates into its own buffer, so
   brightness, colour and on/off per group change instantly after (or during) a render, with no re-render.
3. **Photoreal materials.** One layered BSDF: diffuse, GGX specular (dielectric/metal), clearcoat, sheen,
   anisotropy, thin and solid glass with absorption, emission. Textures for colour, roughness, normal.
4. **Zero-setup lighting.** Physical sun and sky from a time/direction, window portals for interiors, IES
   lamp profiles, presets that give a good interior image with no settings, auto exposure.

Out of scope for now: caustics through glass, volumetrics/fog, hair, distributed rendering, motion blur.

## Code ownership and rules

- All renderer code is written for PROFIN. Public algorithms from papers/books (GGX, MIS, SAH BVH, à-trous
  wavelet filtering, analytic sky models, LM-63 IES format) are fine; do not copy code from other renderers,
  including three-gpu-pathtracer (which stays only as the fallback engine).
- WGSL lives in `.wgsl` files (fetched and joined by the host with a tiny `#include "file.wgsl"` resolver),
  never in JS strings, so the Windows app can load the same files.
- No build step; plain ES modules like the rest of the app. Core modules (`js/core/*`) never import `js/render/*`.

## Files (`js/render/`)

| File | Owner phase | What |
|---|---|---|
| `engine.js` | core | `ProfinRenderer`: device, pipelines, buffers, progressive loop, readback; `loadWGSL` (include resolver) |
| `compile.js` | core | Three.js scene → `CompiledScene` (calls the three compile-* parts) |
| `compile-geometry.js` | core | Triangles in **metres**, world space; normals, uvs, tangents |
| `compile-materials.js` | materials | Three.js materials → material records + texture list + BSDF table; presets applied |
| `material-presets.js`, `bsdf-table.js` | materials | Kitchen material presets; precomputed BSDF albedo table |
| `compile-lights.js` | lighting | Lights, light groups, sun/sky/env, portals, IES |
| `bvh.js` | core | Binned-SAH BVH builder (portable algorithm) |
| `shaders/common.wgsl` | core | Structs, constants, RNG (PCG), sampling helpers (no bindings) |
| `shaders/bvh.wgsl` | core | Stack traversal, closest hit + transmittance shadow rays, hit attributes |
| `shaders/bsdf.wgsl` | core → materials | Layered BSDF: `make_surface`, `bsdf_eval_pdf` (+ `bsdf_eval / bsdf_pdf`), `bsdf_sample`, `rough_transmission`, `shadow_transmittance` |
| `shaders/lights.wgsl` | core → lighting | `sample_light`, `light_pdf`, `light_hit`, environment, sun |
| `shaders/integrator.wgsl` | core | Path-tracing compute entry, MIS, Russian roulette, AOVs |
| `shaders/denoise.wgsl` | core → denoise | Edge-avoiding à-trous filter guided by AOVs |
| `shaders/display.wgsl` | core → denoise | LightMix combine, exposure, white balance, tone map, output |
| `sky.js`, `ies.js` | lighting | Sky/sun model, IES parser, built-in profiles (our own shapes) |
| `ui.js` | denoise | LightMix + "Camera & look" sections of the Render inspector, render-element export |
| `look.js` | denoise | Colour temperature, white-balance matrix, LightMix moods, look presets (no DOM/GPU) |

## Units and conventions

- World space = Three.js world space of the viewer (Y up), scaled to **metres** (viewer is in mm).
- Radiance in physical-ish units: sun illuminance ≈ 100 000 lx at noon, clear sky ≈ 15 000 lx, lamps from
  lumens. Exposure is automatic by default (log-average luminance, with an EV bias), or physical
  (ISO / shutter / f-number → EV100).
  *Lighting phase (L):* render units are **photometric × `PHOTOMETRIC_SCALE` = 1e-4** (`compile-lights.js`):
  1 render unit of radiance = 10 000 cd/m², of irradiance = 10 000 lx; a lumen = 1e-4 render power units.
  So the noon sun ≈ 8–9 (irradiance), a clear sky ≈ 0.5–1 (radiance), a 550 lm downlight lights a worktop at
  2.5 m with ≈ 0.015, a 1000 lm/m LED strip its worktop with ≈ 0.1. For a physical camera: L[cd/m²] = value / 1e-4.
  Mesh emission (materials, e.g. `L-WARM` = 6) is in the same units. The classic engine keeps its own scale.
- Colours linear sRGB. Output sRGB 8-bit PNG (and float buffers for render elements).

## GPU data contracts (all `array<vec4f>` records, std430-style)

**Triangles:** `tri_pos: array<vec4f>` (3 per triangle; w = **cut-away group** k as f32, 0 = always shown — phase S), `tri_attr: array<vec4f>` (per vertex:
normal.xyz + u, then tangent.xyz + v → 2 per vertex, 6 per triangle), `tri_mat: array<u32>`.
Tangent = unit direction of increasing u, orthogonal to the vertex normal. **Its length carries the bitangent
sign:** |t| = 1 → bitangent = cross(n, t); |t| = 2 → bitangent = −cross(n, t) (`HitGeom.bsign` in bvh.wgsl).

**BVH nodes:** 2 × vec4f per node: `(min.xyz, leftOrFirstTri as bitcast u32)`, `(max.xyz, count as bitcast u32)`.
`count == 0` → interior node, children at `left` and `left + 1`. Leaves hold ≤ 4 triangles. Triangles are
reordered to leaf order on upload. Boxes are padded by ~1e-6 relative. Depth ≤ 32 (the traversal stack size).
*Phase S:* traversal is capped at `MAX_VISITS` = 4096 node visits per ray (a damaged/mismatched node buffer can never
hang the GPU; the ray then counts as a miss / blocked) and at 8 triangles per leaf. A 4-wide quantised BVH (64-byte
nodes with 8-bit child boxes) was built and measured: half the node visits, but no faster on the reference GPU in the
megakernel (traversal there is latency/ALU-bound, not bandwidth-bound), so the binary layout above stays.

**Material:** 8 × vec4f each:
```
0: baseColor.rgb, baseTex (f32 index, -1 none)
1: roughness, metallic, ior, transmission
2: specular (F0 scale for dielectrics), clearcoat, clearcoatRoughness, normalTex (-1 none)
3: sheenColor.rgb, sheenRoughness
4: anisotropy, anisotropyRotation, roughnessTex (-1), normalScale
5: emission.rgb, lightGroup (f32, -1 not a light)
6: uv transform row 0 (a, b, c) , flags = thin (bit 0) + 2 × beer (bit 1) + 4 × round(diffuseRoughness × 100)
7: uv transform row 1 (d, e, f) , absorption distance (m, 0 = clear)
```
*Materials phase:* `roughnessTex` = layer → roughness × texel.g (glTF convention); = layer + 0.5 → the roughness
weight w packed in that layer's **alpha** (alpha = 1 − w/2; it is then also the normal map): roughness → mix(r, 1, w),
clearcoat × (1 − w). `beer` = solid glass coloured by Beer absorption only (the base colour is reached after
`absorption distance`; no tint at the interfaces); without it, solid glass is tinted √base per interface as before.
Old records (flags 0/1) read the same. **The material buffer ends with the BSDF table** (`LUT_VEC4` = 1056 vec4 after
the records; `bsdf.wgsl` finds it with `arrayLength(&materials)`, so the buffer must not be padded beyond 16 bytes).
Textures: one `texture_2d_array<f32>` (rgba8unorm, layer size = the quality's cap 512/1024/2048 but never larger
than the biggest source image) with mips. Layers hold the raw texels: colour textures are sRGB-encoded and decoded
in the shader (`srgb_to_linear`), normal maps are linear (tangent space, +Y = +v). Three's `flipY` is applied on
upload, so the shader samples at the transformed uv directly. A record is per (Three material × light group);
`thin` = MeshPhysicalMaterial with transmission and `thickness == 0`.

**Light:** **8** × vec4f each (lighting phase; was 6), portals first, then the other lights:
```
0: type (0 rect, 1 disk, 2 sphere, 3 spot, 4 point, 5 sun, 6 portal), group, ies (-1 none), twoSided
1: position.xyz, radius / half-size
2: axis U.xyz (rect/portal: half-extent included; disk/spot: unit axis), cosOuter (spot)
3: axis V.xyz (rect/portal: half-extent included; disk/spot: unit axis), cosInner (spot)
4: radiance.rgb, area (m²)
5: direction.xyz (spot/sun/normal), sun angular radius
6: selection pmf, selection CDF (inclusive), selection power, 0
7: reserved (0)
```
Row 4 meaning by type: rect/disk/sphere/sun → emitted radiance; spot/point → **intensity** (on-axis, per sr), with
`radius` (row 1.w) the soft emitter size and `area` = πr²; **any type with `ies ≥ 0`** → colour × lumens (render
units) and the intensity is row 4 × table(ω) (a disk with an IES web has radiance I(ω) / (A cos θ)). Rect/disk emit
towards `direction` (row 5) unless `twoSided`; a portal's `direction` points into the room. Spot/point are not hit
by BSDF rays (NEE only); rect/disk/sphere/sun are, with MIS; portals are never hit (they only sample the sky).
After the `count` records: **2 global vec4** — G0 = (environment-map selection pmf, portal count, IES base as a
vec4 index, IES count), G1 reserved — then the **IES tables**, 128 vec4 each (16 φ rows × 32 θ columns, θ from
the light's axis 0…180°, φ from its U axis; normalised so ∫ I dω = 1).

Environment: equirect `rgba16float` texture, **row 0 = straight up**: u = atan2(d.z, d.x) / 2π + 0.5,
v = acos(d.y) / π, after rotating the direction by −`rotation` about Y. Marginal (H floats) / conditional (W×H
floats) normalised CDF buffers (rows weighted by sin θ, last entry exactly 1) drive importance sampling
(`sample_env_map` / `env_map_pdf` in lights.wgsl). The texture is stored normalised (mean ≈ 1 for the sky) and
`intensity` carries the absolute scale; `average` = mean radiance in render units (0 = no environment).
Camera rays that only met perfect specular events see `background` (a colour when the scene background is a
colour, else the environment).

**Light groups (LightMix), max 8:** 0 Sky & environment · 1 Sun · 2 Ceiling lights · 3 LED strips ·
4 Pendants & lamps · 5 Appliances & screens · 6 Other emissive · 7 reserved. Window portals carry sky/sun
light and belong to groups 0/1. Each group has its own accumulation buffer `array<vec4f>` (W×H per group,
render resolution). Emission found by BSDF sampling is credited to the emitter's group; next-event estimation
credits the sampled light's group.
*Implementation:* the per-group buffers are slices of one `accum` buffer, **slot-major** (slot × W×H, rgb = sum,
w unused). Slots are allocated only for the groups present in the scene (`CompiledScene.groupsUsed`, group 0
always); `FrameU.group_slot` maps group → slot (−1 none) and `ProfinRenderer.slots[k]` gives the group of slot k.
RenderStudio tags the lights it builds with `light.userData.lightGroup` (`LIGHT_GROUP` in `js/view/render.js`);
emissive meshes get a group from their part role (`emissionGroupForRole`: LED → 3, Lamp → 4, Appliance → 5,
else 6).

**AOVs (first non-specular hit, averaged):** albedo, normal (world), depth, per-pixel sample count and
luminance moments (for adaptive sampling).
*Buffers:* `aov_albedo` (Σ albedo rgb, w = sample count), `aov_nd` (Σ normal xyz, Σ depth m), `moments`
(`array<vec2f>`: Σ lum, Σ lum²). Escaped rays: albedo 1, normal 0, depth 1000. The first pass after a reset
(and the 1/4-resolution preview pass) **overwrites** instead of adding, so a reset needs no clear.

**Bindings.** Integrator: group 0 = frame (`F` uniform, accum, aov_albedo, aov_nd, moments, 5 `fstate`), group 1 = scene
(0 nodes, 1 tri_pos, 2 tri_attr, 3 tri_mat, 4 materials, 5 lights, 6 texture array, 7 sampler, 8 env, 9 env
sampler, 10 env_marginal, 11 env_conditional). The traversal stacks live in workgroup memory (8×8 workgroups,
32 entries per lane). Display and denoise passes use their own layouts (see `engine.js`).
`fstate: array<u32>` (phase S, host buffer `targets.state`): [0] hidden cut-away groups (bit k − 1 hides the triangles
with `tri_pos.w = k`), [1] adaptive error threshold (f32 bits), [2..3] unused, [4 + tile] 1 = this 16×16 tile still
samples, 0 = converged (tiles row-major, `ceil(W/16)` per row). The host rewrites it (all tiles 1) on every reset.

## Integrator

Unidirectional path tracer, megakernel compute shader (8×8 workgroups). Thin-lens camera (DOF). Next-event
estimation with multiple importance sampling (power heuristic) for every light type and the environment.
Russian roulette after bounce 3. Max bounces by quality (Draft 4 → Final 12). Firefly clamp on indirect
contributions only (configurable). Progressive: one sample per pixel per pass; passes dispatched in tiles
inside a ~25 ms budget per tick, ticked by `setTimeout` (works while the page is hidden) and presented on
`requestAnimationFrame`.

Core-phase details:
- The path loop is a state machine with **one traversal call per iteration** (the extension ray or the pending
  shadow ray), which keeps the kernel small (≈3 s cold compile on the reference GPU instead of ≈13 s).
- Shadow rays return a transmittance: perfectly smooth glass (roughness < `DELTA_ROUGHNESS`) lets light through,
  tinted (`shadow_transmittance`); anything else blocks. Paths through smooth glass keep MIS with the last
  non-specular vertex ("pass-through"), so sun and sky through windows are found by NEE without double counting.
- Glass: thin (no bending, tint once) or solid (refraction, √tint per interface, Beer absorption over
  `absorption distance` when set). Rough glass uses a GGX BTDF (solid) or a mirrored reflection lobe (thin).
- Tiles are full-width row strips; up to **two dispatches are kept in flight** (the browser's completion callback
  has a 10–20 ms latency floor); rows per dispatch follow the measured throughput. Hidden pages tick through a
  `MessageChannel` (timers are throttled there) with a 3× budget (see phase S below).
- After every camera change a whole-image preview at 1/4 resolution is traced first (block fill), then full
  passes refine.
- Texture LOD from ray cones (`footprint` × texels per metre of the triangle).
- Quality table `PROFIN_QUALITY` (engine.js): Draft 64 spp / 4 bounces / 0.5 scale · Good 256 / 5 / 0.75 ·
  High 1024 / 8 / 1 · Final 4096 / 12 / 1 (scale applies to the viewport output; fixed outputs render at full size).

Speed & scheduling (phase S):
- **No GPU submission may exceed `MAX_SUBMIT_MS` = 120 ms** (Windows resets the GPU after ~2 s and Chrome then
  blocks WebGPU). Rows per dispatch = `settings.budgetMs` (40 ms — measured 5 % more throughput than 25 ms; 3× while the page is hidden) / measured ms per row,
  never more than 40 ms per dispatch at the measured rate and never more than 96 ms if every tile of the strip still
  samples (`rowsFor`); rows grow at most 2× per 300 ms measurement. After `start()` or a new scene the measured rate is
  forgotten and the first strip is ≤ min(40 k px, 1/16 of the frame). The 1/4-resolution preview is split into strips too (`previewRows`); new sizes start with
  ≈ 40 k pixels per dispatch until measured; `benchmark()` uses the same strips; `snapshot()` renders through the
  same loop.
- **Safety nets:** `validateBVH` (bvh.js) runs after every build and again in `setScene` before upload (children after
  the parent and inside the array → no cycles, leaf ranges inside the triangles, ≤ 8 per leaf, no NaN bounds); it throws
  and `RenderStudio` falls back to the classic engine. NaN/Inf vertices become degenerate triangles in the compile.
  Traversal: ≤ `MAX_VISITS` 4096 node visits per ray and ≤ `MAX_PATH_VISITS` 32 768 summed over one path
  (`TRAV_USED`; the integrator ends the path), so the worst case per pixel and dispatch is bounded. Sampling stops at
  the target spp (checked) or when every tile has converged.
- **Device loss:** `device.lost` (not from `dispose`) stops the loop, emits `status` and **`lost`**, and makes
  pending `whenDone()` reject. `RenderStudio` then switches to the classic engine for the session.
- **Adaptive sampling** (on by default, `settings.adaptive`): `adapt_main` (one 16×16 workgroup per tile) computes
  the tile's relative error = Σ standard error of the pixel means / Σ pixel means (luminance moments) and clears the
  tile's flag in `fstate` when it is below the quality's threshold (`ADAPTIVE` in engine.js; `settings.adaptiveError`,
  `settings.adaptiveMin` override). It runs at the start of every 2nd pass once the minimum spp is reached;
  `trace_main` returns at once for converged tiles (never in the first pass after a reset or in the preview). The
  flags are read back asynchronously (14 KB at 720p): `progress.active` = fraction of tiles still sampling; when it
  reaches 0 the render is done early. Per-pixel sample counts differ, which display/denoise already handle (they
  divide by `aov_albedo.w`).
- **Cut-away walls without a rebuild:** `RenderStudio.compileProfin` compiles every wall (and the ceiling) the camera
  can cut away, forced visible, with `mesh.userData.profinCut` = 1 (ceiling), 2… (walls, in `room.walls` order);
  `ProfinRenderer.setHidden(mask)` then hides the groups whose objects are invisible (`HIDE_MASK` in bvh.wgsl, read
  from `fstate[0]`). Crossing a wall only resets the accumulation. More than 31 walls: the old rebuild path.

## Lighting (phase L)

Goal: zero setup — one click on a preset gives a balanced kitchen; daylight through windows converges fast.

**Light selection (NEE).** `select_light(u)` picks one choice by binary search over the cumulative pmfs in row 6
(index `count` = the environment map, pmf in G0.x). pmf = 0.85 × power share + 0.15 × uniform (`SELECT_UNIFORM`),
so a sun plus 30 small lamps still gives every lamp samples. Powers: area lights π·L·A (lumens for lamps); spots
I·Ω; sun and sky **through the window portals** when there are any (E·Σ A·cos, × 0.5 because the sun lights only
a patch; sky π·L̄·ΣA) — so a sun on the other side of the house gets only the uniform floor — else over the scene's
disc (π R²). Every pdf returned by lights.wgsl includes the selection probability; the integrator uses
`sel_pdf = 1`. Integrator call lines (shared file): `select_light`, `sample_nee`, `light_emit` (direction-dependent
emission of IES disks), `env_light_pdf(prev_p, d)` for escaped rays (`prev_p` = last non-specular vertex).

**Environment importance sampling + portals, without double counting.** The sky reaches a point through three
strategies: the environment-map CDF (`sample_env_map`), each window portal (uniform point on the opening; shadow
ray to infinity, through the glass via `shadow_transmittance`), and BSDF rays that escape. NEE samples from the
map or a portal are weighted with the **mixture pdf** `env_light_pdf(p, d) = pmf_env·p_map(d) + Σ_portals
pmf_j·p_j(p, d)` (p_j = 0 unless d leaves through portal j), and escaped BSDF rays use the same pdf in the power
heuristic: one-sample MIS over the whole sky, unbiased whether or not a portal exists or a wall is cut away.
With portals, the sky's selection share goes 75 % to the portals (by area) and 25 % to the map. Portals are made
automatically from every visible `WindowGlass` mesh (window openings in `room.js`); the glass of a cut-away wall is
hidden, so its portal disappears and the open side is covered by the map strategy. Portals belong to group 0.

**Sun and sky (`sky.js`, our implementation).** Clear sky: Preetham, Shirley & Smits 1999 (Perez distribution,
turbidity-dependent coefficients, zenith luminance/chromaticity fits, xyY → linear sRGB), with a smooth low-sun
correction (the fits are far too bright below ~15°). Overcast: CIE standard overcast sky (Moon & Spencer), about a
third of the clear-day global illuminance; `overcast` 0…1 blends and dims the sun by (1 − k)^1.5. Sun: 128 klx
outside the atmosphere, Rayleigh (λ^−4.08) + Ångström aerosol optical depth (Preetham's turbidity → β) over the
Kasten–Young air mass, per sRGB primary → colour and illuminance; disc radius 0.267°. Twilight: below the horizon
the sky fades ~1 decade per 2.6° and turns blue, plus a faint night floor. Ground below the horizon: Lambertian,
albedo 0.2, lit by sun + sky. The sky map (512×256) is cached by its parameters; the sun record comes from the
same model, so sky, sun disc and their brightness always agree. Solar position from day of year + solar time +
latitude, `northAngle` = plan direction of north (clockwise from +Y). Typical numbers (turbidity 3): noon 60°
sun 91 klx + sky 32 klx; 20° → 55 + 20 klx; 5° → 7 + 5 klx; −3.5° (Evening) sky ≈ 50 lx.

**Lamps (physical units).** `LAMPS` in render.js: downlight 550 lm (IES beam), ceiling panel 1400 lm, LED strip
1000 lm/m, pendant bulb 650 lm (sphere emitter around the bulb or its glass globe), linear pendant 1200 lm/m;
3000 K (pendant bulbs 2700 K). Lamp colours are taken relative to a **4000 K white** (`LAMP_WHITE_K`), i.e. like a
camera with a warm-neutral white balance; daylight is not adapted. RenderStudio puts these on
`light.userData.photometric = { lumens | lmPerM | candela, kelvin, dim, ies, uAxis, sphere }`; the classic engine
keeps its old intensities. `SPOT_REFERENCE_DISTANCE` is gone: plain three.js spot/point intensities are candela.

**IES (`ies.js`).** LM-63 parser (TILT=NONE/INCLUDE, type C, axial / quadrant / bilateral / full symmetry),
resampled to 32 θ × 16 φ and normalised to ∫ I dω = 1, so the light's lumens set the scale. Built-in profiles
written by `generateIES` (our own shapes): narrow 25°, downlight 45° (default), wide 70°, wall-washer (asymmetric,
aimed at the nearest wall), pendant diffuse. A spot with a profile becomes a small **disk emitter** (r ≥ 20 mm,
visible lens, MIS) whose radiance is I(ω) / (A cos θ).

**Presets** (`LIGHTING`, keys kept, `dark` = new "Night"): sunny day (sun 40°, turbidity 2.5), overcast, golden
hour (sun 6°), studio (map scaled to 2500 lx + 9 klx key), evening (sun −3.5°, lights on), night (−20°), HDRIs
scaled to a horizontal illuminance (`lux`: clear 90 klx, cloudy 30 klx, dusk 800 lx, studio 1500 lx). Each preset
also sets PROFIN's indirect clamp in render units (`clamp`: 30 day … 1 evening/night) via `setSettings`. Picking a
preset resets haze/clouds and sets its sun height; auto exposure (team D) does the rest. UI: sun direction &
height **or** date + time + latitude + north; haze; clouds; downlight beam.

## Materials (BSDF, phase M)

`bsdf.wgsl` is one layered BSDF behind the unchanged entry points (`make_surface`, `bsdf_eval`, `bsdf_pdf`,
`bsdf_sample`, `has_smooth_lobes`, `shadow_transmittance`; `lobe_probs` kept). Top to bottom:
- **Clearcoat** — isotropic GGX, F0 0.04, own roughness (≥ 0.02), on the *un-bumped* normal (lacquer stays smooth
  over wood grain, tile relief, …).
- **Sheen** — Charlie microfibre distribution with the Neubelt–Pettineo visibility term.
- **Specular** — anisotropic GGX (α along the tangent / bitangent, aspect √(1 − 0.9·anisotropy)), height-correlated
  Smith, visible-normal sampling; Fresnel: Schlick on F0 for opaque dielectrics, exact for glass, Schlick on the base
  colour for metals; multiple-scattering compensation 1 + F0 (1/E(μo) − 1).
- **Transmission** — thin sheet or solid glass (refraction, Beer absorption). Rough (frosted / satin) glass is
  sampled as a *pass-through* event like smooth glass (`BsdfSample.delta = true`, `rough_transmission`): NEE does
  not evaluate it, shadow rays pass rough glass too (straight, tinted), and light found through the glass is
  MIS-weighted against the last vertex before it. Interiors behind frosted doors are lit like behind clear glass;
  the camera's view through the glass stays blurred (sampled rough refraction).
- **Diffuse** — Lambert, or with a diffuse roughness: Fujii's qualitative Oren–Nayar plus an energy-preserving
  multiple-scattering lobe ρ_ms (1 − E(μo)) / π, ρ_ms = ρ² Ē / (1 − ρ (1 − Ē)) (exact energy for ρ = 1; E and Ē are
  analytic: the model is linear in σ).
New entry point `bsdf_eval_pdf(s, wo, wi) → vec4f(f · cos, pdf)` (shared terms computed once); `bsdf_eval` /
`bsdf_pdf` are kept as wrappers. Integrator call sites (phase M): NEE uses `bsdf_eval_pdf`; leaving solid glass
from inside (pass-through, `!s.front`) does not use up the bounce budget (≤ 8 per path), so a pane costs one bounce,
not two — at 5 bounces cabinet interiors behind glass doors were otherwise black.
Each layer is scaled by 1 − (albedo of the layers above at μo), so a white material keeps its energy in a white
furnace. Directional albedos come from a 32 × 32 table (μ × roughness: GGX split for Schlick, sheen, rough
diffuse; + cosine-weighted averages; anisotropic GGX reads it at the RMS alpha, within ≈ 3 %) precomputed by `computeBsdfTable(64)` in `compile-materials.js` and shipped in
`bsdf-table.js`. `make_surface` computes all wo-dependent terms once (layer weights, lobe probabilities by estimated
albedo); lobes: diffuse + sheen (cosine), coat (VNDF), specular (anisotropic VNDF), transmission; `bsdf_pdf` is the
matching mixture. Normal maps: tangent space with `normalScale`; the mip level's normal length widens the
specular lobe (Toksvig), so distant relief turns into roughness instead of sparkle.

**Presets** (`material-presets.js`): the library names a preset per material (`PHYSICAL` / `physicalPreset(key)` in
`js/core/materials.js`; user materials may carry `physical`). `compile-materials.js` finds the library key of a
Three.js material through `userData.matKey` or the viewer's material cache (`key|darken|tex|mode|textures`); materials
without a key or preset keep the plain mapping. Presets: lacquer gloss / satin / matt, super-matt anti-fingerprint,
melamine (plain, wood decor), oak and walnut veneer under a satin coat, oiled wood, lacquered parquet, polished
stone / quartz, honed stone, glazed and matt tiles, concrete (raw, polished), matt paint, ceramic, enamel, ceramic
glass (hob), brushed stainless (anisotropic), powder coat / matt black metal, anodised aluminium, chrome, brushed
brass, bronze, copper, aluminium, mirror, fabric (sheen + rough diffuse), leather, clear / frosted / satin / tinted
glass (solid: doors 4 mm and windows 6 mm have real thickness; tinted = colour of a 4 mm sheet). Presets with
`roughMap` derive roughness from the procedural colour texture (grout, parquet seams, wood pores, concrete pits get
rough and lose the coat) and pack it into a copy of the normal map's alpha (no extra texture layers).

## Display pipeline: denoise, look, LightMix (phase D)

Everything after tracing is display-only and runs on every present (`encodeDisplay`), so LightMix and every
"Camera & look" control change the image instantly from the accumulated buffers, with no re-render:

`combine_main` (Σ slot weight × tint × slot buffer / samples) → **denoise** (`denoise.wgsl`) → `stats_main`
(metering) → `bloom_down_main` / `bloom_up_main` (glare) → `fs_main` (exposure, white balance, glare, contrast,
highlight compression, saturation, tone map, vignette, sRGB + dither).

**Denoiser** (`denoise.wgsl`, our implementation of spatial variance-guided filtering — Schied et al. 2017 without
the temporal part, the progressive accumulation is the history — on the edge-avoiding à-trous transform of
Dammertz et al. 2010):
- `demod_main`: beauty ÷ first-rough-hit albedo (the integrator's albedo AOV already goes through smooth glass and
  mirrors to the first rough hit, so textures seen through/in them are kept too). Per-pixel variance of the mean
  from the `moments` (scaled by the LightMix ratio, since the moments are of the unmixed total), Gaussian 3×3
  prefiltered; below ~5 spp blended with the spatial 3×3 variance (1 spp has no sample variance). Outlier guard:
  a pixel above min(3 × brightest neighbour, 1.25 × mean + 3σ of its 8 neighbours) is clamped (light sources and
  highlight lines come in clusters and are kept). Guide per pixel (`G`, 4 × u32): oct normal, depth, screen-space
  depth gradient, and packed {circle of confusion (1/16 px), normal confidence = mean-normal length, log₂ albedo}.
- `atrous_main` × 5 (steps 1, 2, 4, 8, 16): weights = kernel × normal × depth × albedo × luminance, variance
  filtered along (Σw²·var/(Σw)²). Normal `exp(−σn·conf⁸·(1−n·n'))`; depth = error against the plane predicted by
  the depth gradient, tolerance grows as confidence drops (pixels that mix a reflection with what is behind the
  glass, edges, defocus); albedo `exp(−½·|Δlog₂ albedo|)` (stops bleeding of specular-dominated dark surfaces into
  bright prints, e.g. hob rings); luminance `exp(−|Δl| / (σl·max(sd_p, sd_q)))` — symmetric, so an outlier is
  spread over the whole footprint instead of making a blotch — with σl relaxed by `1 + 8/spp`. Depth of field:
  where both pixels' circle of confusion exceeds the step, the geometric stops are dropped (bokeh areas get clean;
  the image is blurred there anyway). Pure sky (every sample escaped) only matches pure sky.
- Fast mode (while sampling, while a slider moves): 3×3 kernel. **Final mode** (render done, saved images, batch,
  elements): 5×5 B3-spline kernel. Defaults σl 4, σn 128, σz 0.005 (relative), firefly k 3
  (`denoiseSigmaL/N/Z`, `denoiseFirefly`).
- Buffers: `A`, `B` (vec4f; the packed half-float ping-pong reuses them), `G` (16 B/px), bloom chain (≈ 5 B/px).

**Metering** (`stats_main`, one workgroup, 128×128 grid on the *denoised* image, so it is stable early):
centre-weighted log₂-luminance histogram (128 bins, ¼ EV) → trimmed mean between the 10th and 90th percentile
(ignores noise specks, black voids, windows and lamps) → exposure = key 0.18 / that, smoothed in the log domain
while samples accumulate (jumps at once after a camera, LightMix or look change). Auto white balance: geometric
mean of image ÷ albedo over surfaces = the scene's illuminant colour, independent of wall colours; applied at 80 %
strength (keeps some warmth). Also the depth range for the depth element. Result in `expo` (16 floats).

**Look** (`fs_main`, uniforms `DisplayU` 256 B): exposure = `exposure` × 2^`ev` × auto; white balance = 3×3 matrix
from Kelvin (Planckian locus fit of Kim et al. → von Kries in CAT02 cone space; 6500 K = identity; lower K =
cooler image, like a camera) and/or auto; glare = energy-conserving: bright energy (soft knee 0.9–4 in exposed
units) is moved into a 5-level half-res mip chain (4×4 tent down, 3×3 tent up, levels mixed 0.62 → heavy-tailed
PSF), amount 0.12 × `glare`; contrast on luminance around 0.18; highlight compression = soft shoulder above 1;
saturation; tone map AgX (default) / ACES / Neutral; natural vignetting cos⁴θ × `vignette`; ±1 LSB triangular
dither. Look presets (`js/render/look.js` `LOOKS`): Natural (default: AgX, glare 0.25, vignette 0.25), Bright &
airy, Warm & cosy (7600 K), Crisp contrast (ACES).

**LightMix** (`js/render/ui.js` in the Render inspector): one row per group present (`slots`) with on/off,
intensity 0–5× (log slider, middle = 1×: `(16^t − 1)/3`), colour temperature (2000–12000 K, 6500 = neutral) and a
colour picker; moods Reset, Daylight only, Evening (sky 6 % and cool, sun off, lamps 1.5×), All lights. A moving
slider uses the fast denoiser, the final one follows 450 ms after the last change. Saved with the project in
`model.room.render = { mix, look, camera: { dof, focus } }` (written on every change, loaded on render start), so
save, batch and snapshot use it.

**Render elements** (`renderElements()`, "Export render elements" button): beauty (denoised), noisy, albedo,
normal, depth (linear over the room’s depth range, near = white) and each light group alone (weight 1, untinted, denoised), all with the
beauty's exposure and look; downloaded as PNGs.

**GPU safety / scheduling:** `displayPlan(opts, maxCost)` turns a present into small steps (each kernel pass cut
into row bands, `DenoiseU.y0`); `runDisplay` submits them in chunks of ≤ `DISPLAY_CHUNK` (24 M pixel-taps,
≈ 25–40 ms on the UHD 630) and waits for the GPU between chunks, so no submit runs long and tracing interleaves.
Display jobs are serialised (they share A/B/G and the uniforms) and abort when the targets are reallocated;
`present()` keeps at most one job queued. `encodeDisplay(enc, view, pipe, opts)` (one encoder) remains for small
images. Presents are rate-limited by the core loop (30 ms while < 2 spp, 150 ms < 16 spp, then 400 ms).

## Host API (`engine.js`)

```js
ProfinRenderer.supported()            // → Promise<boolean> (WebGPU adapter + required limits)
const r = new ProfinRenderer();
await r.init(canvas);                 // WebGPU canvas overlaid on the viewer
await r.setScene(compileScene(threeScene, opts));
r.setSize(width, height);             // render resolution (= canvas backing size); resets
r.setCamera({ position, quaternion, fov, aspect, focusDistance, aperture, shift });   // shift = [x, y] lens shift
r.setSettings({ quality, maxBounces, clamp, denoise, adaptive, exposure, tonemap, ... });
r.setLightMix([{ on, intensity, tint: [r, g, b] } × 8], { interactive });   // instant, display-only
r.setDisplay({ ev, autoExposure, whiteBalance, tonemap, contrast, saturation, highlights, glare, vignette }, { interactive });
r.start(); r.stop(); r.reset();
r.on('progress' | 'done' | 'status', fn);
await r.snapshot({ width, height })   // → PNG data URL at output size
await r.renderElements()              // → { beauty, noisy, albedo, normal, depth, groups[] } PNG data URLs
r.dispose();
```
Details: `position` in metres, `quaternion` [x, y, z, w] or {x, y, z, w}, `fov` vertical degrees, `aperture` = lens
diameter in metres, `focusDistance` metres along the ray; the aspect always follows `setSize`. `shift` = lens shift [x, y] in frame widths / heights (default [0, 0] = centred; two-point perspective: a level camera with a vertical shift). It is `FrameU.lens_shift` (bytes 176–183; FrameU is 192 bytes) and offsets the film-plane coordinates in the integrator's camera ray (`+ 2 × shift`), exactly like three.js `setViewOffset` in the viewer (`Viewer.setLensShift` / `levelCamera`), so the viewport and the render frame identically. Settings:
`quality`, `samples` (overrides the quality's target), `maxBounces`, `clamp` (indirect, default 30), `denoise`,
`denoiseSigmaL/N/Z`, `exposure` (multiplier), `autoExposure` (default true), `key`, `tonemap`
('agx' | 'aces' | 'neutral' | 'linear'), `saturation`, `whiteBalance` (Kelvin number, 'auto', 3×3 rows, or legacy
[r, g, b] multipliers), `ev`, `contrast`, `highlights`, `glare`, `vignette` (display-only; missing = off),
`denoiseFirefly`, `budgetMs` (25), `rrDepth`,
`textureSize`. Events: `progress { samples, target, seconds, msPerPass }`, `done { samples, seconds }`,
`status { text }`. Also: `r.whenDone()`, `r.benchmark(passes)`, `r.readPixels(opts)` → ImageData, `r.slots`,
`r.stats` (shader compile, BVH, triangle and memory figures). `snapshot` at the current render size is instant;
another size is rendered offscreen to the samples reached so far (≥ 16) and the view restored.
`renderElements().groups` = `[{ group, image }]` for the slots present. `r.readPixels(opts)` / `encodeDisplay` options:
`mode` (0 beauty, 1 albedo, 2 normal, 3 depth), `slot`, `denoise`, `final` (readPixels defaults to the final
denoiser), `lock` (keep the current metering).

`js/view/render.js` (`RenderStudio`) picks the engine: PROFIN Render when supported, otherwise the classic
WebGL path tracer. Everything the Render inspector already offers keeps working with both.
The inspector has an **Engine** choice (PROFIN Render / Classic; `settings.engine`). PROFIN Render draws into its
own canvas overlaid on the viewer canvas (pointer-events: none, so orbit and click-to-focus still reach the viewer);
`RenderStudio.snapshot()` returns a Promise for both engines. For the LightMix UI: `RenderStudio.setLightMix(list,
{ interactive })` (by group index; entries `{ on, intensity, kelvin, color }` or the engine form with `tint`),
`RenderStudio.lightGroups()` (groups present), `setLook(patch)`, `applyLookPreset(key)`, `renderElements()`;
`mix` / `look` are kept in `model.room.render` (`persistRender` / `restoreRender`). If PROFIN Render fails to start, the studio
falls back to the classic engine.

## Where the next phases plug in

- **Materials:** `compile-materials.js` — keep `createMaterialCompiler({ scale })` → `add(material, lightGroup)` /
  `finish()`; fill rows 2–4 (clearcoat, sheen, anisotropy, roughnessTex). `bsdf.wgsl` — `Material`/`load_material`,
  `make_surface` (texture lookups, normal mapping), `lobe_probs`, `bsdf_eval`, `bsdf_pdf`, `bsdf_sample`,
  `has_smooth_lobes` (is NEE useful here), `shadow_transmittance` (what shadow rays pass). The integrator only calls
  these.
- **Lighting:** done in phase L — see "Lighting (phase L)" above. Entry points: `compileLights` (records, env,
  selection), `lights.wgsl` (`select_light`, `sample_nee`, `light_emit`, `env_light_pdf`), `sky.js`, `ies.js`,
  `RenderStudio.buildLights()` + `LIGHTING` / `LAMPS` / `BEAMS` in `js/view/render.js`.
- **Denoise / LightMix:** `denoise.wgsl` + `ProfinRenderer.encodeDisplay()` (pass order and bind groups),
  `display.wgsl` (`combine_main`, `stats_main`, `bloom_*`, `fs_main`), `ProfinRenderer.initDisplay()` /
  `allocateDisplay()` (pipelines, layouts, buffers), `writeDisplay()` (uniform layout), `setLightMix`, `setDisplay`,
  `renderElements`; look tables and colour science in `look.js`, panel in `ui.js`. Adaptive sampling is done (phase S, `adapt_main` + `fstate`).

## Status

Measured in the Browser pane (Chrome 152, WebGPU adapter "intel gen-9" = Intel UHD 630) on the wizard kitchen
(`app.generate({ layout: 'L', width: 4000, depth: 3200 })`), camera inside the room at eye height looking at the
sink run, "Sunny day" preset, Good quality (5 bounces), denoiser on. GPU times are wall times of whole passes with
nothing else drawing on the GPU (the classic engine was several times slower per sample on the same view, and its
shaders took ≈ 170 s to compile there).

| Phase | Item | Result |
|---|---|---|
| core | Shader compile | integrator pipeline ≈ 3.2 s cold, < 0.1 s when Chrome's shader cache hits; all pipelines at start-up ≈ 3–3.5 s |
| core | Scene | 105 324 triangles (inside, ceiling on), 420 meshes, 57 material records, 16 texture layers |
| core | BVH build (binned SAH, 12 bins, leaves ≤ 4) | 0.3–0.5 s warm, 0.8–1.3 s first time in a page (cold JIT); ≈ 62 k nodes, depth 24; whole compile 0.5–0.9 s warm |
| core | ms per sample pass, 1280×720 | ≈ 420–490 ms interior (primary rays only ≈ 40 ms) |
| core | ms per sample pass, 1920×1080 | ≈ 1 000–1 150 ms interior |
| core | Visually clean preview 1280×720 | ≈ 32 spp ≈ 15 s (denoised; 16 spp / 7.5 s already usable, fine grain left on walls) |
| core | GPU memory | targets 152 B/px + 16 B/px per LightMix slot (1080p, 4 slots ≈ 285 MB); scene ≈ 19 MB; textures ≈ 89 MB (16 × 1024²) |
| core | Brightness vs classic | same view, exposure 1, ACES, auto exposure off: mean sRGB 25 / 23 / 23 vs classic 33 / 28 / 26 (classic noisier); default auto exposure (AgX) brightens this window-lit interior ≈ 5× |
| core | Checked | no NaN/Inf (guarded per contribution); glass (window, glass doors), metal handles, LED strips, downlights, pendant, sun through the window (NEE through glass), DOF, LightMix per group, batch render, fixed 1920×1080 output + instant save, hidden-page sampling |
| L | Daylight interior through a window, 1280×720 (Sunny day, camera at the table facing the window wall) | before: 3 spp at 10 s grainy, 29 spp at 40 s still blotchy on the walls (GPU shared, ≈ 1.2 s/pass). After (portals + env CDF + power selection): 11 spp at 10 s already clean apart from soft smudges, **visually clean ≈ 26 spp ≈ 20 s**, 57 spp at 40 s clean (≈ 0.7 s/pass, GPU alone). Per-pass cost unchanged within noise |
| L | HDRI with a sun (HDRI clear sky, 90 klx) | before: blotchy at 27 spp / 20 s; after: clean at 29 spp / 20 s, no fireflies |
| L | Evening (lights on), 9 downlights (45° IES, 550 lm, 3000 K) + linear pendant + blue-hour sky | clean at 45 spp / 25 s; warm interior, twilight glow in the window, LightMix groups 0/2/4 present |
| L | LED strips vs daylight / downlights (L kitchen with wall units, 6 strips at 1000 lm/m) | LED line and lit splashback clearly visible in Sunny day (12 spp / 16 s) and balanced with the 9 downlights in Evening (19 spp); 17 lights + 2 portals, each strip ≈ 1.4 % selection, portals 15 % each, sun 40 % |
| L | Light selection (Sunny day) | portal 0.34, pendant 0.07, sun 0.46, env map 0.14; evening: 9 × 0.086 downlights, pendant 0.20, portal 0.016, env 0.014 |
| L | Sky compile | 512×256 sky map + CDF ≈ 200 ms on a change of sun/haze/clouds (cached per parameters; env texture not re-uploaded otherwise) |
| D | Denoiser quality, 1280×720 "Golden hour" interior (sun patch through the window, very noisy input) | 8 spp: walls smooth, faint low-frequency smudges; **16 spp: clean walls and fronts**, wood grain, hob print and handle edges sharp, slight "smoke" left in the sun-bounce area; 64 spp: clean, matches the noisy 64 spp image in tone. DOF (25 mm aperture) at 16 spp: defocused foreground clean |
| D | Denoised present cost (GPU alone, includes ≈ 3 ms wait per chunk) | 720p: plain 19 ms, fast 101 ms, final 185 ms; 1080p: fast 217 ms, final 394 ms. Largest single submit: 19 ms at 720p, 38 ms at 1080p (final split into 40 chunks) |
| D | LightMix / look change (render done, final denoiser) | 200–250 ms per change at 720p (sun off, lamps ×3, reset); while a slider moves (fast denoiser) ≈ 140 ms; final follows 450 ms after the last move |
| D | Render elements, 720p | 9 PNGs (beauty, noisy, albedo, normal, depth, 4 groups) in 1.8 s |
| D | Checked | look presets Natural / Bright & airy / Warm & cosy / Crisp contrast; mood "sun off"; LightMix panel rows = slots (4), mix saved to `model.room.render`; no NaN/black pixels seen |
| S | Where the time goes (1280×720 interior, Good, GPU timestamps, GPU alone) | ≈ 550 ms per sample pass (L/M features included; the core-phase 420–490 ms was before them); traversal ≈ 80 % (measured by tracing every ray twice); 6.6 rays per pixel per pass, 19 node visits and 3.4 triangle tests per ray. Not bandwidth-bound: ≈ 260 M node visits/s (the core note's 700 M was an overestimate) |
| S | Tried, measured, not kept | 4-wide quantised BVH (64 B nodes): 10 node visits/ray instead of 19, but 495 vs 478 ms per pass in the megakernel (no win). Private-array traversal stack: −29 % in a lean trace-only kernel, ±0 in the megakernel (BVH4) and 2× slower with the binary tree. Path regeneration (2 pixels per invocation): 575 vs 553 ms. Russian roulette from bounce 1: −22 % time per pass but +10 % error at equal spp (no net gain). 16×4 / 8×4 / 16×8 workgroups: within noise |
| S | Kept: dispatch budget 40 ms | 720p live loop 589 → 556 ms per pass (−5.6 %); every submit ≤ 120 ms by construction (largest seen: 41 ms at 720p, 128 ms once at start-up, ≤ 44 ms for a 1080p snapshot incl. readback) |
| S | Adaptive sampling (Good: tile error 0.3, min 16 spp) | 720p: 36 spp at 20 s with 71 % of tiles still sampling, 96 spp at 40 s (48 %), 181 spp at 60 s (29 %); throughput per pass rises as tiles stop; no tile seams in the denoised image; no NaN |
| S | Time to clean, 1280×720 interior (Good, denoised, GPU alone) | visually clean from ≈ 32 spp ≈ **18–20 s** (16 spp ≈ 10 s usable, blotches on the far wall). The 15 s target is not reached yet |
| S | Final 1920×1080 | ≈ 1.33 s per pass in the live loop → **≈ 90 spp in 2 min** without adaptive sampling; with it the converged tiles stop, so the hard tiles get more |
| S | Cut-away walls | crossing a wall: `tick` 0.2–0.5 ms, no recompile (was a 0.5–1 s BVH rebuild); images from outside (wall + ceiling hidden, mask 3) and inside (mask 0) checked |
| S | Device loss / damaged scene | `lost` event → classic engine (checked by simulating the event); `whenDone()` rejects instead of hanging |
| M | White furnace (uniform 0.5 sky, sphere, 256 spp, own trace dispatches) | sphere / sky: Lambert 0.9995, diffuse + GGX r 0.5 0.9991, rough diffuse (paint) 0.9995, rough metal r 0.6 0.9994 / r 1.0 0.9996, brushed metal (aniso 0.8) 0.9998, rough dielectric r 0.8 0.9990, clearcoat r 0.1 over r 0.5 0.999, clearcoat r 0.5 over r 0.8 0.9999, fabric (sheen) 0.9994; rough solid glass r 0.3 0.971 (no multiple-scattering compensation on transmission); 0 NaN. CPU port of the BSDF: all opaque cases 1.000 ± 0.001 per μo, anisotropic ± 3 % |
| M | Speed cost, 1280×720 interior, trace only (64-row strips, same page state, A/B by swapping bsdf.wgsl) | old BSDF 430–440 ms, new 492–496 ms with presets (+14 %), 475–484 ms on the same scene without presets (+10 %: code); the rest is the coats/rough-diffuse lobes the presets add. Earlier tree (17:06): 354 → 394 ms (+11 %). Shared GPU, other tabs possibly active |
| M | Close-ups checked (640×360, 64–128 spp, accumulation read back, no denoiser) | oak veneer under satin coat vs gloss lacquer fronts, brushed-steel bar handles (as dark as the old BSDF in that light: they mirror a dim room), quartz worktop with window highlight, clear vs frosted wall-unit doors (frosted: blurred, lit interior), parquet; 0 NaN |
| M | Shader compile | integrator pipeline ≈ 5.5–11 s cold in the shared tree (was 3–4 s before phase M + the other phases) |

Known limits after the core phase:
- *(phase S)* Traversal is ≈ 80 % of a pass but latency/ALU-bound, not bandwidth-bound (≈ 260 M node visits/s);
  wide/quantised nodes did not help in the megakernel (see Status S). A 1080p final is ≈ 1.3 s per sample (≈ 90 spp in
  2 min). Next candidates: a lean trace-only kernel (−29 % per ray measured standalone) inside a wavefront split.
- ~~Interiors lit through windows are noisy until portals/env importance sampling land (lighting phase); HDRIs with a
  visible sun give fireflies for the same reason (the CDF buffers are already built and bound).~~ Done in phase L.
- ~~The denoiser is a basic à-trous filter; DOF edges and glass reflections stay grainy.~~ Phase D: variance-guided
  filter with DOF/confidence-aware stops (see Display pipeline). Left: glossy reflections are filtered together
  with the diffuse light (no separate specular buffer), so mirror-like reflections soften; low-frequency "smoke"
  in sun-bounce areas below ~16 spp. A diffuse/specular split of the beauty in the integrator would fix both.
- ~~Downlights inherit the classic studio's intensities (very bright next to the LED strips; use LightMix).~~ Phase L:
  lumens / lm/m / IES (see Lighting).
- ~~Clearcoat, sheen, anisotropy and roughness textures are carried in the records but not evaluated.~~ Done in
  phase M (see Materials).
