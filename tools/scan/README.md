Training and testing the photo reader. The scripts work in `/tmp/w`.

1. Install open fonts from npm (`@fontsource/*`) in `/tmp/w/fonts`, then `fonts.py` converts them. Eight typefaces are held out for testing.
2. `gen.py 200000` draws the training squares, `train.py 10` trains the network (JAX), `export.py net.npz ../../src/digit-net.json` packs it.
3. `puz.js`, `render.js` and `photo.py` make test puzzles, pages and simulated photos. `bench.js new 0 1` reads them in Chromium and `report.py new` prints the results. `old` and `kb` compare against other readers, which are not included here.
