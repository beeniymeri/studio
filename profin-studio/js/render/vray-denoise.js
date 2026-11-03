// PROFIN VRAY AI denoiser: Intel Open Image Denoise (vendor/oidn, oidn-web on WebGPU) with albedo and normal
// guides, so texture and edges stay sharp while the path-tracing grain goes. The guides are plain raster passes of
// the same scene from the render camera; the colour is the path tracer's raw linear HDR accumulation.
// All buffers are RGBA with rows bottom to top (WebGL read-back order); the result comes back the same way.
import * as THREE from 'three';

const WEIGHTS = new URL('../../vendor/oidn/weights/rt_hdr_alb_nrm.tza', import.meta.url).href;
let unet = null;
let idle = Promise.resolve(); // the running execution (shared: one network for every render)

/** Whether the AI denoiser can run here (WebGPU). */
export const aiDenoiseSupported = () => typeof navigator !== 'undefined' && !!navigator.gpu;

/** The network, loaded once (weights 1.8 MB, WebGPU pipelines compiled on first use). */
function loadUNet() {
  if (!unet) {
    unet = import('../../vendor/oidn/oidn.js')
      .then(({ initUNetFromURL }) => initUNetFromURL(WEIGHTS, undefined, { aux: true, hdr: true }))
      .catch((e) => { unet = null; throw e; });
  }
  return unet;
}

export class VrayDenoiser {
  constructor(renderer) {
    this.renderer = renderer;
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType });
    this.normalMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide });
    this.albedoMats = new Map();
  }

  /** Albedo material of a mesh material: its base colour and colour map, unlit. */
  albedoOf(m) {
    let a = this.albedoMats.get(m);
    if (!a) {
      a = new THREE.MeshBasicMaterial({ color: m.color || 0xffffff, map: m.map || null, side: THREE.DoubleSide, toneMapped: false });
      this.albedoMats.set(m, a);
    }
    a.color.copy(m.color || a.color);
    a.map = m.map || null;
    return a;
  }

  /** Renders the normal and albedo guides at the render size (Uint8 RGBA, rows bottom to top). */
  renderGuides(scene, camera, width, height) {
    const r = this.renderer, t = this.target;
    t.setSize(width, height);
    const saved = { bg: scene.background, env: scene.environment, override: scene.overrideMaterial, tm: r.toneMapping, rt: r.getRenderTarget(), clear: r.getClearColor(new THREE.Color()), alpha: r.getClearAlpha() };
    const hidden = [];
    scene.traverse((o) => { if (o.visible && (o.isLine || o.isPoints || o.isSprite)) { o.visible = false; hidden.push(o); } });
    scene.background = null;
    scene.environment = null;
    r.toneMapping = THREE.NoToneMapping;
    r.setClearColor(0x000000, 1);
    r.setRenderTarget(t);

    const read = () => { const d = new Uint8Array(width * height * 4); r.readRenderTargetPixels(t, 0, 0, width, height, d); return d; };
    scene.overrideMaterial = this.normalMat;
    r.clear();
    r.render(scene, camera);
    const normal = read();

    scene.overrideMaterial = null;
    const swapped = [];
    scene.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      swapped.push([o, o.material]);
      o.material = Array.isArray(o.material) ? o.material.map((m) => this.albedoOf(m)) : this.albedoOf(o.material);
    });
    r.clear();
    r.render(scene, camera);
    const albedo = read();
    for (const [o, m] of swapped) o.material = m;

    for (const o of hidden) o.visible = true;
    scene.background = saved.bg;
    scene.environment = saved.env;
    scene.overrideMaterial = saved.override;
    r.toneMapping = saved.tm;
    r.setClearColor(saved.clear, saved.alpha);
    r.setRenderTarget(saved.rt);
    return { normal, albedo };
  }

  /**
   * Denoises an HDR colour buffer (Float32 RGBA, modified in place). `scale` is the exposure that brings it to
   * display range (native OIDN's autoexposure; the web build has none): the network sees color·scale and the result
   * is scaled back. Resolves with the denoised Float32Array, or null if cancelled (a newer request or cancel()).
   */
  async run(color, width, height, scene, camera, scale = 1) {
    this.cancel();
    const job = (this.job = {});
    const result = new Promise((resolve) => { job.resolve = resolve; });
    const net = await loadUNet();
    // one execution at a time: oidn-web fails if a new one starts while the last GPU read-back is still pending, so
    // a cancelled execution runs to its end and its result is dropped
    await idle;
    if (this.job !== job) return null;
    const { normal, albedo } = this.renderGuides(scene, camera, width, height);
    if (scale !== 1) for (let i = 0; i < color.length; i++) color[i] *= scale;
    let finish;
    idle = new Promise((r) => { finish = r; });
    const watchdog = setTimeout(() => { finish(); job.resolve(null); }, 60000); // never leave the render waiting
    try {
      net.tileExecute({
        color: { data: color, width, height },
        albedo: { data: albedo, width, height },
        normal: { data: normal, width, height },
        done: (out) => {
          clearTimeout(watchdog);
          finish();
          if (this.job !== job) return;
          const d = out?.data ?? out;
          if (scale !== 1) for (let i = 0; i < d.length; i++) d[i] /= scale;
          job.resolve(d);
        },
        progress: () => {},
      });
    } catch (e) {
      clearTimeout(watchdog);
      finish();
      throw e;
    }
    return result;
  }

  cancel() {
    this.job?.resolve?.(null);
    this.job = null;
  }

  dispose() {
    this.cancel();
    this.target.dispose();
    this.normalMat.dispose();
    for (const m of this.albedoMats.values()) m.dispose();
    this.albedoMats.clear();
  }
}
