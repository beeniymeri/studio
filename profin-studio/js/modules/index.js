// Feature modules. Each import registers itself in js/core/registry.js.
// Add one line per module.
//
// Modules load one at a time, in this order (it sets the order of categories, menus and
// inspector sections). A module that fails to load or throws is skipped and reported, so one
// broken module never stops the app from starting.
import { REGISTRY } from '../core/registry.js';

const MODULES = [
  './nesting.js',
  './library-tools.js',
  './material-manager.js',
  './material-roles.js',
  './structure-editor.js',
  './quick-edit.js',
  './room-templates.js',
  './wardrobe.js',
  './stairs.js',
  './corners.js',
  './catalog-series.js',
  './classic-series.js',
  './front-styles.js',
  './production.js',
  './floors.js',
  './decor.js',
  './radius.js',
  './worktop-pro.js',
  './project.js',
  './exploded.js',
  './shop-drawings.js',
  './suite.js',
  './offer-import.js',
  './legacy-import.js',
  './sinks.js',
  './nest-manual.js',
  './drawer-editor.js',
  './door-tools.js',
  './column-editor.js',
  './cabinet-tools.js',
  './wardrobe-masters.js',
  './wardrobe-editor.js',
  './stair-run.js',
  './arrange.js',
  './arc-detect.js',
  './openings.js',
  './shape-editor.js',
  './profiles.js',
  './annotations.js',
  './mirror-scale.js',
  './sections.js',
  './joinery.js',
  './model-import.js',
  './product-models.js',
  './plan-import.js',
  './swatch.js',
  './photographer.js',
  './light-recipes.js',
  './presentation.js',
  './staging.js',
  './photo-props.js',
  './runs.js',
  './appliance-rules.js',
  './scan-phone.js',
  './panorama.js',
  './ar.js',
  './portal.js',
  './shopfloor.js',
  './assembly-booklet.js',
  './collab.js',
  './plugins.js',
  './performance.js',
  './live-light.js',
  './render-farm.js',
  './suppliers.js',
  './survey.js',
  './marketplace.js',
  './assistant.js',
  './a11y.js',
  './telemetry.js',
  './help.js',
  './academy.js',
  './compliance.js',
  './families.js',
  './scene-vis.js',
  './unit-builder.js',
  './bulkheads.js',
  './services.js',
  './standards-ui.js',
];

const failed = [], status = [];
for (const path of MODULES) {
  const name = path.slice(2, -3), m0 = REGISTRY.menu.length;
  try {
    await import(path);
    status.push({ name, ok: true });
    for (const m of REGISTRY.menu.slice(m0)) m.module ||= name; // which module added which tool (launcher)
  } catch (e) {
    failed.push(name);
    status.push({ name, ok: false, error: String(e?.message || e) });
    console.error(`Module ${path} failed to load and was skipped:`, e);
  }
}
REGISTRY.failedModules = failed;
REGISTRY.moduleStatus = status;
if (failed.length) REGISTRY.onStart.push((app) => app.toast?.(`Some features could not be loaded: ${failed.join(', ')}. The rest of PROFIN works normally.`));
