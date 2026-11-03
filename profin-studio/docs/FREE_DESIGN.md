# PROFIN Studio — "free design" data contracts

One section per team. Re-read before editing; edit only your own section.

## Team I

Import of 3D models and floor plans. Code: `js/modules/model-import.js` (asset store helpers, model kind, loaders,
OBJ export, My models), `js/modules/plan-import.js` (DXF/PDF/image underlay, calibrate, walls from plan).

### I1. Project asset store (`model.assets`, `js/core/model.js`)

`model.assets: Map<id, asset>` holds large data (meshes, plan drawings, plan images). It is **not** in undo
snapshots. `model.toJSON()` writes `assets: { id: asset }` for every asset a definition uses through
`def.spec.asset` (nothing when there are none, so old files are unchanged); `model.load()` reads it back.
`toJSON({ assets: false })` leaves them out: the localStorage autosave (`main.js`) uses that, and
model-import.js keeps the assets in IndexedDB (`profin-assets` / `assets`) and restores them on start.
Other teams may store their own large data the same way: `putAsset(model, { id, type, … })` from
model-import.js and reference it as `def.spec.asset`. Assets are immutable: a changed mesh is a new asset.

### I2. `def.kind === 'model'` (imported mesh; one definition per model, copies share it)

```
spec: { asset, src: 'oven.glb', fmt: 'glb'|'gltf'|'obj'|'dae'|'stl'|'fbx',
        unit: 'mm'|'cm'|'m'|'in'|'ft',   // file units
        up: 'y'|'z',                      // file up axis; 'y' is turned to Z-up
        k: 1, ks?: [kx, ky, kz],          // uniform size factor (inspector) and per-axis scale (team T hook)
        mirror?: true,                    // mirrored about local X (team T hook)
        box: [x0,y0,z0,x1,y1,z1],         // file-coordinate bounds of the mesh
        look: 'profin'|'original', tag, place: 'floor'|'surface'|'wall', tris, simplified?,
        parts: [{ name, mat, auto, own?, box }] }   // one per source material; mat = PROFIN material key or '#hex'
```
Local frame like every PROFIN item: bbox `min = [0,0,0]`, `max = size` (mm), front towards −Y.
`modelFrame(spec) → { s: [sx,sy,sz], off, size }` (exported) converts file coordinates to local mm.
Prims: `{ t: 'mesh', asset, part, mat, orig, s, off, up, role: 'Model', code: 'M<n>' }` per part (drawn by a
wrapper on `viewer.primObject`, chained with other teams' wrappers) plus `{ t: 'box', proxy: true }` outline
boxes, which the viewer skips but drawings/elevations show. Paint: a click paints the part, Alt+click the model.
`parts: []` (no cut list); `hardware: [{ code: 'MODEL', name, qty: 1 }]`. Team T hooks `scale`/`mirror` exist.
Mesh asset: `{ id, type: 'mesh', name, hash, tris, box, created, thumb?, parts: [{ name, pos, nor, uv, idx
(base64 Float32/Uint16|Uint32), i32, tris, box, color, rough, metal, opacity, transmission?, emissive?, ds?,
map? (data URL), flipY?, mapXf? }] }` in file coordinates.

### I3. `def.kind === 'underlay'` (floor plan under the model)

```
spec: { asset, scale: 1, opacity: 0.85, off: ['LAYER', …], w, h }   // w × h in mm at scale 1
```
Local frame: the drawing's top-left corner at the origin, x right, y up (so it spans `y ∈ [−h, 0]`), z 2–3 mm.
Move/rotate with the instance; `scale` from Calibrate. Objects carry `userData.helper` (not rendered by PROFIN
Render, not exported to GLB) and are not pickable in the viewport (select it in the Outliner).
Plan asset: `{ type: 'plan', unitMM, unitGuessed, bounds, layers: [{ name, color, on, n, segs (base64
Float32 x1,y1,x2,y2 mm) }], arcs: [[cx,cy,r,x0,y0,x1,y1]], win (base64 window segments) }`;
image asset: `{ type: 'image', data (JPEG data URL), px: [w,h], w, h, bounds }`.
Pure helpers (Node-safe, exported): `parseDXF(text)`, `parsePDF(arrayBuffer)`, `wallsFromTrace(pts, closed,
segs, t)` → `[{ a, b, t }]` in the `room.js` wall convention, `openingsFromPlan(walls, arcs, winSegs)`.

## Team S

Shaped boards (`kind: 'panel'` with an outline) and swept profiles (`kind: 'profile'`, "Follow Me").
Code: `js/modules/shape-editor.js` (geometry helpers, 2D editor, shaped-board build), `js/modules/profiles.js`
(profile library, sweep, path from units). All new fields are optional; a panel without `spec.outline` builds
exactly as before.

### S1. Loop format (outlines, holes, custom profiles)

`Loop = [[x, y, b], …]` — a **closed** polyline in mm, vertex `i` → vertex `(i + 1) % n` is segment `i`.
`b` is the DXF bulge of that segment, `tan(θ / 4)` of its arc angle θ: `0` / missing = straight, `> 0` = arc
turning counter-clockwise, `< 0` = clockwise; `|b| = 1` is a half circle. A full circle is two vertices with
`b = 1` each. Outer outlines are stored counter-clockwise, holes clockwise (helpers normalise anyway).
No self-intersections; holes lie inside the outline and don't touch each other.

### S2. Shaped board spec (`def.kind === 'panel'`)

| Field | Meaning |
|---|---|
| `spec.outline?: Loop` | Outer outline in **board-face mm**, origin at the board's min corner (see frame below). |
| `spec.holes?: Loop[]` | Through cut-outs (pipe cut-outs, cable holes, grips…), same frame. |
| `spec.outlineAxis?: 'x'\|'y'\|'z'` | Thickness axis. Default: the thinnest of `w`/`d`/`h` when the outline was made. |
| `spec.outlineSize?: [U, V]` | Face size the loops were drawn for. If `w/d/h` later differ (inspector, typed size), the build scales the loops by `(U'/U, V'/V)`. |
| `spec.edgeProfiles?: (null\|'square'\|'r2'\|'r3'\|'chamfer'\|'jhandle')[]` | Per outline segment; `null` = square. For CNC/drawings (J-handle also shows as a groove in 3D). |
| `spec.edgeBand?: (null\|'-'\|edgeType)[]` | Per outline segment banding; `null` = `spec.edge`, `'-'` = none. Holes are never banded. |

Face frame (u, v) and thickness T by `outlineAxis`:

| axis | u | v | T | typical board |
|---|---|---|---|---|
| `'z'` | X, 0..w | Y, 0..d (v = 0 is the front) | h | shelf, desk top (seen from above) |
| `'y'` | X, 0..w | Z, 0..h | d | front-facing panel (seen from the front) |
| `'x'` | Y, 0..d (u = 0 is the front) | Z, 0..h | w | upright side (seen from the right) |

The board occupies `[0, T]` along its thickness axis, exactly like the plain box board.

### S3. Part row of a shaped board (`buildDef(def).parts[0]`)

Same row as a plain board (`L`, `W`, `T` = **bounding** size, `mat`, `qty`), plus:

- `shaped: true`, and the name ends with ` · shaped`;
- `shape: { axis, U, V, T, lAxis: 'u'|'v', outline, holes, edgeProfiles, edgeBand }` — the **effective** loops
  (already scaled to the current size) in the S2 face frame; `lAxis` says which face axis is the part's `L`;
- `edgeLen: { [edgeType]: mm }` — banding length **per piece** along the real outline, by edge type. Consumers
  that total banding must use this instead of `L1/L2/W1/W2` when present (`js/ui/reports.js` does);
- `edges` stays `{ L1, L2, W1, W2 }` for display only (`L1 = '<type> outline'`, others `'-'`), plus a `shape`
  hash key so differently shaped boards with the same bounding size are listed on separate rows.

Helpers (pure, Node-safe) exported from `js/modules/shape-editor.js`:
`tessellate(loop, tol = 0.1) → [[x, y]…]`, `loopLength(loop)`, `segLength(a, b)`, `loopArea(loop)`,
`panelShape(spec) → shape | null` (the `parts[0].shape` object above), `arcCenter(a, b, bulge)`.

### S4. Profile ("Follow Me") definition (`def.kind === 'profile'`)

```
spec: {
  profile: 'cornice-classic' | … | 'custom',   // library id (profiles.js PROFILE_LIBRARY)
  custom?: Loop,                               // when profile === 'custom': section in (s, t) mm
  paths: [{ pts: [[x, y], …], closed }],       // def-local XY, mm (instance pos is the origin); a run can give several
  z: number,                                   // path height (def-local)
  height?: number,                             // plinth only: section height (fitted to the units' plinth − 3)
  flip?: boolean,                              // mirror the section to the other side of the path
  mat: string,                                 // board or finish code (paintable)
  label?: string,
  follow?: { ids: [instanceId…], edge: 'top'|'bottom', offset: [ds, dz] }  // optional: rebuilt from units
}
```
(`spec.path` + `spec.closed`, a single path, is also read.) With `follow`, the paths are recomputed from the
units after every model op (the first instance of the profile is the reference; no extra undo step — undo
restores units and profile together). Edges against walls or other units at that height are left out.
Section frame: `s` = horizontal offset to the **right** of the path direction (outwards from the units for
paths made from units), `t` = up from `z`. Corners are mitred (bisector plane). Paths are horizontal.
Prims: one `t: 'sweep'` prim per path segment (`role: 'Profile'`, `rings: [ring0, ring1]` 3D points,
`hull3` = all its points, `min/size` = bounds); the viewer draws them through a wrapper on
`viewer.primObject` installed by profiles.js (no viewer.js change).
Parts: one row per segment, `role: 'Profile'`, `linear: true`, `L` = cut length (long point, mm),
`W` × `T` = section size, `mitre: [a0, a1]` degrees, so nesting skips it and reports show metres.

### S5. Drawings hooks (prim fields, optional)

- `p.loops3?: [[x, y, z]…][]` — outer loop then holes of one board face, def-local, tessellated. Elevations
  and the plan draw the real outline when that face looks at the viewer; otherwise the box as before.
- `p.hull3?: [[x, y, z]…]` — points whose projection bounds the prim (used for `sweep` prims).

### S6. Integration notes

- `catalog.js` builds a panel with `spec.outline` through `REGISTRY.shapedPanel(spec)` (set by shape-editor.js).
- Push/Pull on a shaped board only moves the thickness faces (wrapper on `viewer.startPush`); other faces toast.
- Typed sizes / the inspector / structure editor may still change `w/d/h`: the loops are scaled to fit (S2).
- `app.paint` is wrapped so profiles take boards and metal finishes. Report tab id `mouldings` (linear metres);
  `js/ui/reports.js` skips `linear` parts in board area and uses `edgeLen` for banding totals.
- Known gaps: `drawkit.viewShapes` draws prism `pts` in the front view without checking `axis`/`pos`, so
  shop-drawing front views of `axis: 'z'` or rotated prisms (shaped boards, also worktop-pro worktops) are wrong.

## Team T

Mirror / scale (`js/modules/mirror-scale.js`), dimensions, labels and text (`js/modules/annotations.js`), section
planes (`js/modules/sections.js`). No viewer.js or render changes.

### T1. `model.annotations` (saved with the project, in undo snapshots)

Small JSON items, all mm in model axes. Old projects load with `[]`.

```
anchor = { p: [x, y, z], inst?: instanceId, lp?: [x, y, z] }   // lp = instance-local; p = last world position
{ id, type: 'dim',   a: anchor, b: anchor, off: [x, y, z], frame?: instanceId, text?, tag: 'Dimensions' }
{ id, type: 'label', a: anchor, off: [x, y, z], frame?: instanceId, text, tag: 'Dimensions' }   // leader text
{ id, type: 'text',  a: anchor, text, size?, tag: 'Dimensions' }
{ id, type: 'section', name, n: [nx, ny, nz] (unit), d, active }   // plane n·p = d removes the side n points to
```

- `frame`: `off` is in that instance's local axes (rotates with it). Anchors with `inst` follow moves; if the
  instance is deleted the anchor is detached and stays at `p`. At most one section is `active`.
- `scene.section?: id | null` — saved scenes remember their section (set when the scene is saved).
- The tag `'Dimensions'` is appended to `TAGS` at load; hiding it hides all annotations (3D and sheets).
- Helpers: `anchorWorld(model, a)`, `offWorld(model, item)`, `retargetAnchors(model, instId, oldPlacement, mapFn)`
  (call inside the same op after transforming an instance in place).

### T2. Mirror hooks (optional, for other def kinds)

Instances only carry `pos` + `rot` (Z), so mirroring never scales by −1: the *definition* is mirrored about its
own local X plane (or Z for "upside down") and the instance gets a proper rotation.

- `REGISTRY.mirrorSpec[kind](def, 'x'|'z')` or `REGISTRY.defKinds[kind].mirror(def, axis)` → mirrored spec;
  return `def.spec` itself when the item is symmetric (stays shared), `null` when it cannot be mirrored that way,
  `undefined` to use Team T's default.
- Built in: cabinets flip semantically (every `'left'/'right'` value and `*Left/*Right`, `sideL/sideR` key swaps;
  `DOOR-row-k` keys of `frontEdits`/`frontHw`/`overrides` count from the other side; `-L/-R` part codes swap;
  wardrobe `sections` reverse; radius `corners` tl↔tr; zones bottom→top unchanged; a unit whose build is already
  symmetric keeps its definition). Panels: Team S `outline`/`holes`/`edgeProfiles`/`edgeBand` are mirrored in
  the S2 face frame. Worktops: cut-outs, notches, outline, joints. `profile`: path mirrored and reversed.
  Accessories are treated as symmetric. Unknown kinds without a hook: moved but not flipped (with a note). Team I's `model` kind registers its
  own `mirror`/`scale` hooks.

### T3. Scale

- Cabinets / boards / worktops: spec sizes change (board thickness stays unless "Scale board thickness too").
  Groups: `resizeGroupDef` (smart resize). The scaled instance is made unique first.
- Other kinds: `REGISTRY.defKinds[kind].scale(def, [kx, ky, kz]) → new spec` if present; otherwise a wrapper
  definition `{ kind: 'xform', spec: { base: { kind, code, label, spec }, k: [kx, ky, kz] } }` that scales the
  base build's primitives (`box`, `cyl`, `cone`, `sphere`, `torus`, `tube`, `prism`, `sweep`; no matrices, so
  parts/renders see real sizes). Kinds with other prim types and no `scale` hook refuse.

### T4. Sheets

`REGISTRY.sheetAnnotations.plan(model, { P, sc, dim })` and `.elevation(model, { w, L, proj, P, dim })` are called
from `js/ui/drawings.js`; horizontal dimensions print on the plan, dimensions parallel to a wall on its elevation.

## Team J

Joinery and CNC for pieces drawn with the Board tool. Code: `js/production/joints.js` (pure engine),
`js/modules/joinery.js` (joint editor, inspector section, board hook), small additions in `js/production/*`.

### J0. Before this round (audit, 2 Nov)

A Board-tool group (bookcase: 2 sides, top, bottom, 3 shelves, 8 mm back) went through the outputs like this:

| Output | Result |
|---|---|
| Cut list / Summary | Works, but every board is named `Board`/its label, role `Panel`, and **every** board (also the 8 mm back) gets banding on both long edges, never on the ends. No grain choice. |
| Hardware / Quote | Nothing: no dowels, cams, screws or shelf pins. |
| CNC job (DXF, CSV, JSON, G-code, saw lists, labels) | One "unit" **per board** (P1 Board, P2 Board#1, …), each a plain rectangle with **no operations**. G-code: 0 files (nothing to machine). DXF/labels/saw lists: outlines and barcodes only. |
| CNC workspace / simulator / audit | Opens, lists 8 one-panel units, "No machining", audit clean (nothing to check). |
| Shaped boards (team S) | Loose shaped board: drawn as a `prism`, so the CNC skipped it (no panel at all). |

Catalogue cabinets were fine; a group of cabinets is still flattened unit by unit (unchanged).

### J1. What is a piece

A **piece** = a group definition with **≥ 2 direct board children** (`kind: 'panel'`), unless `spec.joinery.off`.
Boards in nested groups belong to that nested group's own piece; non-board children (cabinets, accessories)
are machined as before. In the CNC job a piece is **one unit** (`unit.piece = true`, `kind: 'group'`) whose
panels are coded `B1…Bn` in child order, with part rows/prims in group-local mm. Loose single boards stay one
unit each (a shaped one now gets its outline and holes).

Joints are found from geometry: board A's **edge** meets board B's **face** (A's end plane on B's face ±1 mm,
A's thickness ≥ ½ supported, ≥ 20 mm overlap). Kinds: `butt` (both > 10 mm), `panel` (A ≤ 10 mm: back /
drawer bottom → groove, or rebate when flush with B's edge), `nails` (thick A against a thin back on the
outside), `pins` (adjustable shelf → shelf-pin rows), `touch` (contact, no fixing; still hides the edge).
Roles are given from position (Top, Bottom, FixedShelf / Shelf when adjustable, SideLeft / SideRight /
Divider, Back, Rail, Panel); boards still labelled `Board` are named after their role ("Left side",
"Shelf 2"…). Boards rotated by a non-90° angle get no joints (warning).

### J2. Stored state — `groupDef.spec.joinery` (optional; saved, in undo)

```
joinery?: {
  off?: true,                                 // treat as a plain group (old behaviour)
  type?: 'dowel'|'camdowel'|'confirmat'|'biscuit'|'housing',   // all butt joints of this piece
  joints?: { [jointId]: { type?: JointType, off?: true } },     // per joint; jointId = "<childIdxA>><childIdxB>"
  adjustable?: [childIdx …],                  // horizontal boards that sit on shelf pins
  grain?: { [childIdx]: 'length' | 'width' }, // grain override for nesting (default: as the 3D shows it)
}
```
`JointType` = `dowel | camdowel | cam | confirmat | biscuit | housing | groove | rebate | nails | pins | none`.
childIdx = index in `spec.children`. Changing the type for "all" clears per-joint butt types.

House defaults (this browser, localStorage `profin-joinery`; see `HOUSE_DEFAULTS` in joints.js): default type
`camdowel`, fixed shelves like the other joints or housing, backs in a groove or rebate, first fixing 37 mm
from the joint end then 32 mm steps (System 32), max spacing dowels 128 / confirmat 256 / cams 600 /
biscuits 200 mm, groove depth 8, housing depth 6, adjustable shelf end clearance 1 mm.

### J3. Outputs

- **Machining** (same op format as cabinets, `source: 'PROFIN_JOINERY'`, `joint`, `jointType`, `link`):
  cam = `MINIFIX_CAM`/`MINIFIX_EDGE`/`MINIFIX_PILOT` (link `CN-`), dowel = `DOWEL`/`DOWEL_FACE` (`DW-`),
  confirmat = `CONFIRMAT` edge bore Ø5 + `THROUGH_DRILL` Ø7 from the outside face (`CF-`, roles
  `EDGE_BORE`/`SCREW_HOLE`), biscuit = **new** `BISCUIT` LINE op in A's edge (edge face, x along the edge, y in
  the thickness, `SLOT_4`) + `BISCUIT` face slot in B (`BS-`, roles `EDGE_SLOT`/`FACE_SLOT`), housing = `DADO`,
  groove = `BACK_GROOVE` (with refEdge/rearOffset/endClearance), rebate = `RABBET`, pins = `SYSTEM32`
  front/rear rails (through when both faces), shaped outline = `panel.shape` (outer contour in DXF/G-code),
  holes = **new** `SHAPE_CUTOUT` closed PATH (G-code cuts inside by the tool radius), edge profiles = **new**
  `EDGE_PROFILE` PATH (`FRONT_TOOLPATH` for `jhandle`), all `status: 'VERIFY_CAM'`.
- **Cut sizes**: housings add the housing depth, grooves/rebates add depth − 1 mm, adjustable shelves lose
  1 mm per pin end (part `note` says why). Shaped boards keep their outline size.
- **Edges**: each board's L1/L2/W1/W2 is banded (`spec.edge`) only when it is visible: not an edge in a
  joint/contact, not the rear edge in front of a back panel, never on boards ≤ 10 mm. L1/L2 = long edges at
  the lower/upper coordinate, W1/W2 = short edges. Shaped boards keep team S's edges; their `edgeLen` loses
  the straight outline segments that sit in a joint.
- **Hardware** (codes): `DW-8X35`, `CN-CAM15`, `CN-CONF7` + `CN-CAP7`, `CN-BISC20`, `CN-SCREW35`, `SP-PIN`.
- **Grain**: part `grain: 'length'|'width'` for grain materials (nesting locks rotation).

### J4. Hooks other code can rely on

- `REGISTRY.boardHook(def, lookup, buildDef)` (set by joinery.js, called first in `catalog.buildDef` for
  `kind: 'panel'`): a board inside a piece returns its plain build with the piece's part row (cut size, name,
  role, edges, grain) and — on one board per piece — the piece's joint hardware. Reports, quote and nesting
  therefore need no change. Returns null outside pieces (plain board, old behaviour).
- `joints.js`: `pieceModel(groupDef, lookup, buildDef)` → `{ boards, joints, parts, hardware, stats }`,
  `machinePiece(pm)`, `spacing(span, opts)`, `HOUSE_DEFAULTS`, `JOINT_TYPES`.
- `window.PROFIN_JOINERY` (browser): `open(app, instId?)`, `close()`, `model(groupDefId)`, `house()`.
