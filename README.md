# Tidepool Sudoku

A personal sudoku app that runs in the browser and works offline once installed.

Play: https://kacemb1374.github.io/tidepool-sudoku/
On iPhone, open the link in Safari, tap Share, then **Add to Home Screen**.

## Files
- `index.html`, `sw.js`, `manifest.webmanifest`, `icon-*.png`: the published, offline-ready app.
- `src/engine.js`: puzzle generator, solver and hint techniques.
- `src/app.html`: screens, board, menus and settings. `build.sh` inlines the engine; `build-pwa.sh` makes the offline build.
- `tools/`: scripts used to find tutorial example boards and to check hint soundness.
