# PROFIN Studio

| Folder | What it is |
|---|---|
| `profin-studio/` | The web app: a kitchen and furniture planner with its own WebGPU renderer. Plain HTML and JavaScript, no build step. See [profin-studio/README.md](profin-studio/README.md). |
| `aj-archive/` | Internal reference: the old SketchUp extension suite (source, data, docs) that features were ported from. Not deployed. |
| `reference/` | Internal reference: old offers and invoices. Private data, not deployed. |

## Run locally

```bash
node profin-studio/serve.mjs
```

Open http://localhost:5178.

## Deploy on Vercel

Import this repository in Vercel and keep the defaults: `vercel.json` sets no install or build step and publishes `profin-studio/` as the site. `.vercelignore` keeps `aj-archive/`, `reference/` and the internal docs out of the deployment. Three.js loads from the jsDelivr CDN, so visitors need internet access.
