// PROFIN Render — WebGPU host: device, pipelines, buffers, progressive loop, display and readback.
// No Three.js in here (the Windows app re-implements only this host layer); scenes come from compile.js.
//
//   ProfinRenderer.supported()            → Promise<boolean>
//   const r = new ProfinRenderer(); await r.init(canvas);
//   await r.setScene(compiledScene); r.setSize(w, h);
//   r.setCamera({ position, quaternion, fov, focusDistance, aperture, shift });   metres / degrees; shift = [x, y] lens shift (frame widths / heights)
//   r.setSettings({ quality, samples, maxBounces, clamp, denoise, exposure, autoExposure, tonemap, ... });
//   r.setLightMix([{ on, intensity, tint: [r, g, b] } × 8]);                display-only
//   r.start(); r.stop(); r.reset(); r.on('progress' | 'done' | 'status', fn);
//   await r.snapshot({ width, height }) → PNG data URL;  await r.renderElements();  r.dispose();

export const PROFIN_QUALITY = {
  draft: { samples: 64, bounces: 4, scale: 0.5, texture: 512 },
  good: { samples: 256, bounces: 5, scale: 0.75, texture: 1024 },
  high: { samples: 1024, bounces: 8, scale: 1, texture: 1024 },
  ultra: { samples: 4096, bounces: 12, scale: 1, texture: 2048 },
  live: { samples: 256, bounces: 3, scale: 0.25, texture: 512 }, // Live light: the interactive preview (roadmap item 9)
};
import { whiteBalanceMatrix } from './look.js';
import { validateBVH } from './bvh.js';

// Adaptive sampling per quality: a 16×16 tile stops once its relative error (Σ standard error / Σ mean luminance)
// is below `error`, but never before `min` samples per pixel.
// (Per-pixel luminance noise is heavy-tailed indoors: measured on the reference interior the median tile error is
// ≈ 0.56 at 8 spp, 0.48 at 16, 0.40 at 32 — the denoised image looks clean from ≈ 32 spp.)
export const ADAPTIVE = {
  draft: { error: 0.5, min: 8 },
  good: { error: 0.3, min: 16 },
  high: { error: 0.18, min: 32 },
  ultra: { error: 0.1, min: 64 },
  live: { error: 0.2, min: 32 }, // at least 32 samples, so the settled preview is clean
};
// No single GPU submission may run longer than this (a long one freezes the desktop and can make Windows reset the GPU)
const MAX_SUBMIT_MS = 120;
export const TONEMAPS = { agx: 0, aces: 1, neutral: 2, linear: 3 };
export const MAX_GROUPS = 8;
/** Display work per GPU submit (pixel × taps); ≈ 25–40 ms on an Intel UHD 630. */
const DISPLAY_CHUNK = 24e6;

const SHADER_URL = new URL('./shaders/', import.meta.url);
const shaderCache = new Map();

/** Fetch a .wgsl file and resolve `#include "file.wgsl"` lines (each file included once). */
export async function loadWGSL(name, base = SHADER_URL, seen = new Set()) {
  if (seen.has(name)) return '';
  seen.add(name);
  let src = shaderCache.get(name);
  if (src === undefined) {
    const res = await fetch(new URL(name, base));
    if (!res.ok) throw new Error(`PROFIN Render: cannot load shader ${name} (${res.status})`);
    src = await res.text();
    shaderCache.set(name, src);
  }
  const lines = src.split('\n');
  const out = [];
  for (const line of lines) {
    const m = /^\s*#include\s+"([^"]+)"/.exec(line);
    out.push(m ? await loadWGSL(m[1], base, seen) : line);
  }
  return out.join('\n');
}

const align = (n, a) => Math.ceil(n / a) * a;
const now = () => performance.now();

function rotate(q, v) {
  // v' = q v q*  (q = [x, y, z, w])
  const [qx, qy, qz, qw] = q, [vx, vy, vz] = v;
  const ix = qw * vx + qy * vz - qz * vy, iy = qw * vy + qz * vx - qx * vz, iz = qw * vz + qx * vy - qy * vx, iw = -qx * vx - qy * vy - qz * vz;
  return [ix * qw + iw * -qx + iy * -qz - iz * -qy, iy * qw + iw * -qy + iz * -qx - ix * -qz, iz * qw + iw * -qz + ix * -qy - iy * -qx];
}
const vec = (p) => (Array.isArray(p) ? p : [p.x, p.y, p.z]);
const quat = (q) => (Array.isArray(q) ? q : [q.x, q.y, q.z, q.w]);

export class ProfinRenderer {
  static async supported() {
    try {
      if (typeof navigator === 'undefined' || !navigator.gpu) return false;
      const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!a) return false;
      return a.limits.maxStorageBuffersPerShaderStage >= 12 && a.limits.maxStorageBufferBindingSize >= 256 * 1024 * 1024;
    } catch { return false; }
  }

  constructor() {
    this.listeners = { progress: new Set(), done: new Set(), status: new Set() };
    this.settings = {
      quality: 'good', samples: null, maxBounces: null, clamp: 30, denoise: true, adaptive: true,
      exposure: 1, autoExposure: true, key: 0.18, tonemap: 'agx', saturation: 1, whiteBalance: [1, 1, 1],
      budgetMs: 40, rrDepth: 3, textureSize: null,
    };
    this.mix = Array.from({ length: MAX_GROUPS }, () => ({ on: true, intensity: 1, tint: [1, 1, 1] }));
    this.cam = { position: [0, 1.6, 3], quaternion: [0, 0, 0, 1], fov: 40, focusDistance: 3, aperture: 0, shift: [0, 0] };
    this.W = 0; this.H = 0;
    this.samples = 0; this.row = 0; this.frame = 0; this.rows = 32; this.gen = 0; this.passesSubmitted = 0; this.inflight = [];
    this.running = false; this.dirty = false; this.needPreview = true;
    this.stats = {};
    this.slots = [0]; // slot → light group
    this.hideMask = 0; this.tilesX = 0; this.tilesY = 0; this.activeTiles = 0; // cut-away mask, adaptive tiles
  }

  on(type, fn) { (this.listeners[type] ||= new Set()).add(fn); return () => this.listeners[type].delete(fn); }
  emit(type, d) { for (const fn of this.listeners[type] || []) { try { fn(d); } catch (e) { console.error(e); } } }

  // ------------------------------------------------------------------ device & pipelines
  async init(canvas) {
    const t0 = now();
    this.canvas = canvas;
    this.emit('status', { text: 'Starting PROFIN Render…' });
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) throw new Error('PROFIN Render: no WebGPU adapter');
    this.adapterInfo = adapter.info || {};
    const L = adapter.limits;
    const device = (this.device = await adapter.requestDevice({
      requiredLimits: {
        maxStorageBufferBindingSize: Math.min(L.maxStorageBufferBindingSize, 2 ** 31 - 4),
        maxBufferSize: Math.min(L.maxBufferSize, 2 ** 31),
        maxStorageBuffersPerShaderStage: Math.min(L.maxStorageBuffersPerShaderStage, 16),
        maxComputeWorkgroupStorageSize: L.maxComputeWorkgroupStorageSize,
      },
    }));
    device.lost.then((info) => {
      if (this.disposed || info.reason === 'destroyed') return;
      // driver reset / hang: stop cleanly, tell the host (RenderStudio falls back to the classic engine)
      this.lost = true; this.running = false; this.ticking = false; this.inflight = [];
      this.emit('status', { text: `PROFIN Render stopped: GPU device lost (${info.message || info.reason})` });
      this.emit('lost', { message: info.message || info.reason });
    });
    device.onuncapturederror = (e) => { console.error('PROFIN Render GPU error:', e.error?.message || e); this.lastError = e.error?.message; };
    this.context = canvas.getContext('webgpu');
    this.format = navigator.gpu.getPreferredCanvasFormat();
    this.context.configure({ device, format: this.format, alphaMode: 'opaque' });

    this.emit('status', { text: 'Compiling shaders…' });
    const tc = now();
    const [srcTrace, srcDisplay, srcDenoise] = await Promise.all([loadWGSL('integrator.wgsl'), loadWGSL('display.wgsl'), loadWGSL('denoise.wgsl')]);
    const module = async (code, label) => {
      const m = device.createShaderModule({ code, label });
      const info = await m.getCompilationInfo();
      const errs = info.messages.filter((x) => x.type === 'error');
      if (errs.length) {
        const lines = code.split('\n');
        throw new Error(`PROFIN Render: ${label} failed to compile:\n` + errs.map((e) => `${e.lineNum}:${e.linePos} ${e.message}\n  ${lines[e.lineNum - 1] || ''}`).join('\n'));
      }
      return m;
    };
    const [mTrace, mDisplay, mDenoise] = await Promise.all([module(srcTrace, 'integrator'), module(srcDisplay, 'display'), module(srcDenoise, 'denoise')]);

    const C = GPUShaderStage.COMPUTE, FR = GPUShaderStage.FRAGMENT;
    const buf = (binding, type, visibility = C) => ({ binding, visibility, buffer: { type } });
    this.layouts = {
      frame: device.createBindGroupLayout({ label: 'frame', entries: [buf(0, 'uniform'), buf(1, 'storage'), buf(2, 'storage'), buf(3, 'storage'), buf(4, 'storage'), buf(5, 'storage')] }),
      scene: device.createBindGroupLayout({
        label: 'scene',
        entries: [buf(0, 'read-only-storage'), buf(1, 'read-only-storage'), buf(2, 'read-only-storage'), buf(3, 'read-only-storage'), buf(4, 'read-only-storage'), buf(5, 'read-only-storage'),
          { binding: 6, visibility: C, texture: { sampleType: 'float', viewDimension: '2d-array' } }, { binding: 7, visibility: C, sampler: { type: 'filtering' } },
          { binding: 8, visibility: C, texture: { sampleType: 'float', viewDimension: '2d' } }, { binding: 9, visibility: C, sampler: { type: 'filtering' } },
          buf(10, 'read-only-storage'), buf(11, 'read-only-storage')],
      }),
    };
    const pl = (...l) => device.createPipelineLayout({ bindGroupLayouts: l });
    const comp = (m, entryPoint, layout) => device.createComputePipelineAsync({ layout, compute: { module: m, entryPoint } });
    const [trace, adapt, display] = await Promise.all([
      comp(mTrace, 'trace_main', pl(this.layouts.frame, this.layouts.scene)),
      comp(mTrace, 'adapt_main', pl(this.layouts.frame)),
      this.initDisplay(mDisplay, mDenoise),
    ]);
    this.pipes = { trace, adapt, ...display, display: new Map() };
    await this.displayPipe(this.format);
    this.stats.shaderCompileMs = now() - tc;

    this.frameU = device.createBuffer({ size: 192, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    this.frameData = new ArrayBuffer(192);
    this.linear = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 1 });
    this.envSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'repeat', addressModeV: 'clamp-to-edge' });
    this.stats.initMs = now() - t0;
    this.emit('status', { text: `PROFIN Render ready (shaders ${(this.stats.shaderCompileMs / 1000).toFixed(1)} s)` });
    this.ready = true;
  }

  async displayPipe(format) {
    let p = this.pipes.display.get(format);
    if (!p) {
      p = await this.device.createRenderPipelineAsync({
        layout: this.dispFLayout,
        vertex: { module: this.mDisplay, entryPoint: 'vs_main' },
        fragment: { module: this.mDisplay, entryPoint: 'fs_main', targets: [{ format }] },
        primitive: { topology: 'triangle-list' },
      });
      this.pipes.display.set(format, p);
    }
    return p;
  }

  // ------------------------------------------------------------------ scene upload
  storage(data, label) {
    const size = align(Math.max(16, data.byteLength), 16);
    const b = this.device.createBuffer({ label, size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.device.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
    return b;
  }

  async setScene(cs) {
    const d = this.device, prev = this.scene;
    const G = cs.geometry, M = cs.materials, Lt = cs.lights;
    const gpu = (this.gpu ||= {});
    if (!prev || prev.geometry !== G) {
      validateBVH(G.nodes, G.nodeCount, G.triCount); // throws on a damaged tree: never upload it
      this.emit('status', { text: `Uploading ${G.triCount.toLocaleString()} triangles…` });
      for (const k of ['nodes', 'pos', 'attr', 'mat']) gpu[k]?.destroy();
      gpu.nodes = this.storage(G.nodes, 'bvh nodes');
      gpu.pos = this.storage(G.pos, 'tri_pos');
      gpu.attr = this.storage(G.attr, 'tri_attr');
      gpu.mat = this.storage(G.mat, 'tri_mat');
      this.stats.sceneBytes = G.nodes.byteLength + G.pos.byteLength + G.attr.byteLength + G.mat.byteLength;
    }
    // layer size: the quality's cap, but never larger than the biggest source image (no memory spent on upscaling)
    const cap = this.settings.textureSize || (PROFIN_QUALITY[this.settings.quality] || PROFIN_QUALITY.good).texture;
    const biggest = Math.max(1, ...M.textures.map((t) => Math.max(t.image.width || t.image.naturalWidth || 1, t.image.height || t.image.naturalHeight || 1)));
    const texSize = Math.max(64, Math.min(cap, 2 ** Math.ceil(Math.log2(biggest))));
    if (!prev || prev.materials !== M || this.texSize !== texSize) {
      gpu.materials?.destroy();
      gpu.materials = this.storage(M.data, 'materials');
      gpu.tex?.destroy();
      gpu.tex = await this.uploadTextures(M.textures, texSize);
      this.texSize = texSize;
    }
    gpu.lights?.destroy();
    gpu.lights = this.storage(Lt.data, 'lights');
    if (!prev || prev.lights?.env !== Lt.env) {
      for (const k of ['env', 'envMarg', 'envCond']) gpu[k]?.destroy();
      const E = Lt.env;
      gpu.env = d.createTexture({ size: [E.width, E.height], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
      d.queue.writeTexture({ texture: gpu.env }, E.data, { bytesPerRow: E.width * 8 }, [E.width, E.height]);
      gpu.envMarg = this.storage(E.marginal, 'env marginal');
      gpu.envCond = this.storage(E.conditional, 'env conditional');
    }
    this.sceneBG = d.createBindGroup({
      layout: this.layouts.scene,
      entries: [gpu.nodes, gpu.pos, gpu.attr, gpu.mat, gpu.materials, gpu.lights].map((b, i) => ({ binding: i, resource: { buffer: b } })).concat([
        { binding: 6, resource: gpu.tex.createView({ dimension: '2d-array' }) }, { binding: 7, resource: this.linear },
        { binding: 8, resource: gpu.env.createView() }, { binding: 9, resource: this.envSampler },
        { binding: 10, resource: { buffer: gpu.envMarg } }, { binding: 11, resource: { buffer: gpu.envCond } }]),
    });
    this.scene = cs;
    // LightMix slots for the groups present
    const slots = [...cs.groupsUsed].filter((g) => g >= 0 && g < MAX_GROUPS).sort((a, b) => a - b);
    const changed = slots.join() !== this.slots.join();
    this.slots = slots.length ? slots : [0];
    if (changed && this.W) this.allocate(this.W, this.H);
    if (!prev || prev.geometry !== G) this.forgetRate();
    this.stats.triangles = G.triCount; this.stats.bvhMs = G.bvhMs; this.stats.bvhNodes = G.nodeCount; this.stats.lights = Lt.count; this.stats.textures = M.textures.length;
    this.reset();
  }

  async uploadTextures(list, size) {
    const d = this.device;
    const layers = Math.max(1, list.length);
    const levels = Math.floor(Math.log2(size)) + 1;
    this.stats.textureBytes = Math.round((size * size * 4 * layers * 4) / 3);
    const tex = d.createTexture({ size: [size, size, layers], mipLevelCount: levels, format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT });
    if (!list.length) {
      d.queue.writeTexture({ texture: tex }, new Uint8Array([255, 255, 255, 255]), { bytesPerRow: 4 }, [1, 1]);
      return tex;
    }
    const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(size, size) : Object.assign(document.createElement('canvas'), { width: size, height: size });
    const g = cv.getContext('2d');
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    list.forEach((t, layer) => {
      for (let l = 0, s = size; l < levels; l++, s = Math.max(1, s >> 1)) {
        g.clearRect(0, 0, size, size);
        // Three's flipY: uv v = 0 is the bottom of the image → draw it upside down (row 0 = v 0)
        g.save();
        if (t.flipY) { g.translate(0, s); g.scale(1, -1); }
        g.drawImage(t.image, 0, 0, s, s);
        g.restore();
        d.queue.copyExternalImageToTexture({ source: cv, origin: [0, 0] }, { texture: tex, mipLevel: l, origin: [0, 0, layer] }, [s, s]);
      }
    });
    return tex;
  }

  // ------------------------------------------------------------------ render targets
  setSize(w, h) {
    w = Math.max(8, Math.round(w)); h = Math.max(8, Math.round(h));
    if (w === this.W && h === this.H) return;
    this.allocate(w, h);
    this.reset();
  }

  allocate(w, h) {
    const d = this.device;
    this.W = w; this.H = h;
    // a new size starts small again: the per-row cost measured at the old width (with converged tiles skipped)
    // can badly underestimate the new one, and an oversized first dispatch risks a GPU reset
    this.forgetRate();
    this.canvas.width = w; this.canvas.height = h;
    const n = w * h, S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const T = (this.targets ||= {});
    for (const k of ['accum', 'albedo', 'nd', 'moments', 'state', 'stateRead']) T[k]?.destroy();
    T.accum = d.createBuffer({ label: 'accum', size: n * 16 * this.slots.length, usage: S });
    T.albedo = d.createBuffer({ label: 'aov albedo', size: n * 16, usage: S });
    T.nd = d.createBuffer({ label: 'aov normal/depth', size: n * 16, usage: S });
    T.moments = d.createBuffer({ label: 'moments', size: n * 8, usage: S });
    // frame state (integrator.wgsl `fstate`): hidden cut-away groups, adaptive threshold, one flag per 16×16 tile
    this.tilesX = Math.ceil(w / 16); this.tilesY = Math.ceil(h / 16);
    const stateBytes = (4 + this.tilesX * this.tilesY) * 4;
    T.state = d.createBuffer({ label: 'frame state', size: stateBytes, usage: S });
    T.stateRead = d.createBuffer({ label: 'frame state readback', size: stateBytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    this.stateBusy = false;
    this.writeState(true);
    const B = (b) => ({ buffer: b });
    this.frameBG = d.createBindGroup({ layout: this.layouts.frame, entries: [this.frameU, T.accum, T.albedo, T.nd, T.moments, T.state].map((b, i) => ({ binding: i, resource: B(b) })) });
    const displayBytes = this.allocateDisplay(T);
    this.stats.gpuBytes = (n * (16 * this.slots.length + 16 + 16 + 8) + displayBytes) | 0;
  }

  // ------------------------------------------------------------------ display & denoise: pipelines and buffers
  /** Display/denoise pipelines (one bind-group layout per entry point: writable bindings may not alias). */
  async initDisplay(mDisplay, mDenoise) {
    const device = this.device, C = GPUShaderStage.COMPUTE, FR = GPUShaderStage.FRAGMENT;
    const buf = (binding, type, visibility = C) => ({ binding, visibility, buffer: { type } });
    const lay = (label, entries) => device.createBindGroupLayout({ label, entries });
    const ro = 'read-only-storage', rw = 'storage', un = 'uniform';
    Object.assign(this.layouts, {
      combine: lay('combine', [buf(0, un), buf(1, ro), buf(2, ro), buf(3, ro), buf(5, rw)]),
      stats: lay('stats', [buf(0, un), buf(2, ro), buf(3, ro), buf(6, rw), buf(7, ro)]),
      bloomDown: lay('bloom-down', [buf(0, un), buf(7, ro), buf(8, ro), buf(10, rw), buf(11, un)]),
      bloomUp: lay('bloom-up', [buf(10, rw), buf(11, un)]),
      dispF: lay('display-fragment', [buf(0, un, FR), buf(7, ro, FR), buf(8, ro, FR), buf(12, ro, FR)]),
      demod: lay('demod', [buf(0, un), buf(1, ro), buf(2, ro), buf(3, ro), buf(4, ro), buf(6, rw), buf(7, rw)]),
      atrous: lay('atrous', [buf(0, un), buf(5, ro), buf(6, rw), buf(9, ro)]),
      remod: lay('remod', [buf(0, un), buf(2, ro), buf(5, ro), buf(8, rw)]),
    });
    const pl = (l) => device.createPipelineLayout({ bindGroupLayouts: [l] });
    const comp = (m, entryPoint, l) => device.createComputePipelineAsync({ layout: pl(this.layouts[l]), compute: { module: m, entryPoint } });
    this.mDisplay = mDisplay;
    this.dispFLayout = pl(this.layouts.dispF);
    const U = GPUBufferUsage;
    this.dispU = device.createBuffer({ label: 'display uniforms', size: 256, usage: U.UNIFORM | U.COPY_DST });
    this.denU = Array.from({ length: 12 }, () => device.createBuffer({ size: 64, usage: U.UNIFORM | U.COPY_DST }));
    this.bloomU = Array.from({ length: 12 }, () => device.createBuffer({ size: 32, usage: U.UNIFORM | U.COPY_DST }));
    this.expo = device.createBuffer({ label: 'metering', size: 64, usage: U.STORAGE | U.COPY_DST | U.COPY_SRC });
    const [combine, stats, bloomDown, bloomUp, demod, atrous, remod] = await Promise.all([
      comp(mDisplay, 'combine_main', 'combine'), comp(mDisplay, 'stats_main', 'stats'),
      comp(mDisplay, 'bloom_down_main', 'bloomDown'), comp(mDisplay, 'bloom_up_main', 'bloomUp'),
      comp(mDenoise, 'demod_main', 'demod'), comp(mDenoise, 'atrous_main', 'atrous'), comp(mDenoise, 'remod_main', 'remod'),
    ]);
    return { combine, stats, bloomDown, bloomUp, demod, atrous, remod };
  }

  /**
   * Display/denoise targets for the current size: A, B (vec4f images; the packed denoise ping-pong reuses them),
   * G (denoise guide, 4 × u32), bloom (half-resolution mip chain). Returns the bytes allocated.
   * Chain: combine → A · demod A → B(packed) + G · à-trous B→A, A→B, … · remod → the other one (vec4f) · stats,
   * glare and the fragment pass read that final image.
   */
  allocateDisplay(T) {
    const d = this.device, W = this.W, H = this.H, n = W * H;
    const S = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    this.displayAlloc = (this.displayAlloc || 0) + 1; // running display jobs notice and stop
    for (const k of ['A', 'B', 'G', 'bloom']) T[k]?.destroy();
    T.A = d.createBuffer({ label: 'image A', size: n * 16, usage: S });
    T.B = d.createBuffer({ label: 'image B', size: n * 16, usage: S });
    T.G = d.createBuffer({ label: 'denoise guide', size: n * 16, usage: S });
    // bloom levels: 1/2, 1/4, … (5 levels, never smaller than 4 px)
    const levels = [];
    let off = 0;
    for (let l = 0, w = W, h = H; l < 5; l++) {
      w = Math.max(1, Math.ceil(w / 2)); h = Math.max(1, Math.ceil(h / 2));
      if (l > 0 && (w < 4 || h < 4)) break;
      levels.push({ w, h, off });
      off += w * h;
    }
    this.bloomLevels = levels;
    T.bloom = d.createBuffer({ label: 'bloom', size: Math.max(16, off * 16), usage: S });
    const B = (b) => ({ buffer: b });
    const bg = (layout, list) => d.createBindGroup({ layout: this.layouts[layout], entries: list.map(([i, b]) => ({ binding: i, resource: B(b) })) });
    const other = { A: T.B, B: T.A };
    this.dispBG = {
      combine: bg('combine', [[0, this.dispU], [1, T.accum], [2, T.albedo], [3, T.nd], [5, T.A]]),
      stats: { A: bg('stats', [[0, this.dispU], [2, T.albedo], [3, T.nd], [6, this.expo], [7, T.A]]), B: bg('stats', [[0, this.dispU], [2, T.albedo], [3, T.nd], [6, this.expo], [7, T.B]]) },
      frag: { A: bg('dispF', [[0, this.dispU], [7, T.A], [8, this.expo], [12, T.bloom]]), B: bg('dispF', [[0, this.dispU], [7, T.B], [8, this.expo], [12, T.bloom]]) },
      down: [], up: [],
    };
    // bloom passes: down 0 (image → level 0), down l (level l−1 → l); up l (level l+1 → l), coarse to fine
    const bu = (i, src, dst, first) => {
      d.queue.writeBuffer(this.bloomU[i], 0, new Uint32Array([src.w, src.h, src.off, first ? 1 : 0, dst.w, dst.h, dst.off, 0]));
      return this.bloomU[i];
    };
    levels.forEach((L, l) => {
      const u = bu(l, l ? levels[l - 1] : { w: W, h: H, off: 0 }, L, l === 0);
      this.dispBG.down.push({ A: bg('bloomDown', [[0, this.dispU], [7, T.A], [8, this.expo], [10, T.bloom], [11, u]]), B: bg('bloomDown', [[0, this.dispU], [7, T.B], [8, this.expo], [10, T.bloom], [11, u]]), w: L.w, h: L.h });
    });
    for (let l = levels.length - 2; l >= 0; l--) {
      const u = bu(6 + l, levels[l + 1], levels[l], false);
      this.dispBG.up.push({ bg: bg('bloomUp', [[10, T.bloom], [11, u]]), w: levels[l].w, h: levels[l].h });
    }
    // denoise: demod A → B(packed) + G; iteration i reads (i even ? B : A) and writes the other; remod from the
    // last result into the other buffer (vec4f)
    this.denBG = {
      demod: bg('demod', [[0, this.denU[0]], [1, T.A], [2, T.albedo], [3, T.nd], [4, T.moments], [6, T.B], [7, T.G]]),
      iter: Array.from({ length: 8 }, (_, i) => bg('atrous', [[0, this.denU[1 + i]], [5, i % 2 === 0 ? T.B : T.A], [6, i % 2 === 0 ? T.A : T.B], [9, T.G]])),
      remod: { A: bg('remod', [[0, this.denU[9]], [2, T.albedo], [5, T.A], [8, other.A]]), B: bg('remod', [[0, this.denU[9]], [2, T.albedo], [5, T.B], [8, other.B]]) },
    };
    return n * 48 + off * 16;
  }

  // ------------------------------------------------------------------ camera, settings, LightMix
  setCamera(c) {
    const C = this.cam;
    if (c.position) C.position = vec(c.position);
    if (c.quaternion) C.quaternion = quat(c.quaternion);
    for (const k of ['fov', 'focusDistance', 'aperture']) if (c[k] !== undefined) C[k] = c[k];
    if (c.shift !== undefined) C.shift = [Number(c.shift?.[0]) || 0, Number(c.shift?.[1]) || 0]; // shift lens (two-point perspective)
    this.reset();
  }

  setSettings(patch) {
    const before = { ...this.settings };
    Object.assign(this.settings, patch);
    const renderKeys = ['quality', 'samples', 'maxBounces', 'clamp', 'rrDepth'];
    if (renderKeys.some((k) => k in patch && patch[k] !== before[k])) this.reset();
    else this.dirty = true;
    // adaptive sampling switched or retuned: continue with every tile sampling again
    if (['adaptive', 'adaptiveError', 'adaptiveMin'].some((k) => k in patch && patch[k] !== before[k])) { this.converged = false; this.done = false; this.writeState(true); if (this.running) this.kick(); }
  }

  /**
   * LightMix [{ on, intensity, tint: [r, g, b] }] by light group. Display-only: re-runs combine → denoise →
   * display on the accumulated buffers, no re-render. `interactive` (slider drags): the fast denoiser is used
   * until the changes stop, then the final one.
   */
  setLightMix(list, { interactive = false } = {}) {
    list.forEach((m, i) => { if (i < MAX_GROUPS && m) this.mix[i] = { on: m.on !== false, intensity: m.intensity ?? 1, tint: m.tint || [1, 1, 1] }; });
    this.displayChanged(interactive);
  }

  /** Display-only settings (ev, autoExposure, whiteBalance, tonemap, contrast, saturation, highlights, glare, vignette, grain, chroma, denoise). */
  setDisplay(patch, { interactive = false } = {}) {
    Object.assign(this.settings, patch);
    this.displayChanged(interactive);
  }

  displayChanged(interactive) {
    this.dirty = true;
    this._adapt = 1; // re-meter at once
    if (interactive) this._fastUntil = now() + 400;
    clearTimeout(this._finalTimer);
    if (!this.running || this.done || this.samples >= this.target()) {
      this.present();
      if (interactive) this._finalTimer = setTimeout(() => { this._fastUntil = 0; this._adapt = 1; this.present(); }, 450);
    }
  }

  target() { return this.settings.samples || (PROFIN_QUALITY[this.settings.quality] || PROFIN_QUALITY.good).samples; }
  bounces() { return Number.isFinite(this.settings.maxBounces) ? this.settings.maxBounces : (PROFIN_QUALITY[this.settings.quality] || PROFIN_QUALITY.good).bounces; }

  reset() {
    this.samples = 0; this.row = 0; this.passesSubmitted = 0; this.gen++; this.frame = (this.frame + 7919) >>> 0;
    this.needPreview = true; this.done = false; this.t0 = now(); this.dirty = true; this.rateT0 = 0;
    this.converged = false; this.activeTiles = this.tilesX * this.tilesY; this.previewRow = 0;
    // every tile samples again: size dispatches from the cost with no tile skipped
    if (this.rowMsFull) { this.rowMs = this.rowMsFull; this.rows = this.rowsFor(this.rowMs); }
    if (this.targets?.state) this.writeState(true);
    if (this.running) this.kick();
  }

  // ------------------------------------------------------------------ progressive loop
  start() {
    if (!this.ready) return;
    if (!this.running) this.forgetRate(); // a (re)start begins with a tiny strip, sizes grow from measured times
    this.running = true;
    this.kick();
    this.presentLoop();
  }
  stop() { this.running = false; }
  /** Wait for submitted GPU work (used before readbacks / benchmarks). */
  async idle() { await this.device.queue.onSubmittedWorkDone(); }

  kick() { if (!this.ticking) { this.ticking = true; this.schedule(); } }
  schedule() {
    // hidden pages throttle timers to 1/s: chain through a message port instead (not throttled)
    if (typeof document !== 'undefined' && document.hidden) {
      const ch = (this.port ||= new MessageChannel());
      ch.port1.onmessage = () => this.tick();
      ch.port2.postMessage(0);
    } else setTimeout(() => this.tick(), 0);
  }

  writeFrame(tileY0, tileRows, block, overwrite) {
    const f = new Float32Array(this.frameData), u = new Uint32Array(this.frameData), i = new Int32Array(this.frameData);
    const C = this.cam, q = C.quaternion;
    const right = rotate(q, [1, 0, 0]), up = rotate(q, [0, 1, 0]), fwd = rotate(q, [0, 0, -1]);
    f.set(C.position, 0); f[3] = Math.tan((C.fov * Math.PI) / 360);
    f.set(right, 4); f[7] = this.W / this.H;
    f.set(up, 8); f[11] = (C.aperture || 0) * 0.5;
    f.set(fwd, 12); f[15] = Math.max(0.01, C.focusDistance || 1);
    u[16] = this.W; u[17] = this.H; u[18] = this.frame; u[19] = tileY0;
    u[20] = tileRows; u[21] = this.bounces(); u[22] = this.scene.lights.count; u[23] = this.slots.length;
    f[24] = this.settings.clamp || 0; f[25] = this.scene.lights.env.intensity; f[26] = this.scene.lights.env.rotation; u[27] = this.scene.lights.env.average > 0 ? 1 : 0;
    f.set(this.scene.lights.background.color, 28); u[31] = this.scene.lights.background.mode;
    f[32] = this.texSize || 1024; u[33] = this.settings.rrDepth; u[34] = block; u[35] = overwrite;
    for (let g = 0; g < MAX_GROUPS; g++) i[36 + g] = this.slots.indexOf(g);
    f[44] = C.shift?.[0] || 0; f[45] = C.shift?.[1] || 0; f[46] = 0; f[47] = 0; // lens shift (frame widths / heights)
    this.device.queue.writeBuffer(this.frameU, 0, this.frameData);
  }

  // Pipelined: up to two dispatches are in flight, so the GPU never idles while the browser delivers the
  // completion of the previous one (that notification has a latency floor of ~10–20 ms on some systems).
  // Rows per dispatch follow the measured throughput so each dispatch takes about settings.budgetMs.
  async tick() {
    if (!this.running || !this.scene || !this.W || this.lost) { this.ticking = false; return; }
    const d = this.device, target = this.target();
    const canSubmit = this.needPreview || (this.passesSubmitted < target && !this.converged);
    if (canSubmit) {
      const enc = d.createCommandEncoder();
      let rows, block = 1, endsPass = false, preview = false, readState = false;
      if (this.needPreview) {
        // whole image at 1/4 resolution, so the view updates at once after a camera change (in strips at large sizes)
        preview = true; block = 4;
        const y0 = this.previewRow || 0;
        rows = Math.min(this.previewRows(), this.H - y0);
        this.writeFrame(y0, rows, 4, 1);
        this.previewRow = y0 + rows;
        if (this.previewRow >= this.H) { this.needPreview = false; this.previewRow = 0; }
      } else {
        rows = Math.min(this.rows, this.H - this.row);
        readState = this.row === 0 && this.adaptDue();
        this.writeFrame(this.row, rows, 1, this.passesSubmitted === 0 ? 1 : 0);
        this.row += rows;
        if (this.row >= this.H) { this.row = 0; this.passesSubmitted++; this.frame = (this.frame + 1) >>> 0; endsPass = true; }
      }
      const p = enc.beginComputePass();
      if (readState) {
        // adaptive sampling: re-evaluate the tile errors at the start of a pass (they see every earlier pass)
        p.setPipeline(this.pipes.adapt); p.setBindGroup(0, this.frameBG); p.dispatchWorkgroups(this.tilesX, this.tilesY);
      }
      p.setPipeline(this.pipes.trace);
      p.setBindGroup(0, this.frameBG);
      p.setBindGroup(1, this.sceneBG);
      p.dispatchWorkgroups(Math.ceil(this.W / block / 8), Math.ceil(rows / block / 8));
      p.end();
      const T = this.targets;
      if (readState && !this.stateBusy) enc.copyBufferToBuffer(T.state, 0, T.stateRead, 0, T.state.size);
      d.queue.submit([enc.finish()]);
      if (readState && !this.stateBusy) this.readActive(T.stateRead, this.gen);
      this.inflight.push({ done: d.queue.onSubmittedWorkDone(), rows: preview ? 0 : rows, endsPass, preview, gen: this.gen });
    }
    if (this.inflight.length >= 2 || (!canSubmit && this.inflight.length)) {
      const e = this.inflight.shift();
      await e.done;
      if (e.gen === this.gen) this.completed(e);
    }
    if (!canSubmit && !this.inflight.length) {
      this.ticking = false;
      if (!this.done && (this.samples >= target || this.converged)) {
        this.done = true;
        this.dirty = true;
        this.present();
        this.emit('done', { samples: this.samples, seconds: (now() - this.t0) / 1000 });
      }
      return;
    }
    const tn = now();
    // animation frames can be paused while the page is still on screen (embedded views): present from here too
    if (this.dirty && typeof document !== 'undefined' && !document.hidden && tn - (this._lastPresent || 0) > 1000) this.present();
    if (!this._lastProgress || tn - this._lastProgress > 250) {
      this._lastProgress = tn;
      this.emit('progress', { samples: this.samples, target, seconds: (tn - this.t0) / 1000, msPerPass: this.rowMs ? this.rowMs * this.H : 0, active: this.activeTiles / (this.tilesX * this.tilesY) });
    }
    this.schedule();
  }

  // ------------------------------------------------------------------ adaptive sampling & cut-away mask
  adaptiveParams() {
    const q = ADAPTIVE[this.settings.quality] || ADAPTIVE.good;
    return { error: this.settings.adaptiveError ?? q.error, min: this.settings.adaptiveMin ?? q.min };
  }
  /** Run the tile-error pass before this pass? (every 2 passes once the minimum sample count is reached) */
  adaptDue() {
    if (!this.settings.adaptive || !this.pipes.adapt) return false;
    const k = this.passesSubmitted, { min } = this.adaptiveParams();
    return k >= min && k < this.target() && (k - min) % 2 === 0;
  }
  /** Frame-state header (hidden cut-away groups, threshold); tiles = true also marks every tile as sampling. */
  writeState(tiles) {
    const T = this.targets;
    if (!T?.state) return;
    const n = tiles ? 4 + this.tilesX * this.tilesY : 4;
    const a = new Uint32Array(n), f = new Float32Array(a.buffer);
    a[0] = this.hideMask >>> 0; f[1] = this.settings.adaptive ? this.adaptiveParams().error : 0;
    if (tiles) a.fill(1, 4);
    this.device.queue.writeBuffer(T.state, 0, a);
  }
  async readActive(buf, gen) {
    this.stateBusy = true;
    try {
      await buf.mapAsync(GPUMapMode.READ);
      const a = new Uint32Array(buf.getMappedRange(), 16);
      let active = 0;
      for (let i = 0; i < a.length; i++) active += a[i] ? 1 : 0;
      buf.unmap();
      if (gen === this.gen) {
        this.activeTiles = active;
        if (!active) this.converged = true;
      }
    } catch { /* buffer replaced by allocate() */ }
    if (buf === this.targets?.stateRead) this.stateBusy = false;
  }
  /**
   * Cut-away walls without a BVH rebuild: bit k − 1 hides the triangles compiled with mesh.userData.profinCut = k
   * (k = 1…32). Restarts the accumulation when the mask changes.
   */
  setHidden(mask) {
    mask >>>= 0;
    if (mask === this.hideMask) return;
    this.hideMask = mask;
    this.reset();
  }

  /** Forget the measured cost (new scene or restart): the next strip is tiny (≤ 1/16 of the frame). */
  forgetRate() {
    this.rowMs = 0; this.rowMsFull = 0; this.rateT0 = 0;
    this.rows = this.firstRows();
  }
  firstRows() { return Math.max(8, Math.min(Math.floor(40960 / Math.max(1, this.W) / 8) * 8, Math.floor((this.H || 0) / 16 / 8) * 8)); }
  /**
   * Rows per dispatch for a measured cost per row: about settings.budgetMs per dispatch (3× while the page is hidden),
   * never more than a third of MAX_SUBMIT_MS, and never more than MAX_SUBMIT_MS × 0.8 even if every tile of the strip
   * still samples (adaptive sampling makes the measured cost drop while tiles converge).
   */
  rowsFor(rowMs) {
    const hidden = typeof document !== 'undefined' && document.hidden;
    const budget = Math.min((this.settings.budgetMs || 40) * (hidden ? 3 : 1), MAX_SUBMIT_MS / 3);
    let rows = budget / Math.max(rowMs, 1e-4);
    if (this.rowMsFull) rows = Math.min(rows, (MAX_SUBMIT_MS * 0.8) / this.rowMsFull);
    return Math.max(8, Math.min(this.H, Math.floor(rows / 8) * 8));
  }
  /** Full-resolution rows per preview strip (1/4-resolution pass, ≈ 1/12 of the full cost per row). */
  previewRows() {
    const r = this.rowMsFull ? (MAX_SUBMIT_MS * 0.4) / (this.rowMsFull / 12) : 5e5 / Math.max(1, this.W);
    return Math.max(32, Math.floor(r / 32) * 32);
  }

  completed(e) {
    const t = now();
    this.dirty = true;
    if (e.endsPass) this.samples++;
    if (e.preview) return;
    // throughput over windows of ~300 ms of continuous work
    if (!this.rateT0) { this.rateT0 = t; this.rateRows = 0; return; }
    this.rateRows += e.rows;
    if (t - this.rateT0 > 300 && this.rateRows > 0) {
      const perRow = (t - this.rateT0) / this.rateRows;
      this.rowMs = this.rowMs ? this.rowMs * 0.5 + perRow * 0.5 : perRow;
      if (this.activeTiles >= this.tilesX * this.tilesY) this.rowMsFull = this.rowMs;
      this.rows = Math.min(this.rowsFor(this.rowMs), Math.max(8, this.rows * 2)); // grow at most 2× per measurement
      this.rateT0 = t; this.rateRows = 0;
    }
  }

  presentLoop() {
    if (this._raf || typeof requestAnimationFrame === 'undefined') return;
    const loop = () => {
      this._raf = 0;
      if (!this.running) return;
      const t = now();
      // present after each preview or completed pass, at most ~8 times a second while sampling;
      // Live light (settings.live): every preview strip, then every denoiseEvery-th sample (8), each one denoised
      const every = this.settings.live ? this.settings.denoiseEvery || 8 : 0;
      const due = every ? this.samples < 2 || this.done || (this.samples % every === 0 && this.samples !== this._presentedAt)
        : !this._lastPresent || t - this._lastPresent > (this.samples < 2 ? 30 : this.samples < 16 ? 150 : 400) || this.done;
      if (this.dirty && due) { this._presentedAt = this.samples; this.present(); }
      this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------------ display
  /** Display uniforms (DisplayU in display.wgsl, 256 bytes). onlySlot ≥ 0: that slot alone at weight 1 (elements). */
  writeDisplay(mode = 0, onlySlot = -1, adapt = 1) {
    const buf = new ArrayBuffer(256), f = new Float32Array(buf), u = new Uint32Array(buf);
    const S = this.settings, L0 = this.bloomLevels?.[0];
    u[0] = this.W; u[1] = this.H; u[2] = this.slots.length; u[3] = mode;
    f[4] = (S.exposure ?? 1) * 2 ** (S.ev || 0); u[5] = S.autoExposure ? 1 : 0; f[6] = S.key ?? 0.18; u[7] = TONEMAPS[S.tonemap] ?? 0;
    f[8] = S.saturation ?? 1; f[9] = S.contrast ?? 1; f[10] = S.highlights ?? 0; f[11] = S.glare ?? 0;
    f[12] = S.vignette ?? 0; f[13] = Math.tan(((this.cam.fov || 40) * Math.PI) / 360); f[14] = this.W / this.H; f[15] = adapt;
    // white balance: Kelvin (number), 'auto', a 3 × 3 matrix, or legacy per-channel multipliers [r, g, b]
    const wb = S.whiteBalance;
    let M = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], auto = 0;
    if (wb === 'auto') auto = 0.8;
    else if (typeof wb === 'number') M = whiteBalanceMatrix(wb);
    else if (Array.isArray(wb) && Array.isArray(wb[0])) M = wb;
    else if (Array.isArray(wb) && wb.length === 3) M = [[wb[0], 0, 0], [0, wb[1], 0], [0, 0, wb[2]]];
    M.forEach((r, i) => f.set(r, 16 + i * 4));
    f[19] = auto;
    f[23] = S.grain ?? 0; f[27] = S.chroma ?? 0; // film grain and lens fringing ride in the unused w of the WB rows
    u[28] = L0 ? L0.w : 0; u[29] = L0 ? L0.h : 0; u[30] = this.bloomLevels?.length || 0; u[31] = this.frame;
    this.slots.forEach((g, k) => {
      const m = this.mix[g] || { on: true, intensity: 1, tint: [1, 1, 1] };
      const w = onlySlot >= 0 ? (k === onlySlot ? 1 : 0) : m.on ? m.intensity : 0;
      const tint = onlySlot >= 0 ? [1, 1, 1] : m.tint;
      f[32 + k * 4] = w * tint[0]; f[33 + k * 4] = w * tint[1]; f[34 + k * 4] = w * tint[2];
    });
    this.device.queue.writeBuffer(this.dispU, 0, buf);
  }

  /**
   * Display work as a list of small steps: { cost (pixel-taps), write?() (uniforms for this step), encode(pass) }.
   *   mode: 0 beauty · 1 albedo · 2 normal · 3 depth;  slot ≥ 0: one LightMix slot alone
   *   denoise: on/off;  final: the stronger 5 × 5 filter (default once the render is done and no slider is moving)
   *   lock: keep the current exposure / white balance metering (render elements match the beauty)
   * maxCost: heavy passes are cut into row bands of at most this many pixel-taps, so that `runDisplay` can submit
   * them separately (no single GPU submit may run long on integrated GPUs: the OS resets a hung GPU after ~2 s).
   */
  displayPlan({ mode = 0, slot = -1, denoise = this.settings.denoise, final, lock = false } = {}, maxCost = Infinity) {
    const S = this.settings, W = this.W, H = this.H, d = this.device;
    if (final === undefined) final = !!this.done && now() > (this._fastUntil || 0);
    let adapt = 1;
    if (!lock && mode === 0) {
      adapt = this._expoGen === this.gen && this._adapt !== 1 ? 0.5 : 1;
      this._expoGen = this.gen; this._adapt = 0.5;
    }
    const steps = [];
    const n = W * H, gx = Math.ceil(W / 8);
    steps.push({ cost: n * this.slots.length, write: () => this.writeDisplay(mode, slot, adapt), encode: (p) => { p.setPipeline(this.pipes.combine); p.setBindGroup(0, this.dispBG.combine); p.dispatchWorkgroups(Math.ceil(n / 256)); } });
    let out = 'A';
    if (denoise && mode === 0 && this.samples >= 1) {
      const iters = 5, kernel = final ? 5 : 3;
      const lensR = (this.cam.aperture || 0) * 0.5, tanH = Math.tan(((this.cam.fov || 40) * Math.PI) / 360);
      const uni = (i, y0) => {
        const b = new ArrayBuffer(64), uu = new Uint32Array(b), ff = new Float32Array(b);
        uu[0] = W; uu[1] = H; uu[2] = i >= 1 && i <= iters ? 1 << (i - 1) : 1; uu[3] = i;
        ff[4] = S.denoiseSigmaL ?? 4; ff[5] = S.denoiseSigmaN ?? 128; ff[6] = S.denoiseSigmaZ ?? 0.005; uu[7] = kernel;
        ff[8] = (lensR * H) / (2 * tanH); ff[9] = Math.max(0.01, this.cam.focusDistance || 1); ff[10] = S.denoiseFirefly ?? 3; ff[11] = this.samples;
        uu[12] = y0;
        d.queue.writeBuffer(this.denU[i === iters + 1 ? 9 : i], 0, b);
      };
      // one kernel pass in row bands (multiples of 8 rows), each band a step with its own y0
      const banded = (i, tapsPerPx, pipe, bg) => {
        const rows = Math.max(8, Math.min(H, Math.floor(maxCost / (W * tapsPerPx) / 8) * 8));
        for (let y0 = 0; y0 < H; y0 += rows) {
          const r = Math.min(rows, H - y0);
          steps.push({ cost: W * r * tapsPerPx, ukey: i, write: () => uni(i, y0), encode: (p) => { p.setPipeline(pipe); p.setBindGroup(0, bg); p.dispatchWorkgroups(gx, Math.ceil(r / 8)); } });
        }
      };
      banded(0, 30, this.pipes.demod, this.denBG.demod);
      for (let i = 0; i < iters; i++) banded(i + 1, kernel * kernel * 2, this.pipes.atrous, this.denBG.iter[i]);
      const last = iters % 2 === 1 ? 'A' : 'B';
      banded(iters + 1, 3, this.pipes.remod, this.denBG.remod[last]);
      out = last === 'A' ? 'B' : 'A';
    }
    if (!lock || mode === 3) steps.push({ cost: 16384 * 4, encode: (p) => { p.setPipeline(this.pipes.stats); p.setBindGroup(0, this.dispBG.stats[out]); p.dispatchWorkgroups(1); } });
    if (mode === 0 && (S.glare ?? 0) > 0 && this.bloomLevels.length) {
      for (const L of this.dispBG.down) steps.push({ cost: L.w * L.h * 16, encode: (p) => { p.setPipeline(this.pipes.bloomDown); p.setBindGroup(0, L[out]); p.dispatchWorkgroups(Math.ceil(L.w / 8), Math.ceil(L.h / 8)); } });
      for (const L of this.dispBG.up) steps.push({ cost: L.w * L.h * 36, encode: (p) => { p.setPipeline(this.pipes.bloomUp); p.setBindGroup(0, L.bg); p.dispatchWorkgroups(Math.ceil(L.w / 8), Math.ceil(L.h / 8)); } });
    }
    return { steps, out };
  }

  /** Encode the whole display into one command encoder (small images only; see runDisplay). */
  encodeDisplay(enc, view, pipe, opts = {}) {
    const { steps, out } = this.displayPlan(opts);
    for (const s of steps) s.write?.();
    const p = enc.beginComputePass();
    for (const s of steps) s.encode(p);
    p.end();
    const r = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
    r.setPipeline(pipe); r.setBindGroup(0, this.dispBG.frag[out]); r.draw(3); r.end();
  }

  /**
   * Run the display in chunks of ≤ `DISPLAY_CHUNK` pixel-taps per submit, waiting for the GPU between chunks, then
   * draw into `getView()` (+ `after(enc)`, e.g. a readback copy). Serialised: display buffers are shared.
   */
  runDisplay(getView, pipe, opts = {}, after = null) {
    const job = async () => {
      if (this.lost || !this.dispBG) return;
      const d = this.device, alloc = this.displayAlloc;
      const { steps, out } = this.displayPlan(opts, DISPLAY_CHUNK);
      for (let i = 0; i < steps.length;) {
        let cost = 0;
        const used = new Set();
        const enc = d.createCommandEncoder();
        const p = enc.beginComputePass();
        // uniforms are written right before the submit that uses them (queue order keeps bands apart)
        for (; i < steps.length && (cost === 0 || cost + steps[i].cost <= DISPLAY_CHUNK); i++) {
          // a step that rewrites a uniform already used in this chunk must go into the next one
          if (cost > 0 && steps[i].ukey !== undefined && used.has(steps[i].ukey)) break;
          used.add(steps[i].ukey);
          steps[i].write?.(); steps[i].encode(p); cost += steps[i].cost;
        }
        p.end();
        d.queue.submit([enc.finish()]);
        if (i < steps.length) await d.queue.onSubmittedWorkDone();
        if (this.lost || alloc !== this.displayAlloc) return;
      }
      if (this.lost || alloc !== this.displayAlloc) return;
      const enc = d.createCommandEncoder();
      const r = enc.beginRenderPass({ colorAttachments: [{ view: getView(), loadOp: 'clear', storeOp: 'store', clearValue: { r: 0, g: 0, b: 0, a: 1 } }] });
      r.setPipeline(pipe); r.setBindGroup(0, this.dispBG.frag[out]); r.draw(3); r.end();
      after?.(enc);
      d.queue.submit([enc.finish()]);
    };
    const run = (this._displayQueue || Promise.resolve()).then(job, job);
    this._displayQueue = run.catch((e) => console.error('PROFIN Render display', e));
    return run;
  }

  present() {
    if (!this.ready || !this.scene || !this.W || this.lost) return;
    this.dirty = false;
    this._lastPresent = now();
    if (this._presentQueued) return; // one present waiting is enough; it reads the latest state when it runs
    this._presentQueued = true;
    this.runDisplay(() => { this._presentQueued = false; return this.context.getCurrentTexture().createView(); }, this.pipes.display.get(this.format))
      .finally(() => { this._presentQueued = false; });
  }

  /** Display the current image (or an element of it) into an RGBA8 buffer and read it back. */
  async readPixels(opts = {}) {
    const d = this.device, W = this.W, H = this.H;
    const pipe = await this.displayPipe('rgba8unorm');
    const tex = d.createTexture({ size: [W, H], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const bpr = align(W * 4, 256);
    const out = d.createBuffer({ size: bpr * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    // saved images always get the final denoiser
    await this.runDisplay(() => tex.createView(), pipe, { final: true, ...opts }, (enc) => enc.copyTextureToBuffer({ texture: tex }, { buffer: out, bytesPerRow: bpr }, [W, H]));
    await out.mapAsync(GPUMapMode.READ);
    const src = new Uint8Array(out.getMappedRange());
    const px = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) px.set(src.subarray(y * bpr, y * bpr + W * 4), y * W * 4);
    out.unmap(); out.destroy(); tex.destroy();
    return new ImageData(px, W, H);
  }

  static toPNG(img) {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    c.getContext('2d').putImageData(img, 0, 0);
    return c.toDataURL('image/png');
  }

  /** Wait until the target sample count is reached (or `samples` passes). */
  whenDone() {
    if (this.done) return Promise.resolve();
    if (this.lost) return Promise.reject(new Error('PROFIN Render: GPU device lost'));
    return new Promise((res, rej) => {
      const offs = [this.on('done', () => { offs.forEach((o) => o()); res(); }), this.on('lost', () => { offs.forEach((o) => o()); rej(new Error('PROFIN Render: GPU device lost')); })];
    });
  }

  /**
   * PNG data URL of the image at width × height. At the current render size this is instant; any other size is
   * rendered offscreen to `samples` (default: the samples reached so far, at least 16) and the view restored.
   */
  async snapshot({ width = this.W, height = this.H, samples } = {}) {
    width = Math.round(width); height = Math.round(height);
    if (width === this.W && height === this.H) return ProfinRenderer.toPNG(await this.readPixels());
    const keep = { W: this.W, H: this.H, samples: this.settings.samples, running: this.running };
    try {
      const want = samples || Math.max(16, this.samples);
      this.settings.samples = want;
      this.allocate(width, height);
      this.reset();
      if (!this.running) this.start();
      await this.whenDone();
      const url = ProfinRenderer.toPNG(await this.readPixels());
      this.settings.samples = keep.samples;
      this.allocate(keep.W, keep.H);
      this.running = keep.running;
      this.reset();
      return url;
    } finally {
      this.settings.samples = keep.samples;
    }
  }

  /**
   * Render elements of the current image as PNG data URLs, all with the beauty's exposure and look:
   * { beauty (denoised), noisy (same, no denoiser), albedo, normal, depth, groups: [{ group, image }] } — each
   * light group alone (denoised, at weight 1 × its tint off), so the groups show what each light contributes.
   */
  async renderElements() {
    const png = async (o) => ProfinRenderer.toPNG(await this.readPixels(o));
    const beauty = await png({ denoise: this.settings.denoise !== false }); // meters exposure first
    const lock = { lock: true };
    const noisy = await png({ ...lock, denoise: false });
    const groups = [];
    for (let k = 0; k < this.slots.length; k++) groups.push({ group: this.slots[k], image: await png({ ...lock, slot: k }) });
    return { beauty, noisy, albedo: await png({ mode: 1, lock: true }), normal: await png({ mode: 2, lock: true }), depth: await png({ mode: 3, lock: true }), groups };
  }

  /** Time `passes` full sample passes at the current size (ms per pass, GPU wall time). */
  async benchmark(passes = 4) {
    const wasRunning = this.running;
    this.running = false;
    while (this.ticking) await new Promise((r) => setTimeout(r, 5));
    await this.device.queue.onSubmittedWorkDone();
    const times = [];
    for (let i = 0; i < passes; i++) {
      let t = 0;
      for (let y = 0; y < this.H;) {
        const rows = Math.min(this.H - y, this.rows); // same strips as rendering (each submit stays short)
        this.writeFrame(y, rows, 1, i === 0 && y === 0 && this.samples === 0 ? 1 : 0);
        const enc = this.device.createCommandEncoder();
        const p = enc.beginComputePass();
        p.setPipeline(this.pipes.trace); p.setBindGroup(0, this.frameBG); p.setBindGroup(1, this.sceneBG);
        p.dispatchWorkgroups(Math.ceil(this.W / 8), Math.ceil(rows / 8)); p.end();
        const t0 = now();
        this.device.queue.submit([enc.finish()]);
        await this.device.queue.onSubmittedWorkDone();
        t += now() - t0;
        y += rows;
      }
      times.push(t);
      this.frame++;
    }
    this.reset();
    if (wasRunning) { this.running = true; this.kick(); }
    times.sort((a, b) => a - b);
    return { msPerPass: times[times.length >> 1], all: times, width: this.W, height: this.H };
  }

  dispose() {
    this.running = false; this.disposed = true;
    if (this._raf) cancelAnimationFrame(this._raf);
    for (const b of Object.values(this.gpu || {})) b?.destroy?.();
    for (const b of Object.values(this.targets || {})) b?.destroy?.();
    try { this.context?.unconfigure(); } catch { /* ignore */ }
    this.device?.destroy();
    this.ready = false;
  }
}
