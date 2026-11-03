// Web Worker: draws full-size procedural textures (and their normal maps) off the main thread.
// Message in:  { id, type, color ('#rrggbb'), seed, size }      → { id, size, px, normal }
//              { id, px, w, h }  (normal map of given pixels)   → { id, w, h, normal }
// Pixel buffers are transferred, not copied.
import { GEN, normalPixels } from './textures-gen.js';

self.onmessage = ({ data }) => {
  const { id } = data;
  try {
    if (data.px) {
      const normal = normalPixels(data.px, data.w, data.h);
      self.postMessage({ id, w: data.w, h: data.h, normal }, [normal.buffer]);
      return;
    }
    const { type, color, seed, size } = data;
    const px = GEN[type](color, seed, size);
    const normal = normalPixels(px, size, size);
    self.postMessage({ id, size, px, normal }, [px.buffer, normal.buffer]);
  } catch (e) {
    self.postMessage({ id, error: String(e?.message || e) });
  }
};
