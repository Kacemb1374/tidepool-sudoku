# Tidepool Sudoku

A personal sudoku app that runs in the browser and works offline once installed.

Play: https://kacemb1374.github.io/tidepool-sudoku/
On iPhone, open the link in Safari, tap Share, then **Add to Home Screen**.

## Files
- `index.html`, `sw.js`, `manifest.webmanifest`, `icon-*.png`: the published, offline-ready app.
- `src/engine.js`: puzzle generator, solver and hint techniques.
- `src/app.html`: screens, board, menus and settings. `src/build.sh` inlines the engine; `src/build-pwa.sh` makes the offline build (run from anywhere).
- `src/scan-local.js`: Scan a puzzle in the offline build. Reads the photo on the phone: the player lines up the grid's corners, then Tesseract (in `vendor/`, Apache-2.0) reads each digit. The reader downloads the first time the app opens online, then works offline.
- `tools/`: scripts used to find tutorial example boards and to check hint soundness.
