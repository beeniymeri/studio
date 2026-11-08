// Photoreal render studio: progressive path tracing of the live scene.
// Two engines: PROFIN Render (our WebGPU path tracer, js/render/) when the browser supports it, otherwise the
// classic WebGL path tracer (three-gpu-pathtracer). Feature set: global illumination, soft shadows, glossy
// reflections, glass, area lights, spot downlights, HDRI image-based lighting, depth of field, denoiser,
// fixed output resolutions, batch rendering of saved scenes, and (PROFIN Render) live light mixing.

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { loadHDRI, HDRIS, texturesReady } from '../core/textures.js';
import { photoReady } from '../render/photo-materials.js';
import { sunPosition, dayOfYear } from '../render/sky.js';
import { vrayEnvironment, hdriIntensity, physicalLight, meterExposure } from '../render/vray-sky.js';
import { VrayDenoiser, aiDenoiseSupported } from '../render/vray-denoise.js';
import { renderDetail } from './batching.js';
import { REGISTRY } from '../core/registry.js';
import { defaultMix, defaultLook, mixToEngine, lookToSettings, applyLookPreset } from '../render/look.js';

export const QUALITY = {
  // scale = path-traced resolution relative to the output (integrated GPUs need the lower ones)
  draft: { label: 'Draft', samples: 48, bounces: 3, scale: 0.5 },
  good: { label: 'Good', samples: 200, bounces: 5, scale: 0.75 },
  high: { label: 'High', samples: 600, bounces: 7, scale: 1 },
  ultra: { label: 'Final', samples: 1500, bounces: 10, scale: 1 },
  live: { label: 'Live', samples: 256, bounces: 3, scale: 0.25, hidden: true }, // Live light (roadmap item 9)
};

// Lighting presets. `sky` = the viewer's sky preset (classic engine); PROFIN Render builds a physical sun and sky
// (js/render/sky.js) from sunEl / turbidity / overcast, or scales the HDRI / studio map to `lux` (horizontal lx).
// `sunEl` is the preset's default sun height (fixed when `fixedSun`); `clamp` is PROFIN's indirect firefly clamp in
// render units (1 = 10 000 lx), matched to the preset's light level. Ceiling lights are on when interior > 0.
export const LIGHTING = {
  day: { label: 'Sunny day', sky: 'day', exposure: 1.0, interior: 0, sunEl: 40, turbidity: 2.5, overcast: 0, clamp: 30 },
  overcast: { label: 'Overcast', sky: 'overcast', exposure: 1.0, interior: 0.4, sunEl: 40, turbidity: 3, overcast: 1, clamp: 8 },
  sunset: { label: 'Golden hour', sky: 'sunset', exposure: 1.0, interior: 0.6, sunEl: 6, turbidity: 3.5, overcast: 0, clamp: 8 },
  studio: { label: 'Studio', sky: 'studio', exposure: 0.9, interior: 0, lux: 2500, sunLux: 9000, clamp: 8 },
  night: { label: 'Evening (lights on)', sky: 'night', exposure: 0.9, interior: 1, sunEl: -3.5, fixedSun: true, turbidity: 3, overcast: 0, clamp: 1 },
  dark: { label: 'Night', sky: 'night', exposure: 0.75, interior: 1, sunEl: -20, fixedSun: true, turbidity: 3, overcast: 0, clamp: 1 },
  hdrClear: { label: 'HDRI clear sky', hdri: 'clear', exposure: 1.0, interior: 0, lux: 90000, clamp: 30 },
  hdrCloudy: { label: 'HDRI cloudy', hdri: 'cloudy', exposure: 1.0, interior: 0.2, lux: 30000, clamp: 12 },
  hdrDusk: { label: 'HDRI dusk', hdri: 'dusk', exposure: 1.0, interior: 0.8, lux: 800, clamp: 1 },
  hdrStudio: { label: 'HDRI photo studio', hdri: 'studio', exposure: 1.0, interior: 0, lux: 1500, clamp: 4 },
};

/** Physical defaults of the lights RenderStudio builds (lumens, lm/m, colour temperature). */
export const LAMPS = {
  downlight: { lumens: 550, kelvin: 3000 },
  panel: { lumens: 1400, kelvin: 3000 },
  led: { lmPerM: 1000, kelvin: 3000 },
  pendant: { lumens: 650, kelvin: 2700 },
  pendantLinear: { lmPerM: 1200, kelvin: 3000 },
};
/** Downlight beams (built-in IES profiles in js/render/ies.js). */
export const BEAMS = { narrow: 'Narrow spot (25°)', medium: 'Downlight (45°)', wide: 'Wide flood (70°)', wallwash: 'Wall-washer' };

export const OUTPUT = {
  viewport: { label: 'Viewport' },
  preview: { label: '640×360 (preview)', w: 640, h: 360 },
  hd720: { label: '1280×720 (draft)', w: 1280, h: 720 },
  hd: { label: '1920×1080', w: 1920, h: 1080 },
  qhd: { label: '2560×1440', w: 2560, h: 1440 },
  uhd: { label: '3840×2160 (4K)', w: 3840, h: 2160 },
  square: { label: '2000×2000', w: 2000, h: 2000 },
  portrait: { label: '1440×1800', w: 1440, h: 1800 },
  cube: { label: '1024×1024 (panorama face)', w: 1024, h: 1024 }, // js/modules/panorama.js
};

/** Name of the third engine. "V-Ray" is a Chaos trademark: rename this before the engine ships to customers. */
export const VRAY_ENGINE_LABEL = 'PROFIN VRAY';

export const ENGINES = {
  profin: { label: 'PROFIN Render' },
  classic: { label: 'Classic' },
  // three-gpu-pathtracer with the fixes that matched it to V-Ray 7 (vendor/profin-vray/build.mjs)
  vray: { label: VRAY_ENGINE_LABEL },
};

/** PROFIN VRAY bounce depth per quality (the settings it was validated with: 6 for previews, 12 for finals). */
const VRAY_BOUNCES = { draft: 4, good: 6, high: 10, ultra: 12 };

/** LightMix groups (docs/PROFIN_RENDER.md): the studio tags the lights it builds with these. */
export const LIGHT_GROUP = { sky: 0, sun: 1, ceiling: 2, led: 3, lamps: 4, appliances: 5, emissive: 6 };

/**
 * Display pass with firefly removal + edge-preserving (bilateral) denoise, done after tone mapping so the
 * threshold works on what the eye sees rather than on raw HDR values. Classic engine: built-in ACES with the
 * `exposure` uniform. PROFIN VRAY (`rendererToneMapping`): the renderer's tone mapping and exposure (AgX, metered).
 */
class DenoiseDisplayMaterial extends THREE.ShaderMaterial {
  constructor({ rendererToneMapping = false } = {}) {
    super({
      uniforms: { map: { value: null }, exposure: { value: 1 }, sigma: { value: 2.0 }, threshold: { value: 0.1 }, strength: { value: 1 }, outlier: { value: 0.2 } },
      defines: rendererToneMapping ? { RENDERER_TONE_MAPPING: 1 } : {},
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform sampler2D map; uniform float exposure, sigma, threshold, strength, outlier;
        varying vec2 vUv;
        vec3 aces(vec3 x) { x *= exposure; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        #ifdef RENDERER_TONE_MAPPING
        vec3 tap(vec2 o, vec2 px) { return clamp(toneMapping(texture2D(map, vUv + o * px).rgb), 0.0, 1.0); }
        #else
        vec3 tap(vec2 o, vec2 px) { return aces(texture2D(map, vUv + o * px).rgb); }
        #endif
        float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
        void main() {
          vec2 px = 1.0 / vec2(textureSize(map, 0));
          vec3 c = tap(vec2(0.0), px);
          // outlier rejection: a pixel far brighter (firefly) or darker (unlit speck) than its 8 neighbours takes their mean
          vec3 m = vec3(0.0);
          for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) if (i != 0 || j != 0) m += tap(vec2(float(i), float(j)), px);
          m /= 8.0;
          if (lum(c) > lum(m) * 2.2 + 0.08 || abs(lum(c) - lum(m)) > outlier) c = m;
          // bilateral filter
          vec3 acc = vec3(0.0); float wsum = 0.0;
          for (int i = -3; i <= 3; i++) for (int j = -3; j <= 3; j++) {
            vec2 d = vec2(float(i), float(j));
            vec3 s = tap(d, px);
            if (lum(s) > lum(m) * 2.2 + 0.08) s = m;
            vec3 dc = s - c;
            float w = exp(-dot(d, d) / (2.0 * sigma * sigma)) * exp(-dot(dc, dc) / (2.0 * threshold * threshold));
            acc += s * w; wsum += w;
          }
          gl_FragColor = vec4(mix(c, acc / wsum, strength), 1.0);
          #include <colorspace_fragment>
        }`,
      // with the renderer's tone mapping the material must be tone-mapped so three.js defines toneMapping();
      // it is applied per tap above, not again at the end (no <tonemapping_fragment>)
      depthTest: false, depthWrite: false, toneMapped: rendererToneMapping,
    });
  }
}

/** Shows an HDR image as is (the AI-denoised frame), tone mapped by the renderer. */
class HdrCopyMaterial extends THREE.ShaderMaterial {
  constructor() {
    super({
      uniforms: { map: { value: null } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform sampler2D map; varying vec2 vUv;
        void main() {
          gl_FragColor = vec4(texture2D(map, vUv).rgb, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
      depthTest: false, depthWrite: false, toneMapped: true,
    });
  }
}

export class RenderStudio {
  constructor(viewer) {
    this.v = viewer;
    this.active = false;
    this.engine = null; // 'profin' | 'classic' while active
    this.listeners = new Set();
    this.settings = {
      engine: 'profin',
      quality: 'good', lighting: 'day', exposure: 1, sunAz: 135, sunEl: 38, envRot: 0,
      interior: 0, led: true, pendants: true, ceiling: true, ceilingType: 'spots',
      dof: 0, focus: 0, scale: 1, output: 'viewport', denoise: true,
      straight: true, // two-point perspective: level camera + vertical lens shift (viewer.levelCamera)
    };
    this.profinSupported = null;
    this.checkProfin();
    viewer.on((t) => { if (t === 'resize' && this.active && this.engine === 'profin' && this.pr) this.applyOutput(); });
  }
  on(fn) { this.listeners.add(fn); }
  emit(t, d = {}) { for (const fn of this.listeners) fn(t, d); }

  /** Whether PROFIN Render (WebGPU) can run here; cached. */
  async checkProfin() {
    if (this.profinSupported === null) {
      this.profinSupported = (async () => {
        try { return await (await import('../render/engine.js')).ProfinRenderer.supported(); } catch { return false; }
      })();
      this.profinSupported = await this.profinSupported;
    }
    return this.profinSupported;
  }

  /** Path tracer library for the classic-style engines: 'classic' (CDN) or 'vray' (patched copy in vendor/). */
  async load(kind = 'classic') {
    this.libs = this.libs || {};
    if (!this.libs[kind]) {
      this.emit('status', { text: 'Loading the path tracer…' });
      this.libs[kind] = await import(kind === 'vray' ? '../../vendor/profin-vray/pathtracer.module.js' : 'three-gpu-pathtracer');
    }
    this.lib = this.libs[kind];
    return this.lib;
  }

  /** Start the studio. A second call while one is starting (or running) joins it: two renderers starting at once on
   * one GPU have hung the graphics driver. */
  start(patch = {}) {
    if (this._starting) return this._starting;
    if (this.active) return Promise.resolve();
    this._starting = this.startNow(patch).finally(() => { this._starting = null; });
    return this._starting;
  }
  async startNow(patch) {
    this.v.batcher?.suspend(true); // the path tracers collect plain meshes: every unit draws itself while rendering
    renderDetail(this.v, true); // and imported models at full detail (level of detail, js/view/batching.js)
    Object.assign(this.settings, patch);
    const V = this.v;
    await Promise.all([texturesReady(), photoReady(6000)]); // full-size and photographic textures before they are compiled for the path tracer
    let profin = this.settings.engine === 'profin' && (await this.checkProfin());
    let pr = null;
    if (profin) {
      // PROFIN Render: WebGPU canvas overlaid exactly on the viewer canvas
      try {
        this.emit('status', { text: 'Starting PROFIN Render…' });
        const [R, C] = await Promise.all([import('../render/engine.js'), import('../render/compile.js')]);
        this.C = C;
        const cv = document.createElement('canvas');
        cv.className = 'profin-render-canvas';
        cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;display:block;';
        V.container.appendChild(cv);
        this.canvas = cv;
        pr = new R.ProfinRenderer();
        pr.on('status', (d) => this.emit('status', d));
        pr.on('progress', (d) => this.emit('progress', { samples: d.samples, target: d.target, seconds: d.seconds, compiling: false, msPerPass: d.msPerPass, active: d.active, batch: this.batch && { at: this.batch.at + 1, of: this.batch.list.length } }));
        pr.on('done', (d) => { this.emit('done', { samples: d.samples, seconds: d.seconds }); if (this.batch) this.nextInBatch(); });
        pr.on('lost', () => this.profinLost(pr));
        await pr.init(cv);
        this.pr = pr; this.restoreRender(); // the project's LightMix, camera & look
      } catch (err) {
        console.warn('PROFIN Render could not start, using the classic engine:', err);
        try { pr?.dispose(); } catch { /* ignore */ }
        this.canvas?.remove();
        this.canvas = null;
        pr = null;
        profin = false;
      }
    }
    const vray = !profin && this.settings.engine === 'vray';
    const lib = profin ? null : await this.load(vray ? 'vray' : 'classic');
    this.engine = profin ? 'profin' : vray ? 'vray' : 'classic';
    this.pr = pr;
    V.exitEdit();
    V.cancelPlacement();
    V.setTool('select');
    V.gizmo.detach();
    V.gizmo.visible = false;
    V.helpers.visible = false;
    this.wasOrtho = V.camera === V.ortho;
    if (this.wasOrtho) V.setProjection(false);
    this.prev = { bg: V.scene.background, env: V.scene.environment, ratio: V.renderer.getPixelRatio(), exposure: V.renderer.toneMappingExposure, sky: { ...V.sky }, ground: V.ground.visible };
    V.ground.visible = false;
    V.hemi.visible = false;

    // render camera (physical camera with depth of field for the classic engine) takes over from the modelling camera
    const cam = profin ? new THREE.PerspectiveCamera(V.persp.fov, V.persp.aspect, 20, 200000) : new lib.PhysicalCamera(V.persp.fov, V.persp.aspect, 20, 200000);
    cam.position.copy(V.camera.position);
    cam.quaternion.copy(V.camera.quaternion);
    this.cam = cam;
    V.useCamera(cam);
    V.straight = this.settings.straight !== false;
    if (V.straight) V.levelCamera(cam);

    this.lights = new THREE.Group();
    V.scene.add(this.lights);
    if (!V.model.room.walls.length) this.addStudioFloor();

    if (!profin) {
      const pt = (this.pt = new lib.WebGLPathTracer(V.renderer));
      this.tiles = 3;
      pt.tiles.set(this.tiles, this.tiles);
      pt.minSamples = 2;
      pt.renderDelay = 0;
      pt.fadeDuration = 250;
      pt.filterGlossyFactor = 0.5;
      pt.dynamicLowRes = false; // a second low-res tracer would double the shader compile time
      // denoiser pass (edge-preserving smart denoise) applied when drawing the accumulated image
      this.denoiseQuad = new FullScreenQuad(new DenoiseDisplayMaterial());
      const defaultDraw = pt.renderToCanvasCallback;
      pt.renderToCanvasCallback = (target, renderer, quad) => {
        if (this.settings.denoise && pt.samples >= 4) {
          const dm = this.denoiseQuad.material;
          dm.uniforms.map.value = target.texture;
          dm.uniforms.exposure.value = renderer.toneMappingExposure;
          // denoise strongly while the image is young, fade it down as samples converge
          dm.uniforms.strength.value = Math.max(0.35, 1 - pt.samples / 800);
          dm.uniforms.threshold.value = Math.max(0.06, 0.5 / Math.sqrt(pt.samples / 8));
          dm.uniforms.outlier.value = pt.samples < 300 ? 0.12 + pt.samples / 1000 : 2.0;
          const ac = renderer.autoClear;
          renderer.autoClear = false;
          this.denoiseQuad.render(renderer);
          renderer.autoClear = ac;
        } else defaultDraw(target, renderer, quad);
      };
      if (vray) this.useVrayLook(pt, defaultDraw);
    }
    this.active = true;
    await this.applySettings({ rebuildScene: true });
    if (!this.active || (profin && this.engine !== 'profin')) return; // a fallback restart already finished
    V.renderHook = (moving) => this.tick(moving);
    if (profin) this.pr.start();
    this.emit('start');
  }

  /** Output resolution: a fixed size renders off the window size (shown letterboxed). */
  applyOutput() {
    const V = this.v, S = this.settings, o = OUTPUT[S.output] || OUTPUT.viewport;
    if (this.engine === 'profin') {
      // PROFIN Render: fixed outputs render at full size (so saving is instant); the viewport at scale × quality scale
      let w, h;
      const cs = this.canvas.style;
      if (o.w) { w = o.w; h = o.h; cs.objectFit = 'contain'; cs.background = '#111'; }
      else {
        const k = S.scale * (S.live ? this.liveScale || 0.25 : (QUALITY[S.quality] || QUALITY.good).scale);
        w = Math.max(64, V.container.clientWidth * k); h = Math.max(64, V.container.clientHeight * k);
        cs.objectFit = ''; cs.background = '';
      }
      this.pr.setSize(w, h);
      this.cam.aspect = w / h;
      this.cam.updateProjectionMatrix();
      return;
    }
    const canvas = V.renderer.domElement;
    if (o.w) {
      V.fixedSize = { w: o.w, h: o.h };
      V.renderer.setPixelRatio(1);
      V.renderer.setSize(o.w, o.h, false);
      canvas.style.objectFit = 'contain';
      canvas.style.background = '#111';
      this.cam.aspect = o.w / o.h;
    } else {
      V.fixedSize = null;
      canvas.style.objectFit = '';
      canvas.style.background = '';
      V.renderer.setPixelRatio(S.scale);
      V.resize();
      this.cam.aspect = V.container.clientWidth / V.container.clientHeight;
    }
    this.cam.updateProjectionMatrix();
  }

  /** Rebuild the parts of the render scene affected by a settings change. */
  async applySettings({ rebuildScene = false } = {}) {
    const V = this.v, S = this.settings, pt = this.pt;
    const L = LIGHTING[S.lighting] || LIGHTING.day;
    if (L.hdri) {
      this.emit('status', { text: `Loading ${HDRIS[L.hdri].label} HDRI…` });
      const hdr = await loadHDRI(L.hdri);
      if (!this.active) return;
      V.scene.environment = hdr;
      V.scene.background = hdr;
      V.sun.intensity = 0; // the sun is inside the HDRI
    } else {
      V.setSky({ preset: L.sky, az: S.sunAz, el: S.sunEl, intensity: 1 });
      V.scene.background = L.sky === 'studio' ? new THREE.Color('#f2f2f2') : V.scene.environment;
    }
    const rot = (S.envRot * Math.PI) / 180;
    V.scene.environmentRotation.set(0, rot, 0);
    V.scene.backgroundRotation.set(0, rot, 0);
    V.renderer.toneMappingExposure = S.exposure;
    this.applyOutput();
    this.buildLights();
    if (this.engine === 'profin') {
      V.updateCutaway(true);
      this.pr.setSettings({ samples: S.samples || undefined, quality: S.quality, exposure: S.exposure, denoise: S.denoise });
      await this.compileProfin(rebuildScene);
      if (!this.active || this.engine !== 'profin') return; // (fell back to the classic engine)
      this.syncCamera(true);
      return;
    }
    this.cam.bokehSize = S.dof > 0 ? S.dof * 1000 : 0;
    this.cam.focusDistance = S.focus || V.camera.position.distanceTo(V.controls.target);
    const q = QUALITY[S.quality] || QUALITY.good;
    const vray = this.engine === 'vray';
    pt.bounces = vray ? VRAY_BOUNCES[S.quality] || 6 : q.bounces;
    pt.renderScale = vray ? 1 : q.scale; // PROFIN VRAY always traces every output pixel
    pt.transmissiveBounces = vray ? 12 : 6;
    V.updateCutaway(true);
    if (rebuildScene) {
      this.emit('status', { text: 'Preparing scene for path tracing…' });
      pt.setScene(V.scene, this.cam);
      this.sig = V.cutawaySig;
    } else {
      pt.updateEnvironment();
      pt.updateLights();
      pt.setCamera(this.cam);
    }
    pt.reset();
    this.t0 = performance.now();
    this.done = false;
  }

  /** PROFIN Render: compile the viewer scene (geometry only when needed) and upload it. */
  async compileProfin(full) {
    try { await this.compileProfinScene(full); } catch (e) {
      // e.g. a damaged BVH (validateBVH) or a failed upload: never leave the studio hanging, use the classic engine
      console.error('PROFIN Render scene compile failed:', e);
      await this.profinLost(this.pr, 'PROFIN Render could not prepare the scene, switching to the classic engine…');
    }
  }

  async compileProfinScene(full) {
    const V = this.v;
    const groups = this.cutGroups();
    const reuse = !full && this.cs && (this.cutMask || this.sig === V.cutawaySig);
    if (!reuse) this.emit('status', { text: 'Preparing scene for path tracing…' });
    // walls the camera can cut away (and the ceiling) are always compiled, each tagged with its cut-away group;
    // hiding them later is a mask in the renderer, not a rebuild (more than 31 walls: rebuild as before)
    const shown = [];
    if (!reuse) {
      groups.list.forEach((objs, gi) => objs.forEach((o) => {
        const k = groups.ok ? gi + 1 : 0;
        o.traverse((m) => { if (m.isMesh) m.userData.profinCut = k; });
        if (k) { shown.push([o, o.visible]); o.visible = true; }
      }));
    }
    let cs;
    try { cs = this.C.compileScene(V.scene, { previous: this.cs, reuseGeometry: reuse }); } finally { for (const [o, v] of shown) o.visible = v; }
    this.cs = cs;
    if (!reuse) this.cutMask = groups.ok;
    this.sig = V.cutawaySig;
    this.pr.setHidden(this.cutMask ? this.hiddenMask(groups) : 0);
    await this.pr.setScene(cs);
    this.stats = { ...cs.stats, ...this.pr.stats };
  }

  /** Cut-away groups for PROFIN Render: [ceiling objects, wall 1 objects, wall 2 objects, …]; ok = fits in 32 bits. */
  cutGroups() {
    const V = this.v, walls = V.model?.room?.walls || [];
    const list = [(V.roomGroup?.children || []).filter((o) => o.userData.ceiling), ...walls.map((w) => V.wallObjs?.get(w.id) || [])];
    return { list, ok: list.length <= 32 };
  }

  /** Bit k − 1 set = cut-away group k is hidden now (its objects are invisible). */
  hiddenMask(groups = this.cutGroups()) {
    let m = 0;
    groups.list.forEach((objs, gi) => { if (gi < 32 && objs.length && !objs[0].visible) m |= 1 << gi; });
    return m >>> 0;
  }

  /** PROFIN Render: pass the render camera (mm → m) when it changed. */
  syncCamera(force = false) {
    const c = this.cam, S = this.settings, V = this.v;
    if (V.straight && V.camera === c) V.levelCamera(c); // idempotent: the same level camera + shift the viewport shows
    const shift = V.lensShift ? V.lensShift(c) : [0, 0];
    const focus = S.focus || c.position.distanceTo(V.controls.target);
    const key = `${c.position.toArray()}|${c.quaternion.toArray()}|${c.fov}|${focus}|${S.dof}|${shift}`;
    if (!force && key === this.camKey) return;
    this.camKey = key;
    this.pr.setCamera({ position: c.position.clone().multiplyScalar(0.001), quaternion: c.quaternion, fov: c.fov, focusDistance: focus * 0.001, aperture: S.dof * 0.001, shift });
    this.t0 = performance.now();
    this.done = false;
  }

  /**
   * Area lights for LED strips and pendant bulbs; ceiling panels or spot downlights; window portals and the
   * physical sky/sun for PROFIN Render. Tagged with LightMix groups. Every light keeps its classic-engine intensity
   * and carries `userData.photometric` (lumens, lm/m, kelvin, IES beam) for PROFIN Render (compile-lights.js).
   */
  buildLights() {
    const V = this.v, S = this.settings;
    const L = LIGHTING[S.lighting] || LIGHTING.day;
    this.lights.clear();
    const interior = Math.max(S.interior, L.interior);
    const lampDim = Math.max(1, interior); // LEDs and pendants: on at their rated output, the slider can boost them
    const up = new THREE.Vector3(0, 1, 0);
    // RectAreaLight emits along its -Z: build a basis with +Z up so it shines down, X along `along`
    const addRect = (worldPos, w, h, intensity, color, along, group, photometric) => {
      const l = new THREE.RectAreaLight(color, intensity, w, h);
      l.position.copy(worldPos);
      const x = along.clone().setY(0).normalize();
      l.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(up, x), up));
      l.userData.lightGroup = group;
      if (photometric) l.userData.photometric = photometric;
      this.lights.add(l);
      return l;
    };
    const pos = new THREE.Vector3(), q = new THREE.Quaternion(), box = new THREE.Box3();
    const sphereOf = (o) => {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      return o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld);
    };
    const glass = [];
    V.scene.updateMatrixWorld(true);
    V.content.traverse((o) => {
      const p = o.userData.prim;
      if (!o.isMesh || !p || !V.visibleChain(o)) return;
      o.getWorldPosition(pos);
      if (p.role === 'LED' && S.led) {
        const along = new THREE.Vector3(1, 0, 0).applyQuaternion(o.getWorldQuaternion(q));
        addRect(pos.clone().add(new THREE.Vector3(0, -4, 0)), p.size[0], 25, 18 * Math.max(0.5, interior + 0.4), '#ffd9a8', along, LIGHT_GROUP.led, { ...LAMPS.led, dim: lampDim });
      }
      if (p.role === 'Lamp' && S.pendants) {
        if (p.t === 'sphere') {
          // bulb: a sphere emitter around the bulb mesh (or around the frosted/opal globe enclosing it)
          const bs = sphereOf(o);
          let r = bs.radius;
          for (const sib of o.parent?.children || []) {
            const sp = sib.userData?.prim;
            if (sib === o || !sib.isMesh || sp?.t !== 'sphere' || !String(sp.mat || '').startsWith('G-')) continue;
            const gs = sphereOf(sib);
            if (gs.center.distanceTo(bs.center) < 5 && gs.radius > r) r = gs.radius;
          }
          const ph = { ...LAMPS.pendant, dim: lampDim, sphere: { center: bs.center, radius: r + 1 } };
          addRect(pos.clone().add(new THREE.Vector3(0, -40, 0)), 90, 90, 25 * Math.max(0.4, interior + 0.3), '#ffd9a8', new THREE.Vector3(1, 0, 0), LIGHT_GROUP.lamps, ph);
        } else {
          // linear / panel lamp: its own outline, emitting downwards just below the diffuser
          box.setFromObject(o);
          const along = new THREE.Vector3(1, 0, 0).applyQuaternion(o.getWorldQuaternion(q));
          const c = box.getCenter(new THREE.Vector3()).setY(box.min.y - 0.5);
          addRect(c, p.size?.[0] || 90, p.size?.[1] || 90, 25 * Math.max(0.4, interior + 0.3), '#ffd9a8', along, LIGHT_GROUP.lamps, { ...LAMPS.pendantLinear, dim: lampDim });
        }
      }
    });
    V.roomGroup?.traverse((m) => { if (m.isMesh && m.userData.prim?.role === 'WindowGlass') glass.push(m); });
    const rb = V.model.room.walls.length ? V.roomBounds : null;
    if (S.ceiling && interior > 0 && rb) {
      const b = rb;
      const H = b.max[2] - 5;
      const step = S.ceilingType === 'spots' ? 1200 : 1500;
      const nx = Math.max(1, Math.round((b.max[0] - b.min[0]) / step)), ny = Math.max(1, Math.round((b.max[1] - b.min[1]) / step));
      const beam = BEAMS[S.beam] ? S.beam : 'medium';
      // modules with their own recessed lights (bulkheads, js/modules/bulkheads.js): { spots(room) → [[x, y, z]], covers(room, x, y) }
      const extra = REGISTRY.ceilingLights || [], room = V.model.room;
      const pts = [];
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const x = b.min[0] + ((i + 0.5) * (b.max[0] - b.min[0])) / nx, y = b.min[1] + ((j + 0.5) * (b.max[1] - b.min[1])) / ny;
        if (!extra.some((e) => e.covers?.(room, x, y))) pts.push([x, y, H, S.ceilingType === 'spots' ? 'grid' : 'panel']);
      }
      for (const e of extra) for (const p of e.spots?.(room) || []) pts.push([p[0], p[1], p[2] - 5, 'own']);
      for (const [x, y, z, kind] of pts) {
        const wp = V.root.localToWorld(new THREE.Vector3(x, y, z));
        if (kind !== 'panel') {
          // recessed downlight: soft-edged cone, small emitter radius → scalloped light on the walls
          const s = this.lib && this.engine !== 'profin' ? new this.lib.PhysicalSpotLight('#ffe7c4', 100 * interior) : new THREE.SpotLight('#ffe7c4', 100 * interior);
          if (kind === 'own') s.userData.recessed = true;
          s.position.copy(wp);
          s.angle = Math.PI / 4.2;
          s.penumbra = 0.7;
          s.decay = 0;
          s.distance = 0;
          s.radius = 35;
          s.target.position.copy(wp).add(new THREE.Vector3(0, -1000, 0));
          s.userData.lightGroup = LIGHT_GROUP.ceiling;
          // PROFIN Render: lumens + IES beam; a wall-washer throws its light towards the nearest wall
          const dx = [x - b.min[0], b.max[0] - x], dy = [y - b.min[1], b.max[1] - y];
          const near = Math.min(...dx) < Math.min(...dy) ? new THREE.Vector3(dx[0] < dx[1] ? -1 : 1, 0, 0) : new THREE.Vector3(0, dy[0] < dy[1] ? -1 : 1, 0);
          const uAxis = V.root.localToWorld(near.add(new THREE.Vector3(x, y, z))).sub(wp).normalize();
          s.userData.photometric = { ...LAMPS.downlight, dim: interior, ies: beam, uAxis };
          this.lights.add(s, s.target);
        } else addRect(wp, 300, 300, 9 * interior, '#fff1dc', new THREE.Vector3(1, 0, 0), LIGHT_GROUP.ceiling, { ...LAMPS.panel, dim: interior });
      }
    }
    // sun: manual direction, the preset's fixed height (evening / night), or date + time + latitude
    const physicalSky = !L.hdri && L.sky !== 'studio';
    let az = S.sunAz, el = L.fixedSun ? L.sunEl : S.sunEl;
    if (physicalSky && S.sunMode === 'time' && !L.fixedSun) {
      ({ az, el } = sunPosition({ dayOfYear: dayOfYear(S.month ?? 6), hour: S.hour ?? 15, latitude: S.latitude ?? 42, northAngle: S.north ?? 0 }));
      if (Math.abs(V.sky.az - az) > 0.01 || Math.abs(V.sky.el - el) > 0.01) {
        V.setSky({ az, el }); // the viewer's sun (shadows, classic engine) follows the clock
        V.scene.background = V.scene.environment;
      }
    }
    if (this.engine === 'vray') {
      this.applyVraySky(L, az, el);
      this.vrayGlass = S.ceiling && rb ? glass : [];
      this.updateVrayPortals(true);
    }
    if (this.engine !== 'profin') return;

    // ---- PROFIN Render: physical sky or scaled environment, window portals, firefly clamp of the preset
    const radius = rb ? Math.max(2, Math.hypot(rb.max[0] - rb.min[0], rb.max[1] - rb.min[1], rb.max[2]) * 0.0005) : 5;
    const inside = rb ? V.root.localToWorld(new THREE.Vector3((rb.min[0] + rb.max[0]) / 2, (rb.min[1] + rb.max[1]) / 2, rb.max[2] / 2)) : null;
    const mark = (data) => { const m = new THREE.Object3D(); Object.assign(m.userData, data); this.lights.add(m); };
    if (physicalSky) {
      const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
      // plan azimuth (0° = +X, 90° = +Y) → world (Y up), as Viewer.sunDirection()
      const m = new THREE.Vector3(Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e));
      const d = new THREE.Vector3(m.x, m.z, -m.y).normalize();
      mark({ profinSky: { sunDir: d.toArray(), turbidity: S.turbidity ?? L.turbidity ?? 3, overcast: S.clouds ?? L.overcast ?? 0, groundAlbedo: 0.2, radius } });
    } else mark({ profinEnv: { lux: L.lux || 0, sunLux: L.sunLux || 0, radius } });
    if (inside) for (const g of glass) mark({ profinPortal: { mesh: g, inside } });
    this.pr?.setSettings({ clamp: L.clamp ?? 30 });
  }

  /**
   * PROFIN VRAY: light in PROFIN Render's physical units. The sky is PROFIN Render's model with the sun as a real
   * 0.267° disc (or the studio soft boxes), HDRIs are scaled to the preset's lux, and every lamp gets its rated
   * lumens with inverse-square falloff, instead of the soft sky + point-like sun and hand-tuned lamp intensities
   * the Classic engine uses. Exposure is metered automatically (useVrayLook). setSky() in applySettings / stop()
   * brings the viewer's sky and sun back.
   */
  applyVraySky(L, az, el) {
    const V = this.v;
    const a = (az * Math.PI) / 180, e = (el * Math.PI) / 180;
    const m = new THREE.Vector3(Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e));
    const sunDir = new THREE.Vector3(m.x, m.z, -m.y).normalize(); // plan azimuth → world (Y up), as for PROFIN Render
    const env = vrayEnvironment(L, sunDir, this.settings, V.sun.intensity);
    const k = env ? 1 : hdriIntensity(V.scene.environment, L.lux);
    if (env) {
      V.scene.environment = env;
      if (V.scene.background && !V.scene.background.isColor) V.scene.background = env;
    }
    V.scene.environmentIntensity = k;
    V.scene.backgroundIntensity = k;
    V.sun.intensity = 0; // the sun is in the sky map (or the HDRI)
    this.lights.traverse((o) => { if (o.isLight) physicalLight(o); });
  }

  /** Whether the render camera is inside the room with the ceiling shown, i.e. daylight only comes in through windows. */
  cameraInClosedRoom() {
    const V = this.v, b = V.model.room.walls.length ? V.roomBounds : null;
    if (!b || !this.cam) return false;
    const p = V.root.worldToLocal(this.cam.position.clone());
    if (p.x <= b.min[0] || p.x >= b.max[0] || p.y <= b.min[1] || p.y >= b.max[1] || p.z >= b.max[2]) return false;
    let ceiling = false;
    V.roomGroup?.traverse((o) => { if (o.isMesh && /ceiling/i.test(o.userData.prim?.role || '') && V.visibleChain(o)) ceiling = true; });
    return ceiling;
  }

  /**
   * PROFIN VRAY window portals (vendor/profin-vray/build.mjs, patch 7): in a closed room the engine samples daylight
   * towards the window panes instead of hoping rays find them. Each pane becomes a rectangle (centre + two
   * half-axes, world space; at most 8). Only when the camera is inside a room with its ceiling shown: a cut-away or
   * open room sees the sky directly and portals would only spend samples. While portals are on, the portal panes
   * are clear openings for the path tracer, so light through a window is counted once (a refracting pane would be
   * counted by both the portal samples and the rays passing through it). Re-checked whenever the camera stops.
   */
  updateVrayPortals(force = false) {
    const u = this.pt?._pathTracer?.material?.uniforms;
    if (!u?.portalCount) return;
    const glass = (this.vrayGlass || []).slice(0, u.portalCenter.value.length);
    const on = glass.length > 0 && this.cameraInClosedRoom();
    if (!force && on === !!this.vrayPortalsOn) return;
    this.vrayPortalsOn = on;

    // panes: clear while portals are on, as they were otherwise
    this.restoreVrayGlass();
    if (on) {
      this.vrayGlassSaved = new Map();
      for (const g of glass) for (const m of [].concat(g.material)) {
        if (!this.vrayGlassSaved.has(m)) this.vrayGlassSaved.set(m, { transparent: m.transparent, opacity: m.opacity });
        m.transparent = true;
        m.opacity = 0;
      }
    }

    const box = new THREE.Box3(), size = new THREE.Vector3(), c = new THREE.Vector3(), centre = new THREE.Vector3();
    const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
    let n = 0;
    if (on) for (const g of glass) {
      if (!g.geometry.boundingBox) g.geometry.computeBoundingBox();
      box.copy(g.geometry.boundingBox).getSize(size);
      box.getCenter(c);
      // the pane spans its two largest local extents; the third is the glass thickness
      const [a, b] = [0, 1, 2].sort((i, j) => size.getComponent(j) - size.getComponent(i));
      centre.copy(c).applyMatrix4(g.matrixWorld);
      const half = (k) => c.clone().addScaledVector(axes[k], size.getComponent(k) / 2).applyMatrix4(g.matrixWorld).sub(centre);
      u.portalCenter.value[n].copy(centre);
      u.portalU.value[n].copy(half(a));
      u.portalV.value[n].copy(half(b));
      n++;
    }
    u.portalCount.value = n;
    this.pt.updateMaterials();
    this.pt.reset();
  }

  restoreVrayGlass() {
    if (!this.vrayGlassSaved) return;
    for (const [m, s] of this.vrayGlassSaved) { m.transparent = s.transparent; m.opacity = s.opacity; }
    this.vrayGlassSaved = null;
  }

  addStudioFloor() {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), new THREE.MeshStandardMaterial({ color: '#d9d7d3', roughness: 0.85 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.5;
    this.studioFloor = floor;
    this.v.scene.add(floor);
  }

  tick(moving) {
    if (this.engine === 'profin') {
      // PROFIN Render samples on its own timer; here: follow the camera and the cutaway walls
      if (!this.pr) return;
      if (this.cutMask && this.cs && this.v.cutawaySig !== this.sig && !this.rebuilding) {
        // walls hidden/shown by the camera position: a visibility mask, no rebuild
        this.sig = this.v.cutawaySig;
        this.pr.setHidden(this.hiddenMask());
      } else if (!moving && this.v.cutawaySig !== this.sig && !this.rebuilding) {
        this.rebuilding = true;
        this.compileProfin(true).catch((e) => console.error(e)).finally(() => { this.rebuilding = false; });
      }
      this.syncCamera(false);
      return;
    }
    const pt = this.pt;
    if (!pt) return;
    if (moving) { pt.updateCamera(); this.t0 = performance.now(); this.done = false; }
    else if (this.v.cutawaySig !== this.sig) {
      // walls hidden/shown by the camera position changed: rebuild the path-traced scene
      this.sig = this.v.cutawaySig;
      pt.setScene(this.v.scene, this.cam);
    }
    if (!moving && this.engine === 'vray') this.updateVrayPortals(); // camera went into / out of a closed room
    const target = this.settings.samples || (QUALITY[this.settings.quality] || QUALITY.good).samples; // samples: a fixed count (cloud render jobs)
    if (pt.samples < target || moving) {
      // adapt tile count to keep frames around 60–150 ms
      const now = performance.now();
      if (this.lastTick && !pt.isCompiling) {
        const dt = now - this.lastTick;
        const next = dt > 160 ? Math.min(8, this.tiles + 1) : dt < 45 ? Math.max(2, this.tiles - 1) : this.tiles;
        if (next !== this.tiles) { this.tiles = next; pt.tiles.set(next, next); }
      }
      this.lastTick = now;
      pt.renderSample();
      this.done = false;
    } else if (!this.done && !this.vrayAIPending) { // PROFIN VRAY: done once the final AI denoise is on screen
      this.done = true;
      this.emit('done', { samples: Math.floor(pt.samples), seconds: (performance.now() - this.t0) / 1000 });
      if (this.batch) this.nextInBatch();
    }
    if (!this._lastEmit || performance.now() - this._lastEmit > 250) {
      this._lastEmit = performance.now();
      this.emit('progress', { samples: Math.floor(pt.samples), target, seconds: (performance.now() - this.t0) / 1000, compiling: pt.isCompiling, batch: this.batch && { at: this.batch.at + 1, of: this.batch.list.length } });
    }
  }

  // ---------------------------------------------------------------- batch rendering of scenes
  /** Render every scene in turn; onImage(name, dataURL) receives each finished image. */
  renderBatch(scenes, onImage) {
    if (!this.active || !scenes.length) return;
    this.batch = { list: scenes, at: -1, onImage };
    this.nextInBatch(true);
  }
  async nextInBatch(first = false) {
    const B = this.batch;
    if (!B) return;
    if (!first) B.onImage(B.list[B.at].name, await this.snapshot());
    if (this.batch !== B) return;
    B.at++;
    if (B.at >= B.list.length) { this.batch = null; this.emit('batchDone', { count: B.list.length }); return; }
    const s = B.list[B.at];
    if (s.before) { try { await s.before(this); } catch (e) { console.error('batch step', e); } if (this.batch !== B) return; } // e.g. a finish variation
    this.cam.position.fromArray(s.p);
    this.v.controls.target.fromArray(s.t);
    this.applySceneLens(s);
    this.cam.lookAt(this.v.controls.target);
    this.v.controls.update();
    if (this.v.straight) this.v.levelCamera(this.cam);
    this.v.updateCutaway(true); // walls / ceiling for the new view now (the frame loop is paused in a background tab)
    if (this.engine === 'profin') { if (this.cutMask && this.cs) { this.sig = this.v.cutawaySig; this.pr.setHidden(this.hiddenMask()); } this.syncCamera(true); }
    else {
      this.pt.updateCamera();
      this.pt.reset();
    }
    this.done = false;
    this.t0 = performance.now();
  }

  /** A scene's own lens (optional fields): fov (vertical °), straight (two-point perspective), dof + focus (mm). */
  applySceneLens(s) {
    const S = this.settings, c = this.cam;
    if (s.fov > 0 && c.fov !== s.fov) { c.fov = s.fov; c.updateProjectionMatrix(); }
    if (typeof s.straight === 'boolean') { S.straight = s.straight; this.v.straight = s.straight; if (!s.straight) this.v.setLensShift?.(c, 0, 0); }
    if (Number.isFinite(s.dof)) { S.dof = s.dof; S.focus = s.focus || 0; }
  }

  /** Click-to-focus: distance from the camera to the surface under the pointer. */
  focusAt(event) {
    const V = this.v;
    V.setPointer(event);
    const hit = V.hits([V.content, V.roomGroup])[0];
    if (!hit) return null;
    this.settings.focus = hit.distance;
    if (this.engine === 'profin') this.syncCamera(true);
    else {
      this.cam.focusDistance = hit.distance;
      this.pt.updateCamera();
    }
    return hit.distance;
  }

  set(patch) {
    if ('engine' in patch && patch.engine !== this.settings.engine) {
      this.settings.engine = patch.engine;
      if (this.active) { this.stop(); return this.start(); }
      return;
    }
    const needsScene = 'led' in patch || 'pendants' in patch || 'ceilingType' in patch;
    Object.assign(this.settings, patch);
    if (!this.active) return;
    const keys = Object.keys(patch), only = (k) => keys.length === 1 && k in patch;
    if (this.engine === 'profin') {
      if (only('exposure')) { this.pr.setSettings({ exposure: patch.exposure }); return; }
      if (only('denoise')) { this.pr.setSettings({ denoise: patch.denoise }); return; }
      if (only('quality')) { this.pr.setSettings({ quality: patch.quality }); this.applyOutput(); return this.cs && this.pr.setScene(this.cs); } // texture size follows quality
      if (keys.every((k) => k === 'dof' || k === 'focus')) { this.syncCamera(true); return; }
      if (keys.every((k) => k === 'straight' || k === 'fov')) { this.applySceneLens(patch); this.syncCamera(true); return; } // lens only
      return this.applySettings({ rebuildScene: false }); // lights and environment only: geometry is kept
    }
    if (keys.every((k) => k === 'straight' || k === 'fov')) { this.applySceneLens(patch); this.pt.updateCamera(); this.pt.reset(); return; }
    if (only('quality')) {
      const q = QUALITY[patch.quality], vray = this.engine === 'vray';
      this.pt.bounces = vray ? VRAY_BOUNCES[patch.quality] || 6 : q.bounces;
      this.pt.renderScale = vray ? 1 : q.scale;
      this.pt.reset(); this.done = false; this.t0 = performance.now(); return;
    }
    if (only('exposure')) { this.v.renderer.toneMappingExposure = patch.exposure; this.done = false; return; }
    if (only('denoise')) { this.done = false; return; }
    return this.applySettings({ rebuildScene: needsScene });
  }

  /**
   * LightMix (PROFIN Render), by LIGHT_GROUP index: [{ on, intensity, kelvin, color } × 8] (UI form: colour
   * temperature + '#rrggbb'), or the engine form { on, intensity, tint: [r, g, b] }. Instant, display-only; kept with
   * the project (model.room.render) and used by save, batch and snapshot. `interactive`: a slider is moving.
   */
  setLightMix(list, { interactive = false } = {}) {
    this.mix = defaultMix().map((d, g) => ({ ...d, ...(list[g] || this.mix?.[g] || {}) }));
    this.pr?.setLightMix(mixToEngine(this.mix), { interactive });
    this.persistRender();
  }
  /** Light groups present in the current PROFIN render (the LightMix UI shows only these). */
  lightGroups() { return this.pr ? this.pr.slots.slice() : []; }

  /** Camera & look (display-only): { ev, autoExposure, kelvin, autoWB, tonemap, contrast, saturation, highlights, glare, vignette }. */
  setLook(patch, { interactive = false } = {}) {
    this.look = { ...defaultLook(), ...this.look, ...patch };
    this.pr?.setDisplay(lookToSettings(this.look), { interactive });
    this.persistRender();
  }
  applyLookPreset(key) { this.look = applyLookPreset(key); this.setLook({}); }

  /** Render elements (PROFIN Render): { beauty, noisy, albedo, normal, depth, groups: [{ group, image }] } PNG data URLs. */
  renderElements() { return this.pr ? this.pr.renderElements() : Promise.reject(new Error('Render elements need PROFIN Render')); }

  /** The LightMix, camera & look are saved with the project, in model.room.render. */
  persistRender() {
    const room = this.v.model?.room;
    if (!room) return;
    room.render = { mix: this.mix, look: this.look, camera: { dof: this.settings.dof, focus: this.settings.focus } };
  }
  /** Load the project's LightMix / look / camera (or defaults) and hand them to the renderer. */
  restoreRender() {
    const saved = this.v.model?.room?.render || {};
    this.mix = defaultMix().map((d, g) => ({ ...d, ...(saved.mix?.[g] || {}) }));
    this.look = { ...defaultLook(), ...(saved.look || {}) };
    if (saved.camera && Number.isFinite(saved.camera.dof)) { this.settings.dof = saved.camera.dof; this.settings.focus = saved.camera.focus || 0; }
    if (this.pr) { this.pr.setLightMix(mixToEngine(this.mix)); this.pr.setDisplay(lookToSettings(this.look)); }
  }

  /** PNG data URL of the current render (a Promise). PROFIN Render renders fixed outputs at full size. */
  async snapshot() {
    if (this.engine === 'profin' && this.pr) {
      const o = OUTPUT[this.settings.output] || OUTPUT.viewport;
      return this.pr.snapshot(o.w ? { width: o.w, height: o.h } : {});
    }
    return this.v.renderer.domElement.toDataURL('image/png');
  }

  /** PROFIN Render lost its GPU device (driver reset or hang): continue with the classic engine for this session. */
  async profinLost(pr, text = 'GPU reset: PROFIN Render stopped, switching to the classic engine…') {
    if (!pr || pr !== this.pr || this.engine !== 'profin') return;
    this.profinSupported = false;
    this.emit('status', { text });
    if (!this.active) return;
    try { this.stop(); await this.start(); } catch (e) { console.error('fallback to the classic engine failed', e); }
  }

  // ---------------------------------------------------------------- Live light (roadmap item 9)
  /**
   * Live light: PROFIN Render as an interactive preview — 1/4 resolution, few bounces, about one sample per frame
   * (budgetMs 12), a denoised image every 8th sample, the camera free. When a pass takes over 40 ms the resolution
   * drops to 1/6 (back to 1/4 under 12 ms). Changes to the project rebuild the render scene.
   */
  async setLive(on) {
    if (on) {
      if (this.settings.live && this.active) return;
      if (!(await this.checkProfin())) throw new Error('Live light needs PROFIN Render (WebGPU), which this browser does not offer.');
      const keep = { quality: this.settings.quality, output: this.settings.output, engine: this.settings.engine };
      if (this.active) this.stop();
      this.liveBefore = keep;
      this.liveScale = 0.25;
      await this.start({ engine: 'profin', quality: 'live', output: 'viewport', live: true });
      if (this.engine !== 'profin' || !this.pr) { this.stop(); throw new Error('Live light needs PROFIN Render (WebGPU).'); }
      this.pr.setSettings({ live: true, denoiseEvery: 8, budgetMs: 12 });
      this.liveWatch = (t, d) => { if (t === 'progress' && this.settings.live) this.liveBudget(d); };
      this.on(this.liveWatch);
      let timer = 0;
      this.liveModelOff = this.v.model.on((type) => {
        if (type === 'selection' || !this.settings.live) return;
        clearTimeout(timer);
        timer = setTimeout(() => { if (this.settings.live && this.active && !this.rebuilding) { this.rebuilding = true; this.compileProfin(true).catch((e) => console.error(e)).finally(() => { this.rebuilding = false; }); } }, 350);
      });
      this.emit('live', { on: true, scale: this.liveScale });
    } else if (this.settings.live) this.stop();
  }
  /** The frame budget: time per sample from the progress reports (not the per-row estimate, which small images skew). */
  liveBudget(d) {
    const p = this._liveRate, t = d.seconds;
    this._liveRate = { s: d.samples, t };
    if (!p || d.samples <= p.s || t <= p.t || d.samples < 4) return; // camera moved (restart) or nothing new yet
    const ms = ((t - p.t) * 1000) / (d.samples - p.s);
    const next = ms > 40 ? 1 / 6 : ms < 12 ? 0.25 : this.liveScale;
    if (next !== this.liveScale) { this.liveScale = next; this._liveRate = null; this.applyOutput(); this.emit('live', { on: true, scale: next, ms }); }
  }

  stop() {
    if (!this.active) return;
    const V = this.v;
    if (this.settings.live) { // leaving Live light: the settings it replaced come back
      this.liveModelOff?.(); this.liveModelOff = null;
      if (this.liveWatch) this.listeners.delete(this.liveWatch);
      Object.assign(this.settings, this.liveBefore || {}, { live: false });
      queueMicrotask(() => this.emit('live', { on: false }));
    }
    V.batcher?.suspend(false);
    renderDetail(V, false);
    V.renderHook = null;
    this.batch = null;
    if (this.engine === 'profin') {
      try { this.pr?.dispose(); } catch (e) { console.warn('PROFIN Render dispose', e); }
      this.pr = null;
      this.cs = null;
      this.canvas?.remove();
      this.canvas = null;
    } else {
      try { this.pt?.dispose(); } catch (e) { console.warn('path tracer dispose', e); }
      this.pt = null;
    }
    V.scene.remove(this.lights);
    this.lights = null;
    if (this.studioFloor) { V.scene.remove(this.studioFloor); this.studioFloor = null; }
    V.fixedSize = null;
    const canvas = V.renderer.domElement;
    canvas.style.objectFit = '';
    canvas.style.background = '';
    V.straight = false;
    V.persp.position.copy(this.cam.position);
    V.persp.quaternion.copy(this.cam.quaternion);
    V.persp.fov = this.cam.fov; V.persp.updateProjectionMatrix(); // a scene's lens stays
    V.useCamera(V.persp);
    if (this.wasOrtho) V.setProjection(true);
    V.scene.environmentRotation.set(0, 0, 0);
    V.scene.backgroundRotation.set(0, 0, 0);
    V.renderer.toneMappingExposure = this.prev.exposure;
    V.renderer.setPixelRatio(this.prev.ratio);
    V.resize();
    V.setSky(this.prev.sky);
    V.scene.background = this.prev.bg;
    V.ground.visible = this.prev.ground;
    V.hemi.visible = true;
    V.helpers.visible = true;
    V.gizmo.visible = true;
    V.updateCutaway(false);
    V.attachGizmo();
    if (this.vraySides) {
      for (const [m, side] of this.vraySides) m.side = side;
      this.vraySides = null;
    }
    this.restoreVrayGlass();
    this.vrayPortalsOn = false;
    this.vrayGlass = null;
    this.vrayAI?.dispose();
    this.vrayAI = null;
    this.vrayAIPending = false;
    this.vrayDisposeDisplay?.();
    this.vrayDisposeDisplay = null;
    if (this.vrayToneMapping !== undefined) {
      V.renderer.toneMapping = this.vrayToneMapping;
      this.vrayToneMapping = undefined;
      V.scene.environmentIntensity = 1;
      V.scene.backgroundIntensity = 1;
    }
    this.active = false;
    this.engine = null;
    this.emit('stop');
  }

  /**
   * PROFIN VRAY: the settings the engine was matched to V-Ray with. Every surface double-sided (V-Ray's default;
   * the library's shadow rays pass through the visible face of single-sided materials), AgX tone mapping, and the
   * library's edge-aware denoiser easing off as samples converge. Restored in stop().
   */
  useVrayLook(pt, defaultDraw) {
    const V = this.v;
    pt.multipleImportanceSampling = true;
    this.vraySides = new Map();
    V.scene.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m && !this.vraySides.has(m) && m.side !== THREE.DoubleSide) { this.vraySides.set(m, m.side); m.side = THREE.DoubleSide; }
      }
    });
    this.vrayToneMapping = V.renderer.toneMapping;
    V.renderer.toneMapping = THREE.AgXToneMapping;

    // the Classic engine's firefly rejection + bilateral denoise, tone mapped with the renderer's AgX
    const quad = new FullScreenQuad(new DenoiseDisplayMaterial({ rendererToneMapping: true }));
    // auto exposure (PROFIN Render's metering), re-metered as samples accumulate and after every restart
    const METER_AT = [2, 8, 32, 128, 512];
    let meterIdx = 0, lastSamples = 0, auto = null, pixels = null;

    // AI denoiser (Open Image Denoise on WebGPU): at sample milestones and at the quality target the raw HDR
    // accumulation goes to the network with albedo and normal guides; its result is shown until the next one is ready.
    // Without WebGPU, or if the network fails to load, the bilateral denoiser below stays.
    this.vrayAI = aiDenoiseSupported() ? new VrayDenoiser(V.renderer) : null;
    this.vrayAIPending = false;
    const AI_AT = [32, 128, 512];
    const copy = new FullScreenQuad(new HdrCopyMaterial());
    let aiIdx = 0, aiGen = 0, aiJob = 0, aiBusy = false, aiShown = -1, aiTex = null;
    this.vrayDisposeDisplay = () => { copy.material.dispose(); aiTex?.dispose(); };
    const drawAI = (renderer) => {
      copy.material.uniforms.map.value = aiTex;
      const ac = renderer.autoClear, rt = renderer.getRenderTarget();
      renderer.autoClear = false;
      renderer.setRenderTarget(null);
      copy.render(renderer);
      renderer.setRenderTarget(rt);
      renderer.autoClear = ac;
    };
    const resetAI = () => { aiIdx = 0; aiGen++; aiJob++; aiBusy = false; this.vrayAIPending = false; this.vrayAI?.cancel(); };
    const runAI = (renderer, final) => {
      const ai = this.vrayAI, t = pt.target, w = t.width, h = t.height, gen = aiGen, job = ++aiJob;
      const color = new Float32Array(w * h * 4);
      renderer.readRenderTargetPixels(t, 0, 0, w, h, color);
      aiBusy = true;
      if (final) this.vrayAIPending = true;
      ai.run(color, w, h, V.scene, this.cam, renderer.toneMappingExposure).then((out) => {
        if (!out || gen !== aiGen || this.vrayAI !== ai) return;
        const data = out instanceof Float32Array ? out : new Float32Array(out);
        if (!aiTex || aiTex.image.width !== w || aiTex.image.height !== h) {
          aiTex?.dispose();
          aiTex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
          aiTex.minFilter = aiTex.magFilter = THREE.NearestFilter;
        } else aiTex.image.data = data;
        aiTex.needsUpdate = true;
        aiShown = gen;
        drawAI(V.renderer); // also after the render is done, so Save image captures the denoised frame
      }).catch((e) => {
        console.warn('PROFIN VRAY: AI denoiser unavailable, using the bilateral denoiser', e);
        if (this.vrayAI === ai) { ai.dispose(); this.vrayAI = null; }
      }).finally(() => {
        if (job === aiJob) { aiBusy = false; this.vrayAIPending = false; }
      });
    };

    pt.renderToCanvasCallback = (target, renderer, fade) => {
      const n = pt.samples;
      if (n < lastSamples) { meterIdx = 0; resetAI(); }
      lastSamples = n;
      if (meterIdx < METER_AT.length && n >= METER_AT[meterIdx]) {
        meterIdx++;
        const t = pt.target, size = t.width * t.height * 4;
        if (!pixels || pixels.length !== size) pixels = new Float32Array(size);
        renderer.readRenderTargetPixels(t, 0, 0, t.width, t.height, pixels);
        const k = meterExposure(pixels);
        if (k) auto = auto && meterIdx > 1 ? Math.pow(2, (Math.log2(auto) + Math.log2(k)) / 2) : k; // smooth in log2
      }
      renderer.toneMappingExposure = this.settings.exposure * (auto ?? 1);
      if (!this.settings.denoise) { if (aiBusy || aiShown === aiGen) resetAI(); return defaultDraw(target, renderer, fade); }
      if (this.vrayAI) {
        const goal = (QUALITY[this.settings.quality] || QUALITY.good).samples;
        if (n >= goal && aiIdx <= AI_AT.length) { aiIdx = AI_AT.length + 1; runAI(renderer, true); }
        else if (!aiBusy && aiIdx < AI_AT.length && n >= AI_AT[aiIdx] && n < goal) {
          while (aiIdx < AI_AT.length && n >= AI_AT[aiIdx]) aiIdx++;
          runAI(renderer, false);
        }
        if (aiShown === aiGen) return drawAI(renderer);
      }
      if (pt.samples < 4) return defaultDraw(target, renderer, fade);
      // same schedule as the Classic engine: strong while young, easing off as samples converge
      const u = quad.material.uniforms;
      u.map.value = target.texture;
      u.strength.value = Math.max(0.35, 1 - pt.samples / 800);
      u.threshold.value = Math.max(0.06, 0.5 / Math.sqrt(pt.samples / 8));
      u.outlier.value = pt.samples < 300 ? 0.12 + pt.samples / 1000 : 2.0;
      const ac = renderer.autoClear;
      renderer.autoClear = false;
      quad.render(renderer);
      renderer.autoClear = ac;
    };
  }
}
