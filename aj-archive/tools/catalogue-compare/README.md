# Catalogue comparison scripts

Compare the old template files with the PROFIN catalogue (see `../../docs/CATALOGUE_COMPARISON.md`). Run from this folder:

```bash
node compare.mjs        # writes results.json (PROFILE=GP-FULL node compare.mjs: handleless designs use that channel profile)
node report.mjs         # writes ../../docs/catalogue-comparison.csv
node classic.mjs        # rebuilds profin-studio/js/data/classic-series.js (SHOW=glass node classic.mjs lists differences)
node side.mjs CORNER-BLIND-900-R CP900-R-1F1D   # one old template next to one PROFIN template
```

The paths at the top of each script point at this computer's project folder (`C:/Users/Acer/Desktop/claude`); change them if the project moves.
