ARMENDI CABINET STUDIO PRO v5.6.48

WARDROBE INDUSTRIAL EDITOR V2
- Editor reads the real selected wardrobe/cabinet interior before editing.
- Existing vertical dividers and shelves appear in the CAD preview.
- Mouse selection + drag editing for divider X and shelf Z, plus numeric X/Z/W/H/D/thickness.
- Add divider, shelf, shelf series, drawer block, clothing rod.
- Industrial 32 mm snap option, front setback, back clearance, side clearance.
- APPLY writes geometry once at the end; HTML/SVG editing does not rebuild SketchUp on every mouse move.
- Existing carcass sides, bottom, top, back and fronts are protected; only detected interior dividers/shelves migrate to the editor-managed interior.
- Original ambiguous hardware/reference geometry is not erased.

SAFE PERFORMANCE ENGINE
- Coalesces duplicate SketchUp SelectionObserver events while keeping the original quick-editor behavior.
- Coalesces heavy refreshData serialization after component placement.
- Caches Component Finder path-to-loaded-definition lookup (same behavior, avoids rescanning model definitions on every placement).
- Does not cache/reuse cabinet definitions, avoiding cross-instance editing damage.

Base system: v5.6.46 panel-safe build with GOLA/column logic preserved.
