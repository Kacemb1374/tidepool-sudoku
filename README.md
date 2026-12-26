# Tidepool Sudoku

A personal sudoku app that runs in the browser and works offline once installed.

Play: https://kacemb1374.github.io/tidepool-sudoku/
On iPhone, open the link in Safari, tap Share, then **Add to Home Screen**.

## Files
- `index.html`, `sw.js`, `manifest.webmanifest`, `icon-*.png`: the published, offline-ready app.
- `src/engine.js`: puzzle generator, solver and hint techniques.
- `src/app.html`: screens, board, menus and settings. `src/build.sh` inlines the engine; `src/build-pwa.sh` makes the offline build (run from anywhere).
- `src/scan-local.js`: Scan a puzzle without internet. Finds the grid, lets the player check its corners, then a small neural network (`src/digit-net.json`, 63 KB) reads each square and the solver double-checks the result.
- `tools/scan/`: how the network was trained and tested (see its README).
- `tools/`: scripts used to find tutorial example boards and to check hint soundness.
