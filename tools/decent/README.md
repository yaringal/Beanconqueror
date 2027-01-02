# Tools for the Decent profiles feature

Scripts used to build and check the Decent profile support
(`src/classes/decent`, `docs/decent-profiles.md`). They are development
tools, not part of the app. Several were written for one machine's layout
and carry absolute paths near the top (`/home/claude/beanconqueror`,
`/tmp/...`): change those to yours.

## screenshots/ – the docs pictures

The pictures in `docs/images/decent-profiles` come from the running web
build, driven by Puppeteer, with simulated sensors – never mocked values.

1. `build-web-for-shots.sh` – builds `www/browser` (`ng build
   --configuration=ci`) with `brew-brewing-graph.component.ts` patched for
   a browser: the sensor checks return false, the random demo data is off,
   and the auto-start note can be shown (`localStorage.docsStartNote`).
   The file is backed up first and restored after the build; check
   `git diff --stat` on it afterwards. Then serve the build:
   `cd www/browser && python3 -m http.server 8100`.
2. `drive.js` (`npm install` here for Puppeteer) – runs a JSON list of
   steps: `go`, `wait`, `click` (by text), `tap` (by selector), `eval`,
   `shot`. It keeps a browser profile, so the app's data persists between
   runs.
3. `docs_shots.py PART [CACHE_BUST]` – prints the steps for one docs part
   (3, 6, 11, 12, 13, 14, 15). Simulated shots run in real time, so a part
   with a shot takes up to a few minutes:
   `node drive.js "$(python3 docs_shots.py 6 $(date +%s))"`.
   The `RECT name [x,y,w,h]` lines it prints are needed by step 4.
4. `annotate_docs.py RAW_DIR RUN_LOG DOCS_DIR [OLD_DIR]` – copies the
   plain pictures, crops 13–15 and adds the red boxes and labels to 3 and
   6 (carried over from the previous pictures when given, else drawn).
   Run on the previous shots it reproduces the committed images.
5. `check_shots.py` – the quick verification scenarios (a profile before
   its shot, a shot in progress, pause / resume, switching profiles).

`localStorage.decentSimGrind` = `fine` / `coarse` simulates a grind well off
the profile's target (used for the after-shot advice picture).

## realshots/ – fitting the shot model to real shots

The shot model (`decentShotModel.ts`) is fitted to real shots shared on
visualizer.coffee. Shot data belongs to the people who shared it, so it
isn't kept here – fetch it again:

- DE1 shots: `test/files` of github.com/miharekar/visualizer (de1app
  `.shot` files).
- Any shot on visualizer.coffee: save the shot page from a browser (Chrome
  saves `.mht`). The page carries the chart data in a
  `data-shot-charts-shot-data-value` attribute; its JSON API only includes
  the curves for signed-in accounts.

Scripts:

- `extract_mht.py PAGE.mht ...` – pulls the curves, summary and notes out of
  saved pages (into `/tmp/vzdata/<name>.json`).
- `show_shot.py SHOT.json ...` – prints a shot every 2 s and when pressure
  built and the drops came.
- `extract_de1_shots.py OUT.json TEST_FILES [MHT_JSON ...]` – the DE1
  shots with their pump flow, for fitting.
- `model.py`, `fit.py` – the model in Python, replayed with each shot's
  measured pump flow, and a Nelder–Mead fit of the shared constants plus
  one resistance per shot. With five shots the constants aren't pinned
  down on their own: the app uses rounded values checked against
  profile-driven predictions (`analysis/sweep-model-constants.sh`).
- `plot_model_vs_real.py` – real shots against the old and new model.

## analysis/ – checks across the profile corpus

TypeScript run with esbuild against the app's sources, e.g.
`npx esbuild real-shot-regression.ts --bundle --platform=node
--outfile=out.js && node out.js`. The corpus is de1app's profiles, the
de1app_profiles collection and A-Flow, cloned under `/home/claude/ref`.

- `hand-phases-corpus.ts` with `hand-phases-algorithm.ts` – the hand-phase
  grouping over all profiles (572 steps → 424 phases when validated).
- `*.tpl.ts` – templates with `BASE` standing for a `src/classes/decent`
  folder: substitute the current one and a `git archive` of the previous
  commit to compare old and new code (`phases-old-vs-new`,
  `stop-weight-old-vs-new`, `model-curves`).
- `real-shot-regression.ts`, `replay-real-shots.ts`, `profile-vs-real.ts`,
  `bianca-fill.ts` – the model against the real shots (the numbers behind
  `__tests__/decentRealShots.spec.ts`).
- `sweep-model-constants.sh FILL AIR WET DRY_R EXPONENT` – tries model
  constants in a scratch copy of the sources against the real shots.
