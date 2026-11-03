# Vendored: Intel Open Image Denoise for the web

Used by the PROFIN VRAY engine (`js/render/vray-denoise.js`). Needs WebGPU; without it PROFIN VRAY keeps its bilateral denoiser.

| File | Source | Licence |
|---|---|---|
| `oidn.js` | npm `oidn-web@0.5.0`, `dist/oidn.js` (self-contained ES module) | MIT, `LICENSE` |
| `weights/rt_hdr_alb_nrm.tza` | Open Image Denoise HDR + albedo + normal weights, from `github.com/pissang/oidn-web@0.5.0/weights` (the upstream `RenderKit/oidn-weights` repository stores them in Git LFS) | Apache 2.0, `weights/LICENSE.txt` |

To update: replace `oidn.js` from a newer `oidn-web` release and the weights from the same release's `weights/` folder.
