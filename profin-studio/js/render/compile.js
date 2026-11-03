// PROFIN Render — scene compile: a Three.js scene → CompiledScene (plain typed arrays, GPU-ready).
//
// CompiledScene = {
//   geometry:  { pos, attr, mat, triCount, nodes, nodeCount, depth, bounds, bvhMs }   (triangles in BVH leaf order)
//   materials: { data, count, textures }                                         (compile-materials.js)
//   lights:    { data, count, env, background, groupsUsed }                       (compile-lights.js)
//   groupsUsed: Set<number>   light groups with at least one emitter (LightMix slots are allocated for these)
//   stats: { triangles, meshes, materials, textures, lights, bvhNodes, bvhMs, compileMs }
// }
// Units: metres, world space of the viewer (Y up). `opts.scale` converts scene units (the viewer uses mm).

import { compileGeometry, reorderTriangles, trianglePositions } from './compile-geometry.js';
import { createMaterialCompiler, emissionGroupForRole } from './compile-materials.js';
import { compileLights, defaultLightGroup } from './compile-lights.js';
import { buildBVH } from './bvh.js';

const visibleChain = (o) => { for (let c = o; c; c = c.parent) if (!c.visible) return false; return true; };
const renderable = (m) => m && m.visible !== false && !m.isShadowMaterial && !m.isLineBasicMaterial && !m.isPointsMaterial && !m.isSpriteMaterial
  && (m.isMeshStandardMaterial || m.isMeshBasicMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial);

/**
 * @param {THREE.Scene} scene
 * @param {object} opts
 *   scale        scene units → metres (default 0.001)
 *   groupOfMesh  (mesh) → light group of the mesh's emissive surfaces (default: by userData.prim.role)
 *   lightGroupOf (light) → light group (default: userData.lightGroup, else by light kind)
 *   previous     an earlier CompiledScene whose geometry/materials can be reused
 *   reuseGeometry true → keep previous.geometry and previous.materials (only lights/environment change)
 */
export function compileScene(scene, opts = {}) {
  const t0 = performance.now();
  const scale = opts.scale ?? 0.001;
  const groupOfMesh = opts.groupOfMesh || ((mesh) => emissionGroupForRole(mesh.userData?.prim?.role));
  scene.updateMatrixWorld(true);

  let geometry, materials, meshes = 0;
  if (opts.reuseGeometry && opts.previous) {
    ({ geometry, materials } = opts.previous);
  } else {
    const mc = createMaterialCompiler({ scale });
    const entries = [];
    scene.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || o.userData?.helper || !visibleChain(o)) return;
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      if (!ms.some(renderable)) return;
      const g = groupOfMesh(o);
      entries.push({ mesh: o, materialIndex: (m) => (renderable(m) ? mc.add(m, g) : -1) });
    });
    meshes = entries.length;
    const raw = compileGeometry(entries, { scale });
    const bvh = buildBVH(trianglePositions(raw));
    const sorted = reorderTriangles(raw, bvh.order);
    geometry = { pos: sorted.pos, attr: sorted.attr, mat: sorted.mat, triCount: sorted.triCount, bounds: sorted.bounds, nodes: bvh.nodes, nodeCount: bvh.nodeCount, depth: bvh.depth, bvhMs: bvh.ms, meshes };
    materials = mc.finish();
  }
  const lights = compileLights(scene, { scale, lightGroupOf: opts.lightGroupOf || defaultLightGroup });
  const groupsUsed = new Set(lights.groupsUsed);
  for (let i = 0; i < materials.count; i++) { const g = materials.data[i * 32 + 23]; if (g >= 0) groupsUsed.add(g); }
  groupsUsed.add(0); // the environment slot always exists
  return {
    geometry, materials, lights, groupsUsed,
    stats: {
      triangles: geometry.triCount, meshes: geometry.meshes, materials: materials.count, textures: materials.textures.length,
      lights: lights.count, bvhNodes: geometry.nodeCount, bvhDepth: geometry.depth, bvhMs: geometry.bvhMs, compileMs: performance.now() - t0,
    },
  };
}
