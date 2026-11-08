import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildDef, placementOf } from '../core/catalog.js';
import { appearance, texMapFor } from '../core/materials.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { proceduralTexture, proceduralNormal, NORMAL_STRENGTH, skyTexture, onTexturesReady } from '../core/textures.js';
import { requestPhoto, onPhotoApplied } from '../render/photo-materials.js';
import { buildRoom, wallFrame, projectOnWall, rid } from '../core/room.js';
import { Inference, boxCorners } from './inference.js';
import { Batcher, HIDDEN_LAYER } from './batching.js';
import { prebuild, WORKER_MIN } from '../core/engine-pool.js';
import { REGISTRY } from '../core/registry.js';

const DEG = Math.PI / 180;
const tmpV = new THREE.Vector3();

// All content lives under `root`, rotated so local coordinates are SketchUp's (mm, Z up).
export class Viewer {
  constructor(container, model) {
    this.container = container;
    this.model = model;
    this.listeners = new Set();
    this.lookup = (id) => model.definitions.get(id);

    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1;
    container.appendChild(r.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#e9edf0');
    this.root = new THREE.Group();
    this.root.rotation.x = -Math.PI / 2;
    this.scene.add(this.root);
    this.content = new THREE.Group();
    this.roomGroup = new THREE.Group();
    this.helpers = new THREE.Group();
    this.root.add(this.content, this.roomGroup, this.helpers);

    this.persp = new THREE.PerspectiveCamera(40, 1, 20, 200000);
    this.ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -100000, 200000);
    this.camera = this.persp;
    this.persp.position.set(4200, 3200, 5200);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.target.set(1600, 900, -600);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.zoomToCursor = true;
    this.controls.screenSpacePanning = true;
    this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };

    this.gizmo = new TransformControls(this.camera, r.domElement);
    this.gizmo.setSpace('local');
    this.gizmo.setSize(0.9);
    this.proxy = new THREE.Object3D();
    this.root.add(this.proxy);
    this.scene.add(this.gizmo);
    this.gizmo.addEventListener('dragging-changed', (e) => { this.controls.enabled = !e.value; this.onGizmoDrag(e.value); });
    this.gizmo.addEventListener('objectChange', () => this.onGizmoChange());

    this.sky = { preset: 'day', az: 135, el: 38, intensity: 1 };
    this.setupLights();
    this.setupGround();
    this.setSky();

    this.geoCache = new Map();
    this.matCache = new Map();
    this.templates = new Map();
    this.objects = new Map();
    this.wallObjs = new Map();
    this.selBoxes = [];
    this.anim = [];
    this.style = { mode: 'shaded', edges: true, shadows: true, textures: true, bevel: true };
    this.tool = 'select';
    this.snap = { grid: 10, angle: 15, enabled: true };
    this.wallT = 100;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.layers.enable(HIDDEN_LAYER); // the clones of batched units (js/view/batching.js) stay pickable
    this.pointer = new THREE.Vector2();
    this.placing = null;
    this.tape = null;
    this.wallDraw = null;
    this.paintKey = null;
    this.measures = new THREE.Group();
    this.helpers.add(this.measures);
    this.editCtx = null;
    this.batcher = new Batcher(this); // identical units drawn as InstancedMesh (large projects)
    this.cutaway = true;

    this.labelEl = this.makeLabel('dim-label');
    this.tapeLabel = this.makeLabel('dim-label tape');
    this.inference = new Inference(this); // endpoints, midpoints, faces and edge lines while placing, moving and drawing walls
    this.shiftDown = false;
    window.addEventListener('keydown', (e) => { if (e.key === 'Shift' && !this.shiftDown) { this.shiftDown = true; if (this.placing || this.gizmo.dragging || this.wallDraw) this.inference.lock(true); } });
    window.addEventListener('keyup', (e) => { if (e.key === 'Shift') { this.shiftDown = false; this.inference.lock(false); } });
    window.addEventListener('blur', () => { this.shiftDown = false; this.inference.lock(false); });

    this.bindPointer();
    this.wakeUntil = 0; this.lastDraw = 0; this.needsRender = true;
    for (const ev of ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'dblclick']) r.domElement.addEventListener(ev, () => this.wake(), { passive: true });
    window.addEventListener('keydown', () => this.wake(400));
    this.controls.addEventListener('change', () => { this.needsRender = true; });
    onTexturesReady(() => { this.needsRender = true; }); // a full-size texture replaced its preview
    onPhotoApplied(() => { this.needsRender = true; }); // a photographic material set landed
    this.gizmo.addEventListener('change', () => { this.needsRender = true; });
    new ResizeObserver(() => { this.resize(); this.needsRender = true; }).observe(container);
    this.resize();
    model.on((type, data) => { this.onModel(type, data); this.wake(); });
    this.rebuildAll(true);
    this.clock = new THREE.Clock();
    r.setAnimationLoop(() => this.frame());
  }
  makeLabel(cls) { const el = document.createElement('div'); el.className = cls; this.container.appendChild(el); return el; }
  /** Viewport colours for the light or dark interface: background, grid and ground shadow. */
  setTheme(dark) {
    this.dark = !!dark;
    if (this.scene.background?.isColor) this.scene.background.set(dark ? '#15181d' : '#e9edf0');
    const [a, b] = dark ? ['#3b434e', '#242a31'] : ['#c5ccd3', '#d8dde2'];
    const old = this.grid, grid = new THREE.GridHelper(20000, 200, a, b);
    grid.rotation.x = Math.PI / 2;
    grid.position.z = 0.3;
    grid.visible = old.visible;
    this.helpers.remove(old);
    old.geometry.dispose(); old.material.dispose();
    this.helpers.add(grid);
    this.grid = grid;
    this.ground.material.opacity = dark ? 0.35 : 0.15;
    this.needsRender = true;
  }
  on(fn) { this.listeners.add(fn); }
  emit(type, data = {}) { for (const fn of this.listeners) fn(type, data); }

  // ------------------------------------------------------------------ lights / sky
  setupLights() {
    this.hemi = new THREE.HemisphereLight('#ffffff', '#b9b2a6', 0.35);
    this.scene.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight('#fff6e8', 2.2));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -6000, right: 6000, top: 6000, bottom: -6000, near: 100, far: 30000 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 2;
    this.scene.add(sun, sun.target);
  }
  sunDirection() {
    const az = this.sky.az * DEG, el = this.sky.el * DEG;
    // azimuth measured in the model's plan: 0° = +X (red), 90° = +Y (green, towards the back wall)
    const m = new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), Math.sin(el));
    return new THREE.Vector3(m.x, m.z, -m.y).normalize(); // to world (Y up)
  }
  setSky(patch = {}) {
    Object.assign(this.sky, patch);
    const dir = this.sunDirection();
    this.scene.environment?.dispose?.();
    this.scene.environment = skyTexture(this.sky.preset, dir, this.sky.intensity);
    const c = this.contentCenter?.() || new THREE.Vector3();
    this.sun.position.copy(c).add(dir.clone().multiplyScalar(15000));
    this.sun.target.position.copy(c);
    const night = this.sky.preset === 'night', studio = this.sky.preset === 'studio';
    this.sun.intensity = night ? 0 : this.sky.preset === 'overcast' ? 0.4 : studio ? 1.2 : 2.2 * this.sky.intensity;
    this.sun.color.set(this.sky.preset === 'sunset' ? '#ffb27a' : '#fff6e8');
  }
  contentCenter() {
    const b = this.contentBounds?.();
    if (!b) return new THREE.Vector3();
    return this.root.localToWorld(new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, 0));
  }

  setupGround() {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(80000, 80000), new THREE.ShadowMaterial({ opacity: 0.15 }));
    ground.receiveShadow = true;
    ground.position.z = -0.5;
    ground.userData.ground = true;
    this.root.add(ground);
    this.ground = ground;
    const axes = new THREE.Group();
    const mk = (color, dir) => {
      axes.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), dir.clone().multiplyScalar(20000)]), new THREE.LineBasicMaterial({ color })));
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), dir.clone().multiplyScalar(-20000)]), new THREE.LineDashedMaterial({ color, dashSize: 60, gapSize: 60, transparent: true, opacity: 0.6 }));
      l.computeLineDistances();
      axes.add(l);
    };
    mk('#d22', new THREE.Vector3(1, 0, 0)); mk('#1a1', new THREE.Vector3(0, 1, 0)); mk('#22d', new THREE.Vector3(0, 0, 1));
    axes.position.z = 1;
    this.axes = axes;
    const grid = new THREE.GridHelper(20000, 200, '#c5ccd3', '#d8dde2');
    grid.rotation.x = Math.PI / 2;
    grid.position.z = 0.3;
    grid.visible = false;
    this.grid = grid;
    this.helpers.add(axes, grid);
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h || this.fixedSize) return; // a render at a fixed output size keeps its own resolution
    this.renderer.setSize(w, h);
    this.persp.aspect = w / h;
    this.persp.updateProjectionMatrix();
    this.updateOrtho();
    this.emit('resize');
  }
  updateOrtho() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const half = Math.tan((this.persp.fov * DEG) / 2) * this.persp.position.distanceTo(this.controls.target);
    Object.assign(this.ortho, { left: -half * (w / h), right: half * (w / h), top: half, bottom: -half });
    this.ortho.updateProjectionMatrix();
  }

  // ------------------------------------------------------------------ materials & geometry
  material(key, darken = 1, texOverride) {
    const mode = this.style.mode;
    const ck = `${key}|${darken}|${texOverride || ''}|${mode}|${this.style.textures}`;
    let m = this.matCache.get(ck);
    if (m) return m;
    const a = appearance(key);
    const tex = texOverride || a.tex;
    if (mode === 'mono') m = new THREE.MeshStandardMaterial({ color: '#f1f1f1', roughness: 0.9 });
    else {
      const useTex = tex && this.style.textures;
      const params = { color: useTex ? new THREE.Color('#ffffff').multiplyScalar(darken) : new THREE.Color(a.color).multiplyScalar(darken), roughness: a.roughness ?? 0.7, metalness: a.metalness ?? 0, envMapIntensity: 1 };
      if (useTex) {
        params.map = proceduralTexture(tex, a.color);
        const s = NORMAL_STRENGTH[tex];
        if (s) { params.normalMap = proceduralNormal(tex, a.color); params.normalScale = new THREE.Vector2(s, s); }
      }
      if (a.image && this.style.textures) { params.map = this.imageTexture(a); params.color = new THREE.Color('#ffffff').multiplyScalar(darken); }
      if (a.emissive) { params.emissive = new THREE.Color(a.emissive); params.emissiveIntensity = a.emissiveIntensity ?? 1; }
      const fabric = tex === 'fabric' || /fabric|leather/i.test(a.name || '');
      if (a.clearcoat || a.transmission || fabric) {
        m = new THREE.MeshPhysicalMaterial({ ...params, clearcoat: a.clearcoat || 0, clearcoatRoughness: 0.08 });
        if (fabric) Object.assign(m, { sheen: 0.8, sheenRoughness: 0.7, sheenColor: new THREE.Color('#ffffff') });
        if (a.transmission) Object.assign(m, { transmission: a.transmission, ior: a.ior || 1.5, thickness: 4, attenuationColor: new THREE.Color(a.color), attenuationDistance: 400 });
      } else m = new THREE.MeshStandardMaterial(params);
      if (a.transmission) m.castShadow = false; // read by the path tracer: light passes through glass
    }
    if (mode === 'xray') { m.transparent = true; m.opacity = 0.3; m.depthWrite = false; }
    if (mode !== 'mono') Object.assign(m.userData, { matKey: key, matTex: tex || '' }); // read by PROFIN Render (compile-materials.js)
    if (mode === 'shaded' && tex && this.style.textures && !a.image) requestPhoto(m, { tex, color: a.color, darken, roughness: a.roughness }); // photo set when available
    m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 1;
    this.matCache.set(ck, m);
    return m;
  }
  /** Texture from a user-imported image; one tile covers `mm` millimetres. */
  imageTexture(a) {
    this.imgCache ||= new Map();
    let t = this.imgCache.get(a.code);
    if (!t) {
      t = new THREE.TextureLoader().load(a.image, () => { this.needsRender = true; });
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      const r = 1000 / (a.mm || 600);
      t.repeat.set(r, r);
      this.imgCache.set(a.code, t);
    }
    return t;
  }
  edgeMat() { return this._edge || (this._edge = new THREE.LineBasicMaterial({ color: '#1b1d20', transparent: true, opacity: 0.5 })); }
  geo(key, make) { let g = this.geoCache.get(key); if (!g) { g = make(); this.geoCache.set(key, g); } return g; }

  /**
   * Box (optionally with rounded edges) with planar UVs in metres. Each vertex is projected on the
   * face it belongs to (dominant normal); wood grain (texture V) runs along that face's longer side.
   */
  boxGeometry(x, y, z, r = 0, tm = null, rep = 1) { // tm: texture mapping of the part's role (materials.js texMapFor)
    return this.geo(`b${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)},${r}${tm ? `|${tm.dir}${tm.mode}${tm.scale}${tm.mode === 'stretch' ? rep.toFixed(4) : ''}` : ''}`, () => {
      const g = r > 0 ? new RoundedBoxGeometry(x, y, z, 2, r) : new THREE.BoxGeometry(x, y, z);
      const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
      const size = [x, y, z];
      const seed = ((x * 7.13 + y * 3.71 + z * 1.37) % 1000) / 1000;
      for (let i = 0; i < pos.count; i++) {
        const p = [pos.getX(i) + x / 2, pos.getY(i) + y / 2, pos.getZ(i) + z / 2];
        const n = [Math.abs(nor.getX(i)), Math.abs(nor.getY(i)), Math.abs(nor.getZ(i))];
        const ax = n[0] >= n[1] && n[0] >= n[2] ? 0 : n[1] >= n[2] ? 1 : 2;
        const [a, b] = [0, 1, 2].filter((k) => k !== ax);
        const grainAlongA = tm?.dir === 'h' ? true : tm?.dir === 'v' ? false : size[a] > size[b];
        const [ga, gb] = grainAlongA ? [a, b] : [b, a], st = tm?.mode === 'stretch', k = st ? 1 : 1000 * (tm?.scale || 1);
        const u = st ? p[gb] / size[gb] / rep : p[gb] / k, v = st ? p[ga] / size[ga] / rep : p[ga] / k;
        uv.setXY(i, st ? u : u + seed, v);
      }
      uv.needsUpdate = true;
      return g;
    });
  }
  /** Edge radius for a board-like primitive (real panels have radiused edge banding). */
  bevelFor(p) {
    if (!this.style.bevel || p.t !== 'box') return 0;
    if (['Wall', 'Floor', 'Ceiling', 'Glass', 'WindowGlass', 'LED', 'Lamp', 'Window', 'Door', 'Opening'].includes(p.role)) return 0;
    const minS = Math.min(...p.size);
    if (minS < 3) return 0;
    const r = p.role === 'Worktop' ? 2.5 : p.role === 'Front' || p.role === 'Frame' || p.role === 'EndPanel' ? 2 : p.role === 'Handle' ? 1 : 1.2;
    return Math.min(r, minS / 2 - 0.2);
  }

  primObject(p, spec) {
    const holder = new THREE.Group();
    let geom, mesh, ekey, edgeSource;
    const mat = () => this.material(p.mat, p.darken || 1, p.tex);
    if (p.t === 'box' && p.contour?.pts?.length > 2) { // board with a machined outline (cabinet.js): axis 'x' = YZ polygon through X, 'y' = XZ polygon through Y, 'z' = XY polygon up Z
      const ax = p.contour.axis === 'x' || p.contour.axis === 'z' ? p.contour.axis : 'y', depth = p.size[{ x: 0, y: 1, z: 2 }[ax]];
      geom = this.geo(`k${ax}${JSON.stringify(p.contour.pts)},${depth}`, () => {
        const g = new THREE.ExtrudeGeometry(new THREE.Shape(p.contour.pts.map((q) => new THREE.Vector2(q[0], q[1]))), { depth, bevelEnabled: false });
        if (ax === 'x') g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1)); // (u, v, w) → (w, u, v)
        const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 1000, uv.getY(i) / 1000); // metres, like the boxes
        return g;
      });
      ekey = geom.uuid; edgeSource = geom;
      mesh = new THREE.Mesh(geom, mat());
      if (ax === 'x') mesh.position.x = p.min[0]; else if (ax === 'z') mesh.position.z = p.min[2]; else { mesh.rotation.x = 90 * DEG; mesh.position.y = p.min[1] + p.size[1]; }
    } else if (p.t === 'box') {
      const [x, y, z] = p.size;
      const tm = spec && texMapFor(spec, p);
      geom = this.boxGeometry(x, y, z, this.bevelFor(p), tm, tm?.mode === 'stretch' ? mat().map?.repeat?.x || 1 : 1);
      ekey = this.boxGeometry(x, y, z).uuid; // crisp outline from the plain box, not the rounded one
      edgeSource = this.boxGeometry(x, y, z);
      mesh = new THREE.Mesh(geom, mat());
      mesh.position.set(p.min[0] + x / 2, p.min[1] + y / 2, p.min[2] + z / 2);
      if (p.pos) { holder.position.set(...p.pos); holder.rotation.set((p.rotX || 0) * DEG, 0, (p.rotZ || 0) * DEG, 'ZYX'); }
    } else if (p.t === 'cyl' || p.t === 'cone') {
      const r0 = p.r, r1 = p.t === 'cone' ? p.r2 : p.r, seg = p.segments || (p.r > 60 ? 48 : 24);
      geom = this.geo(`c${r0},${r1},${p.len},${seg},${!!p.open}`, () => new THREE.CylinderGeometry(r1, r0, p.len, seg, 1, !!p.open));
      ekey = geom.uuid;
      mesh = new THREE.Mesh(geom, p.open ? this.doubleSided(mat()) : mat());
      const dir = { x: [1, 0, 0], '-x': [-1, 0, 0], y: [0, 1, 0], '-y': [0, -1, 0], z: [0, 0, 1], '-z': [0, 0, -1] }[p.axis];
      const rot = { x: [0, 0, -90], '-x': [0, 0, 90], y: [0, 0, 0], '-y': [0, 0, 180], z: [90, 0, 0], '-z': [-90, 0, 0] }[p.axis];
      mesh.rotation.set(rot[0] * DEG, rot[1] * DEG, rot[2] * DEG);
      holder.position.set(p.c[0] + (dir[0] * p.len) / 2, p.c[1] + (dir[1] * p.len) / 2, p.c[2] + (dir[2] * p.len) / 2);
      if (p.rotZ) holder.rotation.z = p.rotZ * DEG;
      if (p.scaleY) holder.scale.y = p.scaleY;
    } else if (p.t === 'sphere') {
      geom = this.geo(`s${p.r}`, () => new THREE.SphereGeometry(p.r, 24, 16));
      mesh = new THREE.Mesh(geom, mat());
      holder.position.set(...p.c);
    } else if (p.t === 'torus') {
      geom = this.geo(`t${p.R},${p.r}`, () => new THREE.TorusGeometry(p.R, p.r, 12, 56));
      mesh = new THREE.Mesh(geom, mat());
      holder.position.set(...p.c);
    } else if (p.t === 'tube') {
      geom = this.geo(`u${JSON.stringify(p.pts)},${p.r}`, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p.pts.map((q) => new THREE.Vector3(...q)), false, 'catmullrom', 0.2), Math.max(16, p.pts.length * 14), p.r, 12, false));
      mesh = new THREE.Mesh(geom, mat());
    } else if (p.t === 'prism') { // polygon in the XZ plane extruded along +Y (y .. y+depth); axis 'z': XY polygon extruded up (z .. z+depth). Optional holes, pos + rotZ, uv scale [su, sv] per mm
      const V2 = (q) => new THREE.Vector2(q[0], q[1]);
      geom = this.geo(`p${JSON.stringify(p.pts)},${p.depth}${p.holes ? JSON.stringify(p.holes) : ''}${p.uv ? `u${p.uv}` : ''}`, () => {
        const sh = new THREE.Shape(p.pts.map(V2));
        if (p.holes) sh.holes = p.holes.map((h) => new THREE.Path(h.map(V2)));
        const g = new THREE.ExtrudeGeometry(sh, { depth: p.depth, bevelEnabled: false });
        if (p.uv) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * p.uv[0], uv.getY(i) * p.uv[1]); }
        return g;
      });
      ekey = geom.uuid; edgeSource = geom;
      mesh = new THREE.Mesh(geom, mat());
      if (p.axis === 'z') mesh.position.z = p.z || 0; else { mesh.rotation.x = 90 * DEG; mesh.position.y = p.y + p.depth; }
      if (p.pos) { holder.position.set(...p.pos); holder.rotation.z = (p.rotZ || 0) * DEG; }
    } else return null;
    const glass = appearance(p.mat).transmission;
    mesh.castShadow = this.style.shadows && !glass && p.role !== 'LED' && p.role !== 'Lamp';
    mesh.receiveShadow = true;
    mesh.userData.prim = p;
    holder.add(mesh);
    const edges = this.style.edges && ekey && (p.t === 'box' || p.t === 'prism' || p.r > 8) && !['Floor', 'Ceiling', 'WindowGlass', 'Glass', 'LED', 'Lamp', 'Groove'].includes(p.role);
    if (edges) {
      const lines = new THREE.LineSegments(this.geo('e' + ekey, () => new THREE.EdgesGeometry(edgeSource || geom, 35)), this.edgeMat());
      lines.position.copy(mesh.position);
      lines.rotation.copy(mesh.rotation);
      lines.userData.edge = true;
      lines.raycast = () => {};
      holder.add(lines);
    }
    holder.userData.tag = p.tag;
    return holder;
  }
  doubleSided(m) {
    const k = m.uuid + 'ds';
    let d = this.matCache.get(k);
    if (!d) { d = m.clone(); d.side = THREE.DoubleSide; this.matCache.set(k, d); }
    return d;
  }

  /** Definition template: built once, shared by every instance (and nested in groups). */
  template(def) {
    let key = JSON.stringify(def.spec) + def.kind + this.style.mode + this.style.edges + this.style.textures + this.style.bevel;
    if (def.kind === 'group') key += def.spec.children.map((c) => { const d = this.lookup(c.defId); return d ? this.template(d).key : ''; }).join('|');
    const cached = this.templates.get(def.id);
    if (cached && cached.key === key) return cached;
    const data = buildDef(def, this.lookup);
    const group = new THREE.Group();
    if (def.kind === 'group') {
      for (const ch of def.spec.children) {
        const cd = this.lookup(ch.defId);
        if (!cd) continue;
        const o = this.template(cd).group.clone();
        o.position.set(...ch.pos);
        o.rotation.z = ch.rot * DEG;
        group.add(o);
      }
    } else {
      // movers swing about their pivot; a mover with `follow` hangs in its parent's group (bi-fold fronts),
      // so it is carried along and its own angle is relative to the parent
      const movers = new Map();
      for (const m of data.movers) {
        const g = new THREE.Group();
        g.userData.mover = m;
        g.userData.abs = new THREE.Vector3(...(m.pivot || [0, 0, 0]));
        g.position.copy(g.userData.abs);
        movers.set(m.id, g);
      }
      for (const m of data.movers) {
        const g = movers.get(m.id), par = m.follow && m.follow !== m.id && movers.get(m.follow);
        if (par && !par.userData.mover.follow) { g.position.sub(par.userData.abs); par.add(g); } else group.add(g);
      }
      for (const p of data.prims) {
        const o = this.primObject(p, def.spec);
        if (!o) continue;
        const mg = p.mover && movers.get(p.mover);
        if (mg) { o.position.sub(mg.userData.abs); mg.add(o); } else group.add(o);
      }
    }
    const t = { key, group, data };
    this.templates.set(def.id, t);
    return t;
  }

  // ------------------------------------------------------------------ model sync
  onModel(type, data) {
    if (type !== 'selection') this.inference?.invalidate();
    // a large project being opened: the cabinet engine runs in a worker first, then the scene is built (item 26)
    if (type === 'reset' && data?.cause === 'load' && this.model.instances.size >= WORKER_MIN && !this.loadingBig) {
      this.loadingBig = true;
      for (const o of this.objects.values()) this.content.remove(o);
      this.objects.clear();
      this.emit('building', { units: this.model.instances.size });
      prebuild(this.model).catch(() => 0).then((n) => { this.loadingBig = false; this.lastPrebuild = n; this.rebuildAll(true); this.emit('built', { units: this.model.instances.size, prebuilt: n }); this.needsRender = true; });
      return;
    }
    if (this.loadingBig && type !== 'selection') return; // the build after the worker covers it
    if (type === 'reset' || type === 'op') this.rebuildAll(type === 'reset');
    else if (type === 'definition') this.rebuildDefinition(data.id);
    else if (type === 'instance') { this.syncInstance(data.id); this.updateSelection(); }
    else if (type === 'room') { this.buildRoom(); this.updateSelection(); }
    else if (type === 'selection') this.updateSelection();
    if (this.editCtx && type !== 'selection') { if (!this.model.instances.has(this.editCtx.id)) this.exitEdit(); else this.fadeOthers(true); }
    this.batcher?.schedule();
  }
  rebuildAll(force = false) {
    for (const [id, o] of this.objects) if (!this.model.instances.has(id)) { this.content.remove(o); this.objects.delete(id); }
    for (const id of this.model.instances.keys()) this.syncInstance(id, force);
    for (const id of [...this.templates.keys()]) if (!this.model.definitions.has(id)) this.templates.delete(id);
    this.buildRoom();
    this.applyTags();
    this.updateSelection();
  }
  rebuildDefinition(defId) {
    for (const inst of this.model.instancesOf(defId)) this.syncInstance(inst.id, true);
    this.updateSelection();
  }
  syncInstance(id, force = false) {
    const inst = this.model.instances.get(id);
    let o = this.objects.get(id);
    if (!inst) { if (o) { this.content.remove(o); this.objects.delete(id); } return; }
    const def = this.lookup(inst.defId);
    if (!def) return;
    const t = this.template(def);
    if (!o || o.userData.tkey !== t.key || o.userData.defId !== def.id || force) {
      const was = o?.userData.openT || 0;
      if (o) this.content.remove(o);
      o = t.group.clone();
      o.userData = { instId: id, defId: def.id, tkey: t.key, openT: was, bbox: t.data.bbox };
      o.traverse((c) => { if (c.userData.mover) c.userData.base = c.position.clone(); });
      this.objects.set(id, o);
      this.content.add(o);
      this.applyOpen(o, was);
      this.applyTags(o);
      if (this.explode?.k) this.applyExplode(o, this.explode.k);
    }
    o.position.set(...inst.pos);
    o.rotation.set(0, 0, inst.rot * DEG);
    o.visible = !inst.hidden;
    const target = inst.open ? 1 : 0;
    if (o.userData.openT !== target && !this.anim.some((a) => a.o === o && a.to === target)) this.anim.push({ o, from: o.userData.openT, to: target, t: 0 });
  }
  applyOpen(o, k) {
    o.userData.openT = k;
    const e = k * k * (3 - 2 * k);
    o.traverse((c) => {
      const m = c.userData.mover;
      if (!m || !c.userData.base) return;
      if (m.type === 'door') c.rotation.z = m.angle * DEG * e;
      else if (m.type === 'flap') c.rotation.x = m.angle * DEG * e;
      else if (m.type === 'slide') c.position.x = c.userData.base.x + m.dx * e;
      else c.position.y = c.userData.base.y + m.dy * e;
    });
  }
  /** Exploded view: fn(prims) → [[dx, dy, dz] | null …] in unit-local mm (see js/modules/exploded.js); ids = instance ids or null = all; fn null = close. */
  setExplode(fn, ids = null) {
    const E = (this.explode ||= { k: 0, to: 0, fn: null });
    if (fn) Object.assign(E, { fn, cache: new WeakMap(), ids: ids ? new Set(ids) : null });
    E.to = fn ? 1 : 0;
    if (E.k) for (const o of this.objects.values()) this.applyExplode(o, E.k);
    this.batcher?.schedule(0);
  }
  applyExplode(o, k) {
    const E = this.explode;
    if (!E?.fn) return;
    let c = E.cache.get(o);
    if (!c) {
      const hs = [];
      o.traverse((h) => { if (h.children[0]?.userData.prim) { h.userData.ex0 ||= h.position.clone(); hs.push(h); } });
      c = { hs, off: E.fn(hs.map((h) => h.children[0].userData.prim)) };
      E.cache.set(o, c);
    }
    const e = !E.ids || E.ids.has(o.userData.instId) ? k * k * (3 - 2 * k) : 0;
    c.hs.forEach((h, i) => { const d = c.off[i] || [0, 0, 0], b = h.userData.ex0; h.position.set(b.x + d[0] * e, b.y + d[1] * e, b.z + d[2] * e); });
  }
  applyTags(scope) {
    const tags = this.model.tags;
    (scope || this.content).traverse((c) => { if (c.userData.tag) c.visible = tags[c.userData.tag] !== false; });
    this.roomGroup.visible = tags.Room !== false;
    if (!scope) this.roomGroup.traverse((c) => { if (c.userData.tag && c.userData.tag !== 'Room') c.visible = tags[c.userData.tag] !== false; }); // layers drawn with the room (Services)
  }

  buildRoom() {
    this.roomGroup.clear();
    this.wallObjs.clear();
    const R = this.model.room;
    const { prims, bounds } = buildRoom(R);
    this.roomBounds = bounds;
    for (const p of prims) {
      const o = this.primObject(p);
      if (!o) continue;
      o.userData.room = p.role;
      if (p.wallId) { const list = this.wallObjs.get(p.wallId) || []; list.push(o); this.wallObjs.set(p.wallId, list); }
      if (p.role === 'Ceiling') { o.userData.ceiling = true; o.visible = false; }
      this.roomGroup.add(o);
    }
    this.ground.visible = !R.walls.length;
  }
  /** Hide walls between the camera and the room (dollhouse view) and the ceiling unless inside. */
  updateCutaway(forRender = false) {
    const cam = this.root.worldToLocal(this.camera.position.clone());
    const R = this.model.room;
    let inside = R.walls.length > 2;
    let sig = "";
    for (const w of R.walls) {
      const { off } = projectOnWall(w, [cam.x, cam.y]);
      const outside = off > w.t * 0.5;
      if (outside) inside = false;
      const show = R.showWalls !== false && (!this.cutaway || !outside);
      for (const o of this.wallObjs.get(w.id) || []) o.visible = show;
      sig += show ? 1 : 0;
    }
    // the ceiling only exists in renders taken from inside the room (it would block every modelling view)
    for (const o of this.roomGroup.children) if (o.userData.ceiling) o.visible = forRender && R.ceiling !== false && inside && cam.z < (this.roomBounds?.max[2] || 2600);
    this.cutawaySig = sig + (inside ? "i" : "o");
  }

  // ------------------------------------------------------------------ selection
  updateSelection() {
    for (const b of this.selBoxes) b.parent?.remove(b);
    this.selBoxes = [];
    for (const id of this.model.selection) {
      const o = this.objects.get(id);
      if (o) { const b = this.bboxLines(o.userData.bbox, '#1f6feb'); o.add(b); this.selBoxes.push(b); continue; }
      const parts = this.wallObjs.get(id) || this.roomGroup.children.filter((c) => c.children[0]?.userData.prim?.openingId === id);
      if (parts.length) {
        const bb = new THREE.Box3();
        for (const p of parts) bb.expandByObject(p);
        bb.applyMatrix4(new THREE.Matrix4().copy(this.root.matrixWorld).invert());
        const b = this.bboxLines({ min: bb.min.toArray(), max: bb.max.toArray() }, '#1f6feb', 6);
        this.helpers.add(b);
        this.selBoxes.push(b);
      }
    }
    this.attachGizmo();
    this.emit('selection');
  }
  bboxLines(bb, color, pad = 4) {
    const s = [0, 1, 2].map((i) => bb.max[i] - bb.min[i] + pad * 2);
    const l = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(...s)), new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 }));
    l.position.set((bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2, (bb.min[2] + bb.max[2]) / 2);
    l.renderOrder = 10;
    l.raycast = () => {};
    l.userData.helper = true;
    return l;
  }
  instanceBounds(id) {
    const inst = this.model.instances.get(id);
    const def = inst && this.lookup(inst.defId);
    if (!def) return null;
    const bb = buildDef(def, this.lookup).bbox;
    const c = Math.cos(inst.rot * DEG), s = Math.sin(inst.rot * DEG);
    const mn = [Infinity, Infinity, inst.pos[2] + bb.min[2]], mx = [-Infinity, -Infinity, inst.pos[2] + bb.max[2]];
    for (const x of [bb.min[0], bb.max[0]]) for (const y of [bb.min[1], bb.max[1]]) {
      const wx = inst.pos[0] + x * c - y * s, wy = inst.pos[1] + x * s + y * c;
      mn[0] = Math.min(mn[0], wx); mx[0] = Math.max(mx[0], wx); mn[1] = Math.min(mn[1], wy); mx[1] = Math.max(mx[1], wy);
    }
    return { min: mn, max: mx };
  }
  selectionBounds(ids = [...this.model.selection]) {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const id of ids) {
      const b = this.instanceBounds(id);
      if (!b) continue;
      for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], b.min[i]); mx[i] = Math.max(mx[i], b.max[i]); }
    }
    return mn[0] === Infinity ? null : { min: mn, max: mx };
  }

  // ------------------------------------------------------------------ tools
  setTool(tool, opts = {}) {
    this.cancelPlacement();
    this.inference.hide();
    if (this.tape && tool !== 'tape') this.endTape();
    if (this.wallDraw && tool !== 'wall') this.endWall();
    if (this.board && tool !== 'board') this.endBoard();
    this.tool = tool;
    if (tool === 'paint') this.paintKey = opts.key || this.paintKey;
    this.attachGizmo();
    this.renderer.domElement.style.cursor = { tape: 'crosshair', wall: 'crosshair', board: 'crosshair', paint: 'cell', push: 'ns-resize' }[tool] || '';
    this.emit('tool', { tool });
  }
  attachGizmo() {
    const sel = this.model.selected().filter((i) => !i.locked);
    if (!sel.length || (this.tool !== 'move' && this.tool !== 'rotate') || this.editCtx) { this.gizmo.detach(); return; }
    if (this.gizmo.dragging) return;
    const b = this.selectionBounds(sel.map((i) => i.id));
    this.proxy.position.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.min[2]);
    this.proxy.rotation.set(0, 0, 0);
    this.gizmo.attach(this.proxy);
    this.gizmo.setMode(this.tool === 'rotate' ? 'rotate' : 'translate');
    this.gizmo.showX = this.gizmo.showY = this.tool !== 'rotate';
    this.gizmo.showZ = true;
    this.gizmo.setTranslationSnap(this.snap.enabled ? this.snap.grid : null);
    this.gizmo.setRotationSnap(this.snap.enabled ? this.snap.angle * DEG : null);
  }
  onGizmoDrag(start) {
    if (start) {
      const insts = this.model.selected().filter((i) => !i.locked).map((i) => ({ id: i.id, pos: [...i.pos], rot: i.rot }));
      this.dragStart = { p: this.proxy.position.clone(), insts };
      // what an exact value typed in Measurements applies to (precision input, see exactTarget())
      this.dragInfo = { mode: this.tool === 'rotate' ? 'rotate' : 'move', ids: insts.map((s) => s.id), from: new Map(insts.map((s) => [s.id, s])), center: this.proxy.position.clone(), axis: this.gizmo.axis, lock: null, active: true, delta: new THREE.Vector3(), angle: 0, base: this.model.lastOp(), op: null };
      return;
    }
    const I = this.dragInfo;
    if (I) I.active = false;
    this.inference.lock(false);
    this.inference.hide();
    this.gizmo.showX = this.gizmo.showY = this.tool !== 'rotate';
    this.gizmo.showZ = true;
    if (!this.dragStart) { this.attachGizmo(); return; } // an exact value already finished this drag
    const starts = this.dragStart.insts;
    const moved = starts.map((s) => { const o = this.objects.get(s.id); return { id: s.id, pos: [o.position.x, o.position.y, o.position.z], rot: Math.round((o.rotation.z / DEG) * 1000) / 1000 }; });
    this.dragStart = null;
    if (!moved.some((m, i) => m.pos.some((v, k) => Math.abs(v - starts[i].pos[k]) > 0.01) || m.rot !== starts[i].rot)) return;
    starts.forEach((s) => { const i = this.model.instances.get(s.id); i.pos = s.pos; i.rot = s.rot; });
    this.model.op(this.tool === 'rotate' ? 'Rotate' : 'Move', () => {
      for (const m of moved) this.model.updateInstance(m.id, (i) => { i.pos = m.pos.map((v) => Math.round(v * 10) / 10); i.rot = ((m.rot % 360) + 360) % 360; });
    });
    if (I) I.op = this.model.lastOp();
  }
  onGizmoChange() {
    if (!this.dragStart) return;
    const I = this.dragInfo;
    const c = this.dragStart.p;
    if (I?.lock && this.tool !== 'rotate') { // arrow-key axis lock: follow the mouse along that axis only
      const k = 'XYZ'.indexOf(I.lock);
      const t = this.snap10(this.rayLineParam(I.lockLine.P0, I.lockLine.A) - I.lockLine.t0);
      this.proxy.position.copy(c).setComponent(k, c.getComponent(k) + t);
    }
    if (this.tool !== 'rotate') this.inferDrag(I);
    const d = this.proxy.position.clone().sub(c);
    const ang = this.proxy.rotation.z;
    for (const s of this.dragStart.insts) {
      const o = this.objects.get(s.id);
      if (this.tool === 'rotate') {
        const dx = s.pos[0] - c.x, dy = s.pos[1] - c.y;
        o.position.set(c.x + dx * Math.cos(ang) - dy * Math.sin(ang), c.y + dx * Math.sin(ang) + dy * Math.cos(ang), s.pos[2]);
        o.rotation.z = s.rot * DEG + ang;
      } else o.position.set(s.pos[0] + d.x, s.pos[1] + d.y, s.pos[2] + d.z);
    }
    if (I) { I.delta.copy(d); I.angle = ang / DEG; }
    this.needsRender = true;
    this.emit('dragging', { delta: d, angle: ang / DEG, axis: this.tool === 'rotate' ? 'Z' : I?.lock || this.gizmo.axis, locked: !!I?.lock });
  }

  /** Move drag: let a corner of the selection click onto a neighbour (only along the axes the gizmo handle allows). */
  inferDrag(I) {
    const axes = { X: [0], Y: [1], Z: [2], XY: [0, 1], YZ: [1, 2], XZ: [0, 2], XYZ: [0, 1, 2] }[I?.lock || this.gizmo.axis];
    if (!axes) return this.inference.hide();
    const c = this.dragStart.p, d = this.proxy.position.clone().sub(c);
    const corners = [];
    if (this.dragStart.insts.length > 2) { // many items: the corners of their overall box (keeps the search fast)
      const b = this.selectionBounds(this.dragStart.insts.map((s) => s.id));
      if (b) corners.push(...boxCorners(b, [d.x, d.y, d.z], 0));
    } else for (const s of this.dragStart.insts) {
      const bb = this.objects.get(s.id)?.userData.bbox;
      if (bb) corners.push(...boxCorners(bb, [s.pos[0] + d.x, s.pos[1] + d.y, s.pos[2] + d.z], s.rot));
    }
    const r = (this.shiftDown && this.inference.lockedShift(corners)) || this.inference.snapBox(corners, axes, new Set(this.dragStart.insts.map((s) => s.id)));
    if (!r) return this.inference.hide();
    this.proxy.position.add(new THREE.Vector3(...r.shift.map((v, k) => (axes.includes(k) ? v : 0))));
    this.inference.show(r.hit);
  }

  // ------------------------------------------------------------------ precision input (Measurements box)
  /**
   * What a value typed now would apply to: 'move' / 'rotate' (the gizmo drag in progress, or the last one while it is
   * still the newest undo step and the selection is unchanged), 'push' (a Push/Pull in progress or just finished), or null.
   */
  exactTarget() {
    if (this.push) return 'push';
    const top = this.model.lastOp();
    const P = this.lastPush;
    if (P && this.tool === 'push' && top === (P.op || P.base) && this.model.instances.has(P.id) && this.model.selection.has(P.id)) return 'push';
    const I = this.dragInfo;
    if (!I || I.mode !== (this.tool === 'rotate' ? 'rotate' : this.tool === 'move' ? 'move' : null)) return null;
    if (I.active) return I.mode;
    if (top !== (I.op || I.base)) return null;
    const sel = this.model.selection;
    if (sel.size !== I.ids.length || I.ids.some((id) => !sel.has(id) || !this.model.instances.has(id))) return null;
    return I.mode;
  }
  /** Unit direction (model axes) a typed move distance runs along: the locked or dragged axis, signed by the drag. */
  dragDirection(I = this.dragInfo) {
    const ax = I.lock || I.axis || 'X';
    const v = new THREE.Vector3();
    if (/^[XYZ]$/.test(ax)) {
      const k = 'XYZ'.indexOf(ax);
      v.setComponent(k, I.delta.getComponent(k) < -0.01 ? -1 : 1);
    } else if (I.delta.length() > 0.01) v.copy(I.delta).normalize();
    else v.set(1, 0, 0);
    return v;
  }
  /** End a drag still under the mouse: the typed value replaces it (the release then does nothing). */
  finishActiveDrag() {
    if (!this.dragInfo?.active || !this.dragStart) return;
    this.dragStart = null;
    this.dragInfo.active = false;
  }
  /** Move the dragged selection exactly `value` mm along the drag direction, or by [dx, dy, dz]; one undo step with the drag. */
  applyExactMove(value) {
    const I = this.dragInfo;
    if (this.exactTarget() !== 'move') return false;
    const vec = Array.isArray(value) ? new THREE.Vector3(...value) : this.dragDirection(I).multiplyScalar(value);
    this.finishActiveDrag();
    this.model.op('Move', () => {
      for (const [id, s] of I.from) this.model.updateInstance(id, (i) => { i.pos = s.pos.map((v, k) => Math.round((v + vec.getComponent(k)) * 10) / 10); i.rot = s.rot; });
    }, { amend: I.op });
    I.op = this.model.lastOp();
    I.delta.copy(vec);
    this.attachGizmo();
    return vec;
  }
  /** Rotate the dragged selection exactly `deg` about the drag's centre (in the drag's direction); one undo step with the drag. */
  applyExactRotate(deg) {
    const I = this.dragInfo;
    if (this.exactTarget() !== 'rotate') return false;
    const a = (I.angle < -0.01 ? -deg : deg);
    const c = Math.cos(a * DEG), s = Math.sin(a * DEG), cx = I.center.x, cy = I.center.y;
    this.finishActiveDrag();
    this.model.op('Rotate', () => {
      for (const [id, st] of I.from) this.model.updateInstance(id, (i) => {
        const dx = st.pos[0] - cx, dy = st.pos[1] - cy;
        i.pos = [Math.round((cx + dx * c - dy * s) * 10) / 10, Math.round((cy + dx * s + dy * c) * 10) / 10, st.pos[2]];
        i.rot = Math.round(((((st.rot + a) % 360) + 360) % 360) * 1000) / 1000;
      });
    }, { amend: I.op });
    I.op = this.model.lastOp();
    I.angle = a;
    this.attachGizmo();
    return a;
  }
  /** Set the pushed face's dimension to exactly `value` mm (during the push, or right after it); one undo step with the push. */
  applyExactPush(value) {
    const live = this.push;
    const P = live || (this.exactTarget() === 'push' ? this.lastPush : null);
    if (!P) return false;
    const def = this.lookup(P.defId), inst = this.model.instances.get(P.id);
    if (!def || !inst) return false;
    const v = Math.max(def.kind === 'cabinet' ? 100 : 3, Math.round(value * 10) / 10);
    const delta = v - P.spec0[P.key];
    if (live) { def.spec = JSON.parse(JSON.stringify(P.spec0)); inst.pos = [...P.pos0]; this.push = null; this.controls.enabled = true; }
    const mv = [P.mv.x, P.mv.y, P.mv.z];
    const pos = P.sign < 0 ? P.pos0.map((p, i) => Math.round((p + mv[i] * delta) * 10) / 10) : [...P.pos0];
    this.model.op('Push/Pull', () => {
      this.model.updateDefinition(P.defId, (d) => { d.spec = JSON.parse(JSON.stringify(P.spec0)); d.spec[P.key] = v; });
      this.model.updateInstance(P.id, (i) => { i.pos = pos; });
    }, { amend: live ? null : P.op });
    this.lastPush = { ...P, op: this.model.lastOp() };
    return { key: P.key, value: v, delta };
  }
  /** Arrow keys during a move drag: lock the movement to X (→), Y (←) or Z (↑); ↓ or the same key again unlocks. */
  setDragLock(axis) {
    const I = this.dragInfo;
    if (!I?.active || I.mode !== 'move' || !this.dragStart) return false;
    I.lock = !axis || I.lock === axis ? null : axis;
    this.gizmo.showX = !I.lock || I.lock === 'X';
    this.gizmo.showY = !I.lock || I.lock === 'Y';
    this.gizmo.showZ = !I.lock || I.lock === 'Z';
    if (I.lock) {
      const k = 'XYZ'.indexOf(I.lock);
      const P0 = this.root.localToWorld(this.dragStart.p.clone());
      const A = new THREE.Vector3().setComponent(k, 1).applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion())).normalize();
      I.lockLine = { P0, A, t0: this.rayLineParam(P0, A) - I.delta.getComponent(k) };
    }
    this.onGizmoChange();
    return true;
  }

  // ------------------------------------------------------------------ pointer
  bindPointer() {
    const el = this.renderer.domElement;
    let down = null;
    // Ctrl + drag with the Select tool: box selection (runs before OrbitControls, which would pan)
    el.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !(e.ctrlKey || e.metaKey) || this.tool !== 'select' || this.placing || this.editCtx || this.renderHook || this.walk) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      this.startMarquee(e);
    }, { capture: true });
    el.addEventListener('pointerdown', (e) => {
      down = { x: e.clientX, y: e.clientY, b: e.button };
      if (this.tool === 'push' && e.button === 0 && !this.renderHook) this.startPush(e);
    });
    el.addEventListener('pointermove', (e) => { if (this.gizmo.dragging) this.setPointer(e); }, { capture: true }); // fresh ray for the axis lock before the gizmo moves
    el.addEventListener('pointermove', (e) => this.onMove(e));
    el.addEventListener('pointerup', (e) => {
      if (this.push) { this.endPush(); down = null; return; }
      if (!down && this.placing?.viaDrag) { this.setPointer(e); this.updatePlacement(); this.commitPlacement(e.altKey); return; } // dropped from the library
      if (!down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4;
      const b = down.b;
      down = null;
      if (moved || b !== 0 || this.gizmo.dragging || this.gizmo.axis) return;
      this.onClick(e);
    });
    el.addEventListener('dblclick', (e) => this.onDouble(e));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  /** Box selection: a left-to-right box selects what it encloses, right-to-left what it touches; Shift adds. */
  startMarquee(e) {
    const el = this.renderer.domElement, r0 = el.getBoundingClientRect();
    const box = document.createElement('div');
    box.className = 'marquee';
    this.container.appendChild(box);
    const x0 = e.clientX - r0.left, y0 = e.clientY - r0.top;
    let x1 = x0, y1 = y0;
    const draw = () => {
      const l = Math.min(x0, x1), t = Math.min(y0, y1), w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
      box.style.cssText = `left:${l}px;top:${t}px;width:${w}px;height:${h}px`;
      box.classList.toggle('crossing', x1 < x0);
    };
    const move = (ev) => { x1 = ev.clientX - r0.left; y1 = ev.clientY - r0.top; draw(); };
    const up = (ev) => {
      el.removeEventListener('pointermove', move, true);
      el.removeEventListener('pointerup', up, true);
      el.removeEventListener('pointercancel', up, true);
      try { el.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
      box.remove();
      ev.stopImmediatePropagation();
      const l = Math.min(x0, x1), t = Math.min(y0, y1), r = Math.max(x0, x1), b = Math.max(y0, y1);
      if (r - l < 3 && b - t < 3) return;
      const crossing = x1 < x0, ids = [];
      for (const [id, inst] of this.model.instances) {
        if (inst.hidden || !this.objects.get(id)?.visible) continue;
        const bb = this.instanceBounds(id);
        if (!bb) continue;
        let inside = 0, n = 0;
        for (const x of [bb.min[0], bb.max[0]]) for (const y of [bb.min[1], bb.max[1]]) for (const z of [bb.min[2], bb.max[2]]) {
          const p = this.project(tmpV.set(x, y, z));
          n++;
          if (p && p[0] >= l && p[0] <= r && p[1] >= t && p[1] <= b) inside++;
        }
        if (crossing ? inside > 0 : inside === n) ids.push(id);
      }
      const keep = ev.shiftKey ? [...this.model.selection] : [];
      this.model.select([...new Set([...keep, ...ids])], 'replace');
    };
    try { el.setPointerCapture(e.pointerId); } catch { /* unsupported */ }
    el.addEventListener('pointermove', move, true);
    el.addEventListener('pointerup', up, true);
    el.addEventListener('pointercancel', up, true);
    draw();
  }
  setPointer(e) {
    this.lastY = e.clientY;
    const r = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }
  hits(targets) { return this.raycaster.intersectObjects(targets, true).filter((h) => h.object.isMesh && this.visibleChain(h.object)); }
  visibleChain(o) { for (let c = o; c; c = c.parent) if (!c.visible) return false; return true; }
  instanceOf(obj) { for (let c = obj; c; c = c.parent) if (c.userData.instId) return c.userData.instId; return null; }
  toModel(hit) {
    const p = this.root.worldToLocal(hit.point.clone());
    let n = null;
    if (hit.face) {
      n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      n.applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize();
    }
    return { p, n };
  }
  groundPoint(z = 0) {
    const v = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -z), v)) return null;
    return this.root.worldToLocal(v);
  }
  pickAny() {
    const hit = this.hits([this.content, this.roomGroup])[0];
    if (!hit) return null;
    const id = this.instanceOf(hit.object);
    const prim = hit.object.userData.prim;
    return { hit, id, prim, roomId: !id ? prim?.openingId || prim?.wallId || (prim?.role === 'Floor' ? 'FLOOR' : null) : null };
  }

  onMove(e) {
    if (this.renderHook) return;
    this.setPointer(e);
    if (this.placing) return this.updatePlacement();
    if (this.tape) return this.updateTape();
    if (this.tool === 'wall') return this.updateWall();
    if (this.tool === 'board') return this.updateBoard();
    if (this.push) return this.updatePush();
    if (this.gizmo.dragging) return;
    if (this.editCtx) return this.hoverPart(this.hits([this.content])[0]);
    const pick = this.pickAny();
    const id = pick?.id || (this.tool === 'paint' || pick?.roomId !== 'FLOOR' ? pick?.roomId : null) || null;
    this.hoverInstance(id);
  }
  /** Light hover box on an instance (also driven by the plan view). */
  hoverInstance(id) {
    if (id === this.hoverId) return;
    this.hoverBox?.parent?.remove(this.hoverBox);
    this.hoverBox = null;
    this.hoverId = id;
    const o = id && this.objects.get(id);
    if (o && !this.model.selection.has(id)) {
      this.hoverBox = this.bboxLines(o.userData.bbox, '#7aa7e8', 2);
      this.hoverBox.material.opacity = 0.6;
      o.add(this.hoverBox);
    }
    this.needsRender = true;
  }
  onClick(e) {
    if (this.renderHook) return; // the render studio handles its own clicks (focus picking)
    this.setPointer(e);
    if (this.placing) return this.commitPlacement(e.altKey);
    if (this.tool === 'tape') return this.tapeClick();
    if (this.tool === 'wall') return this.wallClick();
    if (this.tool === 'board') return this.boardClick();
    if (this.tool === 'push') return;
    if (this.editCtx) return this.pickPart();
    const pick = this.pickAny();
    if (this.tool === 'paint') { if (pick) this.emit('paint', { ...pick, key: this.paintKey, alt: e.altKey }); return; }
    const id = pick?.id || (pick?.roomId !== 'FLOOR' ? pick?.roomId : null);
    if (!id) { if (!e.shiftKey && !e.ctrlKey) this.model.clearSelection(); return; }
    this.model.select([id], e.shiftKey || e.ctrlKey ? 'toggle' : 'replace');
  }
  onDouble(e) {
    if (this.renderHook) return;
    this.setPointer(e);
    if (this.tool === 'wall') return this.endWall();
    if (this.placing || this.tool !== 'select') return;
    const id = this.instanceOf(this.hits([this.content])[0]?.object);
    if (id && !this.editCtx) {
      if (this.lookup(this.model.instances.get(id).defId)?.kind === 'group') return this.emit('openGroup', { id });
      this.enterEdit(id);
    }
  }

  // ------------------------------------------------------------------ edit context
  enterEdit(id) {
    this.editCtx = { id, part: null };
    this.model.select([id]);
    this.fadeOthers(true);
    this.gizmo.detach();
    this.batcher?.schedule(0);
    this.emit('editContext', this.editCtx);
  }
  exitEdit() {
    if (!this.editCtx) return;
    this.fadeOthers(false);
    this.partBox?.parent?.remove(this.partBox);
    this.partHover?.parent?.remove(this.partHover);
    this.editCtx = null;
    this.attachGizmo();
    this.batcher?.schedule(0);
    this.emit('editContext', null);
  }
  fadeOthers(on) {
    const faded = this._faded || (this._faded = new THREE.MeshBasicMaterial({ color: '#c7cdd3', transparent: true, opacity: 0.16, depthWrite: false }));
    const all = [...this.objects.entries()].filter(([id]) => !this.editCtx || id !== this.editCtx.id).map(([, o]) => o).concat(this.roomGroup.children);
    for (const o of all) o.traverse((c) => {
      if (!c.isMesh && !c.isLineSegments) return;
      if (on) { if (c.userData.mat0) return; c.userData.mat0 = c.material; if (c.isMesh) c.material = faded; else c.visible = false; }
      else if (c.userData.mat0) { c.material = c.userData.mat0; delete c.userData.mat0; c.visible = true; }
    });
  }
  partLines(obj, color) {
    const bb = new THREE.Box3().setFromObject(obj).applyMatrix4(new THREE.Matrix4().copy(this.root.matrixWorld).invert());
    const l = this.bboxLines({ min: bb.min.toArray(), max: bb.max.toArray() }, color, 1.5);
    this.helpers.add(l);
    return l;
  }
  hoverPart(hit) {
    this.partHover?.parent?.remove(this.partHover);
    this.partHover = hit && this.instanceOf(hit.object) === this.editCtx.id && hit.object.userData.prim ? this.partLines(hit.object, '#f0a020') : null;
  }
  pickPart() {
    const hit = this.hits([this.content]).find((h) => this.instanceOf(h.object) === this.editCtx.id);
    this.partBox?.parent?.remove(this.partBox);
    this.partBox = hit ? this.partLines(hit.object, '#1f6feb') : null;
    this.editCtx.part = hit?.object.userData.prim || null;
    this.emit('editContext', this.editCtx);
  }

  // ------------------------------------------------------------------ placement
  startPlacement(def, opts = {}) {
    this.cancelPlacement();
    this.exitEdit();
    if (this.tool !== 'select') this.setTool('select');
    const t = this.template(def);
    const ghost = t.group.clone();
    ghost.traverse((c) => { if (c.isMesh) { c.material = c.material.clone(); c.material.transparent = true; c.material.opacity = Math.min(0.7, c.material.opacity); c.castShadow = false; } });
    ghost.userData.bbox = t.data.bbox;
    ghost.visible = false;
    this.helpers.add(ghost);
    this.placing = { def, ghost, rot: opts.rot || 0, onPlace: opts.onPlace, pos: [0, 0, 0], valid: true, ...placementOf(def) };
    this.gizmo.detach();
    this.emit('placing', { def });
  }
  rotatePlacement(deg = 90) { if (this.placing) { this.placing.rot = (this.placing.rot + deg + 360) % 360; this.updatePlacement(); } }
  cancelPlacement() { if (!this.placing) return; this.helpers.remove(this.placing.ghost); this.placing = null; this.inference.lock(false); this.inference.hide(); this.emit('placing', null); }
  updatePlacement() {
    const P = this.placing;
    const bb = P.ghost.userData.bbox;
    const hit = this.hits([this.content, this.roomGroup])[0];
    const cx = (bb.min[0] + bb.max[0]) / 2, cy = (bb.min[1] + bb.max[1]) / 2;
    const local = (lx, ly, r) => { const c = Math.cos(r * DEG), s = Math.sin(r * DEG); return [lx * c - ly * s, lx * s + ly * c]; };
    let rot = P.rot, pos, glued = null;
    P.gluedWall = null;
    P.ghost.visible = true;
    P.valid = true;
    const wallPrim = hit?.object.userData.prim?.wallId && hit.object.userData.prim.role !== 'Floor' ? hit.object.userData.prim : null;

    if (P.place === 'opening') {
      if (!wallPrim) { P.ghost.visible = false; P.valid = false; return; }
      const w = this.model.wall(wallPrim.wallId);
      const { p } = this.toModel(hit);
      const f = projectOnWall(w, [p.x, p.y]);
      const sp = P.def.spec;
      const at = Math.max(0, Math.min(f.L - sp.w, Math.round((f.s - sp.w / 2) / 10) * 10));
      P.wall = w.id; P.at = at;
      P.ghost.position.set(w.a[0] + f.u[0] * at, w.a[1] + f.u[1] * at, 0);
      P.ghost.rotation.set(0, 0, f.angle * DEG);
      this.emit('placingMove', { at, wall: w.id });
      return;
    }
    if (hit) {
      const { p, n } = this.toModel(hit);
      if (wallPrim && n && Math.abs(n.z) < 0.3 && P.place !== 'surface' && P.place !== 'ceiling') {
        rot = (((Math.round((Math.atan2(n.x, -n.y) / DEG) * 2) / 2) % 360) + 360) % 360;
        const [ox, oy] = local(cx, bb.max[1], rot);
        const sock = P.def.kind === 'accessory' && P.def.spec.family === 'socket';
        pos = [p.x - ox, p.y - oy, P.place === 'wall' ? (sock ? Math.round(p.z / 10) * 10 : P.mountZ ?? 1450) : 0];
        glued = true;
        P.gluedWall = wallPrim.wallId; // remembered on the instance (inst.glued): it belongs to that wall's run
      } else if (n && n.z > 0.7 && P.place === 'surface') {
        const [ox, oy] = local(cx, cy, rot);
        pos = [p.x - ox, p.y - oy, p.z];
      }
    }
    if (!pos) {
      const g = this.groundPoint();
      if (!g) return;
      const [ox, oy] = local(cx, cy, rot);
      const z = P.place === 'wall' ? P.mountZ ?? 1450 : P.place === 'ceiling' ? this.roomBounds?.max[2] || this.model.room.height : 0;
      pos = [g.x - ox, g.y - oy, z];
    }
    if (this.snap.enabled) { pos[0] = Math.round(pos[0] / this.snap.grid) * this.snap.grid; pos[1] = Math.round(pos[1] / this.snap.grid) * this.snap.grid; }
    let inf = null;
    if (P.place !== 'surface' && P.place !== 'ceiling') {
      // square to the axes: the magnet makes it flush first, then inference refines or confirms (corner onto corner,
      // midpoint, face centre, edge line). At other angles the box magnet cannot work, so inference alone places it.
      const square = Math.abs((((rot % 90) + 90) % 90)) < 0.01 || Math.abs((((rot % 90) + 90) % 90) - 90) < 0.01;
      if (square) pos = this.snapToNeighbors(pos, rot, bb, glued);
      const corners = boxCorners(bb, pos, rot);
      inf = (this.shiftDown && this.inference.lockedShift(corners)) || this.inference.snapBox(corners, [0, 1], new Set());
      if (inf && glued && wallPrim) { // against a wall: only slide along it
        const u = wallFrame(this.model.wall(wallPrim.wallId)).u, k = inf.shift[0] * u[0] + inf.shift[1] * u[1];
        inf = { ...inf, shift: [u[0] * k, u[1] * k, 0] };
      }
      if (inf) pos = [pos[0] + inf.shift[0], pos[1] + inf.shift[1], pos[2]];
    }
    if (inf) this.inference.show(inf.hit); else this.inference.hide();
    P.pos = pos; P.rot = rot;
    P.ghost.position.set(...pos);
    P.ghost.rotation.set(0, 0, rot * DEG);
    this.emit('placingMove', { pos, rot });
  }
  /** Magnetic snap against neighbours and axis-aligned walls. */
  snapToNeighbors(pos, rot, bb, glued, exclude = null) {
    const box = (p) => {
      const c = Math.cos(rot * DEG), s = Math.sin(rot * DEG);
      const xs = [], ys = [];
      for (const x of [bb.min[0], bb.max[0]]) for (const y of [bb.min[1], bb.max[1]]) { xs.push(p[0] + x * c - y * s); ys.push(p[1] + x * s + y * c); }
      return { min: [Math.min(...xs), Math.min(...ys), p[2] + bb.min[2]], max: [Math.max(...xs), Math.max(...ys), p[2] + bb.max[2]] };
    };
    const me = box(pos);
    const kind = this.placing?.def.kind || 'cabinet';
    const others = [...this.model.instances.values()]
      .filter((i) => { if (exclude?.has(i.id)) return false; const k = this.lookup(i.defId)?.kind; return kind === 'cabinet' || kind === 'panel' ? k === 'cabinet' || k === 'panel' || k === 'group' : k !== 'worktop'; })
      .map((i) => this.instanceBounds(i.id));
    for (const w of this.model.room.walls) {
      const f = wallFrame(w);
      if (Math.abs(f.u[0]) > 0.01 && Math.abs(f.u[1]) > 0.01) continue;
      const pts = [w.a, w.b, [w.a[0] + f.n[0] * w.t, w.a[1] + f.n[1] * w.t], [w.b[0] + f.n[0] * w.t, w.b[1] + f.n[1] * w.t]];
      others.push({ wall: true, min: [Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), 0], max: [Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1])), w.h] });
    }
    let best = {};
    for (const o of others) {
      if (!o || !(me.min[2] < o.max[2] - 5 && me.max[2] > o.min[2] + 5)) continue;
      const th = o.wall ? 150 : 70;
      const yOv = me.min[1] < o.max[1] && me.max[1] > o.min[1], xOv = me.min[0] < o.max[0] && me.max[0] > o.min[0];
      const consider = (d, ax) => { if (Math.abs(d) < th && (!best[ax] || Math.abs(d) < Math.abs(best[ax].d))) best[ax] = { d, o }; };
      if (yOv || (!o.wall && Math.abs(me.min[1] - o.min[1]) < 200)) { consider(o.max[0] - me.min[0], 0); consider(o.min[0] - me.max[0], 0); }
      if (xOv || (!o.wall && Math.abs(me.min[0] - o.min[0]) < 200)) { consider(o.max[1] - me.min[1], 1); consider(o.min[1] - me.max[1], 1); }
    }
    const out = [...pos];
    for (const ax of [0, 1]) if (best[ax]) out[ax] += best[ax].d;
    for (const ax of [0, 1]) {
      const b = best[ax], other = 1 - ax;
      if (!b || b.o.wall || best[other] || glued) continue;
      const dBack = b.o.max[other] - box(out).max[other];
      if (Math.abs(dBack) < 120) out[other] += dBack;
    }
    return out;
  }
  commitPlacement(keepGoing) {
    const P = this.placing;
    if (!P || !P.valid) return;
    if (P.place === 'opening') {
      const s = P.def.spec;
      const id = this.model.op(`Add ${s.label.toLowerCase()}`, () => {
        const o = { id: rid('O'), wall: P.wall, type: s.type, at: P.at, w: s.w, h: s.h, sill: s.sill };
        this.model.updateRoom((r) => r.openings.push(o));
        return o.id;
      });
      if (!keepGoing) { this.cancelPlacement(); this.model.select([id]); }
      return;
    }
    const { def, pos, rot, onPlace } = P;
    const id = this.model.op('Place ' + def.name, () => {
      if (!this.model.definitions.has(def.id)) this.model.definitions.set(def.id, def);
      return this.model.addInstance(def.id, pos.map((v) => Math.round(v * 10) / 10), rot, P.gluedWall ? { glued: P.gluedWall } : {}).id;
    });
    for (const fn of REGISTRY.afterPlace || []) { try { fn(id, { wall: P.gluedWall }); } catch (e) { console.error('afterPlace:', e); } } // e.g. js/modules/runs.js
    onPlace?.(id);
    if (keepGoing) return;
    this.cancelPlacement();
    this.model.select([id]);
  }

  // ------------------------------------------------------------------ wall drawing
  wallPoint() {
    const g = this.groundPoint();
    if (!g) return null;
    let p = [Math.round(g.x / 10) * 10, Math.round(g.y / 10) * 10];
    let snapped = false, hit = null;
    const last = this.wallDraw?.pts.at(-1);
    const locked = this.shiftDown && this.inference.locked;
    if (locked?.line) { // Shift: stay on the line that was showing (red axis: same Y; green axis: same X)
      const k = locked.kind === 'x' ? 1 : 0;
      p[k] = locked.at[k];
      hit = { ...locked, at: [p[0], p[1], 0] };
    } else if (locked) { p = [locked.at[0], locked.at[1]]; snapped = true; hit = locked; }
    const inf = hit ? null : this.inference.snapPoint([p[0], p[1], 0]);
    if (inf && !inf.hit.line) { p = [inf.p[0], inf.p[1]]; snapped = true; hit = inf.hit; }
    if (!hit) for (const w of this.model.room.walls) for (const q of [w.a, w.b]) if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 150) { p = [...q]; snapped = true; hit = { kind: 'endpoint', at: [q[0], q[1], 0], wall: w.id }; }
    if (last && !hit) {
      const dx = p[0] - last[0], dy = p[1] - last[1];
      const ang = Math.atan2(dy, dx) / DEG;
      const k = Math.round(ang / 90) * 90;
      if (Math.abs(ang - k) < 7) {
        const L = Math.hypot(dx, dy);
        p = [last[0] + Math.round(Math.cos(k * DEG) * L / 10) * 10, last[1] + Math.round(Math.sin(k * DEG) * L / 10) * 10];
        if (L > 1) hit = { kind: k % 180 === 0 ? 'x' : 'y', at: [p[0], p[1], 0], from: [last[0], last[1], 0], line: true };
      }
    }
    if (!hit && inf?.hit.line) { p = [inf.p[0], inf.p[1]]; hit = inf.hit; } // lined up with another wall's end
    if (hit) this.inference.show(hit); else this.inference.hide();
    return { p, snapped };
  }
  updateWall() {
    const wp = this.wallPoint();
    if (!wp) return;
    this.wallCursor = wp.p;
    const last = this.wallDraw?.pts.at(-1);
    if (!this.wallPreview) {
      this.wallPreview = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#1f6feb', transparent: true, opacity: 0.35, depthWrite: false }));
      this.helpers.add(this.wallPreview);
    }
    if (!last) { this.wallPreview.visible = false; this.emit('wallDraw', { length: 0 }); return; }
    const dx = wp.p[0] - last[0], dy = wp.p[1] - last[1], L = Math.hypot(dx, dy);
    const H = this.model.room.height, t = this.wallT;
    this.wallPreview.visible = L > 1;
    this.wallPreview.scale.set(Math.max(L, 1), t, H);
    const n = [-dy / (L || 1), dx / (L || 1)];
    this.wallPreview.position.set((last[0] + wp.p[0]) / 2 + n[0] * t / 2, (last[1] + wp.p[1]) / 2 + n[1] * t / 2, H / 2);
    this.wallPreview.rotation.set(0, 0, Math.atan2(dy, dx));
    this.emit('wallDraw', { length: L });
  }
  wallClick(exact) {
    const p = exact || this.wallPoint()?.p;
    if (!p) return;
    if (!this.wallDraw) { this.wallDraw = { pts: [p] }; this.emit('wallDraw', { length: 0, started: true }); return; }
    const a = this.wallDraw.pts.at(-1);
    if (Math.hypot(p[0] - a[0], p[1] - a[1]) < 50) return;
    this.model.op('Draw wall', () => this.model.updateRoom((r) => r.walls.push({ id: rid('W'), a: [...a], b: [...p], t: this.wallT, h: r.height })));
    this.wallDraw.pts.push(p);
    const first = this.wallDraw.pts[0];
    if (this.wallDraw.pts.length > 2 && Math.hypot(p[0] - first[0], p[1] - first[1]) < 1) this.endWall();
  }
  /** Measurements box while drawing: exact length along the current direction. */
  wallLength(L) {
    const last = this.wallDraw?.pts.at(-1), cur = this.wallCursor;
    if (!last || !cur) return false;
    const dx = cur[0] - last[0], dy = cur[1] - last[1], d = Math.hypot(dx, dy) || 1;
    this.wallClick([Math.round(last[0] + (dx / d) * L), Math.round(last[1] + (dy / d) * L)]);
    return true;
  }
  endWall() {
    this.wallDraw = null;
    this.inference.hide();
    if (this.wallPreview) this.wallPreview.visible = false;
    this.emit('wallDraw', null);
  }

  // ------------------------------------------------------------------ free modelling: Board (rectangle + lift) and Push/Pull
  /** Start point: the top face under the cursor, else the floor. */
  surfacePoint() {
    const hit = this.hits([this.content, this.roomGroup])[0];
    if (hit) {
      const { p, n } = this.toModel(hit);
      if (n && n.z > 0.7) return new THREE.Vector3(p.x, p.y, Math.max(0, p.z));
    }
    return this.groundPoint();
  }
  snap10(v) { return this.snap.enabled ? Math.round(v / this.snap.grid) * this.snap.grid : Math.round(v); }
  boardPreview() {
    if (!this.boardMesh) {
      this.boardMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: '#0f6e6a', transparent: true, opacity: 0.35, depthWrite: false }));
      this.boardEdges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: '#4f8dff' }));
      this.boardMesh.add(this.boardEdges);
      this.helpers.add(this.boardMesh);
    }
    return this.boardMesh;
  }
  boardBox() {
    const B = this.board;
    const x0 = Math.min(B.a.x, B.b.x), y0 = Math.min(B.a.y, B.b.y);
    const w = Math.max(1, Math.abs(B.b.x - B.a.x)), d = Math.max(1, Math.abs(B.b.y - B.a.y));
    const h = B.h ?? 1;
    return { pos: [x0, y0, h < 0 ? B.a.z + h : B.a.z], w, d, h: Math.max(1, Math.abs(h)) };
  }
  updateBoard() {
    if (!this.board) return;
    const B = this.board;
    if (B.stage === 'rect') {
      const g = this.groundPoint(B.a.z);
      if (!g) return;
      B.b = new THREE.Vector3(this.snap10(g.x), this.snap10(g.y), B.a.z);
    } else {
      // height: closest point between the mouse ray and the vertical line through the rectangle corner
      const P0 = this.root.localToWorld(new THREE.Vector3(B.b.x, B.b.y, B.a.z));
      B.h = this.snap10(this.dragAlong(P0, new THREE.Vector3(0, 1, 0), 0, B.y0));
      if (Math.abs(B.h) > 4000) B.h = Math.sign(B.h) * 4000;
      if (Math.abs(B.h) < 1) B.h = 1;
    }
    const bx = this.boardBox();
    const m = this.boardPreview();
    m.visible = true;
    m.scale.set(bx.w, bx.d, bx.h);
    m.position.set(bx.pos[0] + bx.w / 2, bx.pos[1] + bx.d / 2, bx.pos[2] + bx.h / 2);
    this.emit('board', { stage: B.stage, w: bx.w, d: bx.d, h: bx.h });
  }
  boardClick() {
    if (!this.board) {
      const p = this.surfacePoint();
      if (!p) return;
      this.board = { stage: 'rect', a: new THREE.Vector3(this.snap10(p.x), this.snap10(p.y), Math.round(p.z)), b: null, h: null };
      this.emit('board', { stage: 'rect', w: 0, d: 0 });
      return;
    }
    if (this.board.stage === 'rect') {
      if (!this.board.b || Math.abs(this.board.b.x - this.board.a.x) < 2 || Math.abs(this.board.b.y - this.board.a.y) < 2) return;
      this.board.stage = 'height';
      this.board.h = 18;
      this.board.y0 = this.lastY + 18 / 3;
      this.emit('board', { stage: 'height' });
      return;
    }
    this.commitBoard();
  }
  /** Measurements box while drawing a board: "w,d" for the rectangle, then the height. */
  boardValues(vals) {
    const B = this.board;
    if (!B) return false;
    if (B.stage === 'rect' && vals.length >= 2) {
      const sx = B.b && B.b.x < B.a.x ? -1 : 1, sy = B.b && B.b.y < B.a.y ? -1 : 1;
      B.b = new THREE.Vector3(B.a.x + sx * vals[0], B.a.y + sy * vals[1], B.a.z);
      B.stage = 'height';
      B.h = vals[2] ?? 18;
      if (vals.length >= 3) return this.commitBoard(), true;
      this.updateBoardPreviewOnly();
      return true;
    }
    if (B.stage === 'height') { B.h = vals[0]; this.commitBoard(); return true; }
    return false;
  }
  updateBoardPreviewOnly() {
    const bx = this.boardBox(), m = this.boardPreview();
    m.scale.set(bx.w, bx.d, bx.h);
    m.position.set(bx.pos[0] + bx.w / 2, bx.pos[1] + bx.d / 2, bx.pos[2] + bx.h / 2);
  }
  commitBoard() {
    const bx = this.boardBox();
    this.endBoard();
    this.emit('boardDone', bx);
  }
  endBoard() {
    this.board = null;
    if (this.boardMesh) this.boardMesh.visible = false;
    this.emit('board', null);
  }

  /**
   * Drag distance along the world axis A from the start: closest point between the mouse ray and the line,
   * or — when the axis points at the camera — the mouse's vertical screen movement scaled to that depth.
   */
  dragAlong(P0, A, t0, y0) {
    if (Math.abs(A.dot(this.raycaster.ray.direction)) > 0.9) {
      const dist = this.camera.position.distanceTo(P0);
      const perPx = this.camera.isOrthographicCamera ? (this.camera.top - this.camera.bottom) / this.camera.zoom / this.container.clientHeight : (2 * dist * Math.tan((this.camera.fov * DEG) / 2)) / this.container.clientHeight;
      return (y0 - this.lastY) * perPx;
    }
    return this.rayLineParam(P0, A) - t0;
  }
  /** Parameter t along the world line P0 + t·A closest to the current mouse ray (A unit). */
  rayLineParam(P0, A) {
    const O = this.raycaster.ray.origin, D = this.raycaster.ray.direction;
    const w = O.clone().sub(P0);
    const b = A.dot(D), d = A.dot(w), e = D.dot(w);
    const den = 1 - b * b;
    if (Math.abs(den) < 1e-6) return 0;
    return (d - b * e) / den;
  }
  /** Push/Pull: grab a face of a board, worktop or cabinet and drag it along its normal. */
  startPush(e) {
    this.setPointer(e);
    const hit = this.hits([this.content])[0];
    const id = hit && this.instanceOf(hit.object);
    if (!id) return;
    const inst = this.model.instances.get(id);
    const def = this.lookup(inst.defId);
    const keys = { panel: ['w', 'd', 'h'], worktop: ['w', 'd', 't'], cabinet: ['w', 'd', 'h'] }[def?.kind];
    if (!keys || inst.locked) return;
    const { n } = this.toModel(hit);
    if (!n) return;
    const r = -inst.rot * DEG;
    const ln = [n.x * Math.cos(r) - n.y * Math.sin(r), n.x * Math.sin(r) + n.y * Math.cos(r), n.z];
    const axis = [0, 1, 2].reduce((bi, i) => (Math.abs(ln[i]) > Math.abs(ln[bi]) ? i : bi), 0);
    const sign = Math.sign(ln[axis]);
    if (def.kind === 'cabinet' && axis === 2 && sign < 0) return;
    // outward direction in world space
    const lv = [0, 0, 0]; lv[axis] = sign;
    const c = Math.cos(inst.rot * DEG), s = Math.sin(inst.rot * DEG);
    const mv = new THREE.Vector3(lv[0] * c - lv[1] * s, lv[0] * s + lv[1] * c, lv[2]);
    const A = mv.clone().applyQuaternion(this.root.getWorldQuaternion(new THREE.Quaternion())).normalize();
    this.controls.enabled = false;
    this.model.select([id]);
    this.push = { id, defId: def.id, key: keys[axis], axis, sign, P0: hit.point.clone(), A, mv, t0: 0, spec0: JSON.parse(JSON.stringify(def.spec)), pos0: [...inst.pos], delta: 0, base: this.model.lastOp(), op: null };
    this.push.t0 = this.rayLineParam(this.push.P0, A);
    this.push.y0 = e.clientY;
  }
  updatePush() {
    const P = this.push;
    const def = this.lookup(P.defId), inst = this.model.instances.get(P.id);
    let delta = this.snap10(this.dragAlong(P.P0, P.A, P.t0, P.y0));
    const min = def.kind === 'cabinet' ? 100 : 3;
    delta = Math.max(min - P.spec0[P.key], delta);
    if (delta === P.delta) return;
    P.delta = delta;
    def.spec[P.key] = Math.round((P.spec0[P.key] + delta) * 10) / 10;
    inst.pos = P.sign < 0 ? P.pos0.map((v, i) => v + [P.mv.x, P.mv.y, P.mv.z][i] * delta) : [...P.pos0];
    this.rebuildDefinition(P.defId);
    this.emit('push', { key: P.key, value: def.spec[P.key], delta });
  }
  endPush() {
    const P = this.push;
    this.push = null;
    this.controls.enabled = true;
    if (P) this.lastPush = P; // a size typed next sets this face exactly (applyExactPush)
    if (!P || !P.delta) return;
    const def = this.lookup(P.defId), inst = this.model.instances.get(P.id);
    const finalSpec = JSON.parse(JSON.stringify(def.spec)), finalPos = [...inst.pos];
    def.spec = JSON.parse(JSON.stringify(P.spec0)); inst.pos = [...P.pos0]; // restore so the undo snapshot holds the old state
    this.model.op('Push/Pull', () => {
      this.model.updateDefinition(P.defId, (d) => { d.spec = finalSpec; });
      this.model.updateInstance(P.id, (i) => { i.pos = finalPos.map((v) => Math.round(v * 10) / 10); });
    });
    P.op = this.model.lastOp();
  }

  // ------------------------------------------------------------------ tape
  tapePoint() {
    const hit = this.hits([this.content, this.roomGroup])[0];
    if (hit) {
      const { p } = this.toModel(hit);
      const id = this.instanceOf(hit.object);
      if (id) {
        const b = this.instanceBounds(id);
        for (const x of [b.min[0], b.max[0]]) for (const y of [b.min[1], b.max[1]]) for (const z of [b.min[2], b.max[2]]) if (Math.hypot(p.x - x, p.y - y, p.z - z) < 40) return { p: new THREE.Vector3(x, y, z), snapped: true };
      }
      return { p, snapped: false };
    }
    const g = this.groundPoint();
    return g ? { p: g, snapped: false } : null;
  }
  tapeClick() {
    const pt = this.tapePoint();
    if (!pt) return;
    if (!this.tape) {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([pt.p, pt.p]), new THREE.LineDashedMaterial({ color: '#e5484d', dashSize: 25, gapSize: 15, depthTest: false }));
      line.renderOrder = 20;
      this.measures.add(line);
      this.tape = { a: pt.p.clone(), line };
      return;
    }
    const len = this.tape.a.distanceTo(pt.p);
    this.emit('measure', { length: len, final: true });
    const label = this.makeLabel('dim-label fixed');
    label.textContent = `${Math.round(len)} mm`;
    this.tape.line.userData.label = label;
    this.tape.line.userData.mid = this.tape.a.clone().add(pt.p).multiplyScalar(0.5);
    this.tape = null;
    this.tapeLabel.style.display = 'none';
  }
  updateTape() {
    const pt = this.tapePoint();
    if (!pt || !this.tape) return;
    const pos = this.tape.line.geometry.attributes.position;
    pos.setXYZ(1, pt.p.x, pt.p.y, pt.p.z);
    pos.needsUpdate = true;
    this.tape.line.computeLineDistances();
    this.tape.end = pt.p.clone();
    this.emit('measure', { length: this.tape.a.distanceTo(pt.p), snapped: pt.snapped });
  }
  endTape() { if (this.tape) { this.measures.remove(this.tape.line); this.tape = null; } this.tapeLabel.style.display = 'none'; }
  clearMeasures() { this.endTape(); for (const l of [...this.measures.children]) { l.userData.label?.remove(); this.measures.remove(l); } }

  // ------------------------------------------------------------------ views & scenes
  contentBounds() {
    const ids = this.model.selection.size ? [...this.model.selection].filter((id) => this.model.instances.has(id)) : [...this.model.instances.keys()];
    const b = this.selectionBounds(ids);
    if (b && this.model.selection.size) return b;
    const rb = this.roomBounds && this.model.room.walls.length ? this.roomBounds : null;
    if (b && rb) return { min: b.min.map((v, i) => Math.min(v, rb.min[i])), max: b.max.map((v, i) => Math.max(v, rb.max[i])) };
    return b || rb || { min: [0, -3000, 0], max: [4000, 0, 2600] };
  }
  setView(name) {
    const b = this.contentBounds();
    const c = new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2);
    const dirs = { iso: [0.55, -1, 0.62], top: [0, -0.0001, 1], front: [0, -1, 0.12], back: [0, 1, 0.12], left: [-1, 0, 0.12], right: [1, 0, 0.12] };
    const d = new THREE.Vector3(...(dirs[name] || dirs.iso)).normalize();
    const size = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2], 1500);
    const dist = (size / (2 * Math.tan((this.persp.fov * DEG) / 2))) * 1.15;
    this.flyTo(this.root.localToWorld(c.clone().add(d.multiplyScalar(dist))), this.root.localToWorld(c.clone()));
  }
  zoomExtents() { this.setView(this.lastView || 'iso'); }
  /** Frame the given instances (default: the selection) from the current direction. */
  zoomTo(ids = [...this.model.selection]) {
    const b = this.selectionBounds(ids.filter((id) => this.model.instances.has(id)));
    if (!b) return this.zoomExtents();
    const c = this.root.localToWorld(new THREE.Vector3((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2));
    const size = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2], 400);
    const dist = (size / (2 * Math.tan((this.persp.fov * DEG) / 2))) * 1.4;
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.flyTo(c.clone().add(dir.multiplyScalar(dist)), c);
  }
  flyTo(eye, target) { this.fly = { e0: this.camera.position.clone(), t0: this.controls.target.clone(), e1: eye, t1: target, k: 0 }; }
  cameraState() { return { p: this.camera.position.toArray(), t: this.controls.target.toArray(), ortho: this.camera === this.ortho, ...(this.camera.isPerspectiveCamera ? { fov: this.camera.fov } : {}) }; }
  applyCameraState(s) {
    this.setProjection(!!s.ortho);
    if (s.fov > 0 && !s.ortho) for (const c of new Set([this.persp, this.camera])) if (c.isPerspectiveCamera) { c.fov = s.fov; c.updateProjectionMatrix(); } // scenes keep their lens
    this.flyTo(new THREE.Vector3(...s.p), new THREE.Vector3(...s.t));
  }
  setProjection(ortho) {
    const to = ortho ? this.ortho : this.persp;
    if (this.camera === to) return;
    if (ortho) { this.persp.position.copy(this.camera.position); this.updateOrtho(); this.ortho.zoom = 1; }
    to.position.copy(this.camera.position);
    to.quaternion.copy(this.camera.quaternion);
    to.updateProjectionMatrix();
    this.useCamera(to);
  }
  useCamera(cam) {
    this.camera = cam;
    this.controls.object = cam;
    this.gizmo.camera = cam;
    this.controls.update();
  }

  // ------------------------------------------------------------------ shift lens (two-point perspective)
  /**
   * Lens shift of a perspective camera: [x, y] in frame widths / heights (an off-centre frustum, as a shift lens
   * slides the image on the film). 0 = the ordinary centred camera. PROFIN Render takes the same numbers
   * (setCamera({ shift })), so both draw the same pixels.
   */
  setLensShift(cam, sx = 0, sy = 0) {
    if (!cam?.isPerspectiveCamera) return;
    cam.userData.shift = [sx, sy];
    if (!sx && !sy) { if (cam.view?.enabled) cam.clearViewOffset(); return; }
    const a = cam.aspect; // setViewOffset sets aspect = fullWidth / fullHeight: keep the camera's own
    cam.setViewOffset(a, 1, sx * a, -sy, a, 1); // three.js view offset, in units of the full frame
  }
  lensShift(cam = this.camera) { return cam?.isPerspectiveCamera && cam.view?.enabled ? [...(cam.userData.shift || [0, 0])] : [0, 0]; }
  /**
   * Straighten verticals: keep the camera level (no tilt) and frame the orbit target with a vertical lens shift
   * instead, like an architectural photographer's shift lens. Derived from position + target only (idempotent).
   * A tilt beyond `maxShift` stays as a tilt; near-vertical views (plan) are left alone. Returns the shift.
   */
  levelCamera(cam = this.camera, target = this.controls.target, maxShift = 0.5) {
    if (!cam?.isPerspectiveCamera) return 0;
    const d = target.clone().sub(cam.position), hl = Math.hypot(d.x, d.z);
    const pitch = Math.atan2(d.y, hl);
    if (hl < 1e-6 || Math.abs(pitch) > 75 * DEG) { this.setLensShift(cam, 0, 0); return 0; }
    const tanH = Math.tan((cam.fov * DEG) / 2) / (cam.zoom || 1);
    const s = Math.max(-maxShift, Math.min(maxShift, Math.tan(pitch) / (2 * tanH)));
    const tilt = pitch - Math.atan(2 * s * tanH);
    cam.up.set(0, 1, 0);
    cam.lookAt(cam.position.clone().add(new THREE.Vector3(d.x, Math.tan(tilt) * hl, d.z)));
    this.setLensShift(cam, 0, s);
    return s;
  }
  setStyle(patch) {
    Object.assign(this.style, patch);
    this.matCache.clear();
    this.templates.clear();
    this.renderer.shadowMap.enabled = this.style.shadows;
    this.sun.castShadow = this.style.shadows;
    for (const id of this.model.instances.keys()) this.syncInstance(id, true);
    this.buildRoom();
    this.applyTags();
    this.updateSelection();
  }

  // ------------------------------------------------------------------ export
  /** Small JPEG data URL of the current view (scene thumbnails), without helpers and gizmo. */
  thumbnail(w = 192, h = 108) {
    const vis = [this.helpers.visible, this.gizmo.visible];
    this.helpers.visible = this.gizmo.visible = false;
    this.updateCutaway(false);
    this.renderer.render(this.scene, this.camera);
    const src = this.renderer.domElement, c = document.createElement('canvas');
    c.width = w; c.height = h;
    const k = Math.max(w / src.width, h / src.height), sw = w / k, sh = h / k;
    c.getContext('2d').drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, w, h);
    [this.helpers.visible, this.gizmo.visible] = vis;
    this.needsRender = true;
    return c.toDataURL('image/jpeg', 0.72);
  }
  screenshot() {
    const vis = [this.helpers.visible, this.gizmo.visible];
    this.helpers.visible = this.gizmo.visible = false;
    this.updateCutaway(false);
    this.renderer.render(this.scene, this.camera);
    this.needsRender = true; // the next frame restores helpers on screen
    const url = this.renderer.domElement.toDataURL('image/png');
    [this.helpers.visible, this.gizmo.visible] = vis;
    return url;
  }
  /** The model (and the room) for export: metres, Y up — what GLB, USDZ and the share viewer use. */
  exportWrap() {
    const wrap = new THREE.Group();
    const c = this.content.clone();
    c.traverse((o) => { if (o.userData.helper) o.parent?.remove(o); });
    wrap.add(c, this.roomGroup.clone());
    wrap.rotation.x = -Math.PI / 2;
    wrap.scale.setScalar(0.001);
    wrap.updateMatrixWorld(true);
    return wrap;
  }
  exportGLB() {
    return new Promise((resolve, reject) => {
      new GLTFExporter().parse(this.exportWrap(), resolve, reject, { binary: true, onlyVisible: true });
    });
  }

  // ------------------------------------------------------------------ loop
  frame() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    let moving = false;
    if (this.fly) {
      const f = this.fly;
      f.k = Math.min(1, f.k + dt * 2.6);
      const e = 1 - Math.pow(1 - f.k, 3);
      this.camera.position.lerpVectors(f.e0, f.e1, e);
      this.controls.target.lerpVectors(f.t0, f.t1, e);
      if (this.camera.isOrthographicCamera) { this.persp.position.copy(this.camera.position); this.updateOrtho(); }
      if (f.k >= 1) this.fly = null;
      moving = true;
    }
    for (const a of this.anim) { a.t = Math.min(1, a.t + dt * 2.2); this.applyOpen(a.o, a.from + (a.to - a.from) * a.t); moving = true; }
    const animating = this.anim.length;
    this.anim = this.anim.filter((a) => a.t < 1);
    if (this.anim.length < animating) this.batcher?.schedule(60); // a door finished moving: back into its batch
    const E = this.explode;
    if (E && E.k !== E.to) { E.k = E.to > E.k ? Math.min(E.to, E.k + dt * 1.8) : Math.max(E.to, E.k - dt * 1.8); for (const o of this.objects.values()) this.applyExplode(o, E.k); moving = true; if (E.k === 0) this.batcher?.schedule(0); }
    if (this.walk) { this.walk.update(dt); moving = true; } // first-person walk (js/view/walk.js)
    else if (this.controls.update()) moving = true;
    if (this.straight) this.levelCamera(); // two-point perspective (render views)
    if (this.renderHook) { this.updateCutaway(true); this.renderHook(moving); this.updateLabels(); return; }
    // Draw only when something changed: camera movement, an animation, a flagged change (needsRender), recent
    // input (wake) — plus a 2 fps heartbeat so anything that edits the scene without a flag still shows up.
    const now = performance.now();
    if (!(moving || this.needsRender || now < this.wakeUntil || now - this.lastDraw > 500)) return;
    this.needsRender = false;
    this.lastDraw = now;
    this.updateCutaway(false);
    this.renderer.render(this.scene, this.camera);
    this.updateLabels();
    this.emit('draw');
  }
  /** Keep drawing for `ms` more milliseconds (after input or a change without its own flag). */
  wake(ms = 250) { this.wakeUntil = Math.max(this.wakeUntil || 0, performance.now() + ms); }
  project(v) {
    const w = this.root.localToWorld(v.clone()).project(this.camera);
    if (w.z > 1) return null;
    return [(w.x * 0.5 + 0.5) * this.container.clientWidth, (-w.y * 0.5 + 0.5) * this.container.clientHeight];
  }
  updateLabels() {
    this.inference.updateLabel();
    const ids = [...this.model.selection].filter((id) => this.model.instances.has(id));
    const show = ids.length && !this.placing && !this.renderHook;
    if (show) {
      const b = this.selectionBounds(ids);
      const s = this.project(tmpV.set((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2]));
      if (s) {
        this.labelEl.style.display = 'block';
        this.labelEl.style.transform = `translate(${s[0]}px, ${s[1] - 26}px) translate(-50%, -100%)`;
        this.labelEl.textContent = `${Math.round(b.max[0] - b.min[0])} × ${Math.round(b.max[1] - b.min[1])} × ${Math.round(b.max[2] - b.min[2])} mm`;
      } else this.labelEl.style.display = 'none';
    } else this.labelEl.style.display = 'none';
    if (this.tape?.end) {
      const s = this.project(this.tape.a.clone().add(this.tape.end).multiplyScalar(0.5));
      if (s) { this.tapeLabel.style.display = 'block'; this.tapeLabel.style.transform = `translate(${s[0]}px, ${s[1]}px) translate(-50%, -130%)`; this.tapeLabel.textContent = `${Math.round(this.tape.a.distanceTo(this.tape.end))} mm`; }
    }
    for (const l of this.measures.children) {
      const el = l.userData.label;
      if (!el) continue;
      const s = this.project(l.userData.mid);
      if (s && !this.renderHook) { el.style.display = 'block'; el.style.transform = `translate(${s[0]}px, ${s[1]}px) translate(-50%, -130%)`; } else el.style.display = 'none';
    }
  }
}
