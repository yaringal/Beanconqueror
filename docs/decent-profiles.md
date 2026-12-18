# Following Decent profiles in Beanconqueror

Beanconqueror can load Decent Espresso (DE1) profiles and follow them live on
any espresso machine, using a smart scale and/or a pressure sensor. Without
either, it simulates the sensors so the feature can be tried and practised.

## Where to find it

- **Brew screen → "While brewing" card → graph icon** (choose reference
  graph). The button is there even with no scale or pressure sensor
  connected.
- In the chooser, **+** adds a graph: upload a Decent profile (`.json` from
  de1app / visualizer.coffee, or a legacy `.tcl`) or tap **Create D-Flow
  profile**. Profiles also appear in the Graphs section (Settings → show
  graph section).
- **Preparation (machine) → edit → "Following Decent profiles"**: machine
  preset (Lelit Bianca, Bianca V3 Low Flow, E61 with flow control) and
  values used to estimate what no sensor measures. Beanconqueror does not
  drive a machine: a person always follows the profile by hand. (A DE1
  preset is used internally to preview a profile as designed.)

## Supported formats and profiles

- de1app v2 JSON, visualizer.coffee profile/shot JSON (profile under
  `profile` / `data.profile`), legacy TCL.
- Simple pressure (`settings_2a`) and flow (`settings_2b`) profiles are
  expanded into steps exactly like de1app's `pressure_to_advanced_list` /
  `flow_to_advanced_list`, including de1app's second "forced rise" quirk.
- Advanced profiles: all 92 profiles shipped with de1app, de1app_profiles and
  the A-Flow plugin parse, predict and run to completion in simulation
  (Gagné's Adaptive Shot intentionally has no stop: "Stop by hand").
- D-Flow is recognised (also when renamed) and its dials can be edited;
  `update_D-Flow` is ported 1:1 (fill exit = infuse pressure below 2.8 bar,
  else infuse/2 + 0.6, minimum 1.2 bar).

Temperatures are ignored for tracking.

## How a step ends

Same rules as a DE1, evaluated on measured values where a sensor exists and
on the shot model's estimate otherwise:

| Rule | DE1 | Beanconqueror |
| --- | --- | --- |
| time limit (`seconds`) | firmware | same |
| `seconds` = 0 | step skipped | same (A-Flow uses this to toggle stages) |
| pressure exit | group pressure | pressure sensor; model estimate without one |
| flow exit | pump flow into the group | model pump flow until the first drops, scale flow afterwards |
| move on at weight (`weight`) | de1app, cumulative scale weight | same |
| volume (`volume`) | firmware `MaxVol` | **estimated** pumped volume during the step |
| stop at weight | after preinfusion steps and 5 s | same |
| smooth transition | firmware `Interpolate`: setpoint ramps over the step | same; an early exit cuts the ramp short, as on a DE1 |

## Where it differs from the reference (de1app / DE1 firmware / D-Flow)

1. **Flow is not measured at the pump.** A scale sees cup flow, which is 0
   until the puck drips. Flow exits therefore use the model's pump flow
   before the first drops and the scale's flow after them (pump ≈ cup flow
   once the puck is saturated).
2. **Volume is estimated**, from the machine's flow settings and the model.
   On a DE1 the firmware counts it. Whether `MaxVol` counts per step or since
   the start is not documented in de1app; we count per step.
3. **Missing sensors are estimated.** Without a pressure sensor, "fill until
   1.5 bar" ends at the modelled fill time instead of the 25 s limit.
4. **Look-ahead on weight.** If the current step's exit can only be estimated
   and the cup already passed the *next* step's move-on weight, the tracker
   moves on – so D-Flow without a pressure sensor pours at 4 g even though
   its Filling step carries its own 5 g. A DE1 only checks the current step's
   weight.
5. **Reaction time.** A
   step's measured pressure/flow exit waits `actuationDelay` seconds after
   the step starts (the person has not reacted yet), and the model assumes
   the new target is applied after that delay. Cues are given
   `max(3, delay + 2)` seconds before a predicted step change: a soft ding
   and the "In n s: …" line in the panel lights up. Two lower dings mean
   stop.
6. **No exits at the very instant a step starts** (pressure/flow), since
   nothing has moved yet. Consecutive exits still cascade one per tick
   (0.1 s), which Gagné's adaptive scan relies on.
7. **Smooth ramps start** from the previous step's setpoint when it
   controlled the same quantity, otherwise from the current (measured or
   modelled) value. The firmware's exact start value is not documented.
8. **"power" pump mode** steps are shown but not modelled.
9. **D-Flow soak pressure 0** is allowed (Decent's current dial-in guide
   recommends it for light roasts); the plugin version we ported (3.1)
   clamps to 1.2 bar. The fill exit stays ≥ 1.2 bar.

## The shot model

A lumped hydraulic model, used for prediction and for anything no sensor
measures:

1. **Fill:** the pump fills `fillVolume` (headspace + group) at the commanded
   flow, limited by the pump (`maxFlow`). Pressure stays ~0.
2. **Wetting:** the dry puck absorbs `0.7 ml/g × dose`; resistance rises from
   1 to 5 bar per ml/s as it saturates. No drops yet.
3. **Extraction:** flow through the puck = pressure / resistance (Darcy).
   Pressure follows the setpoint (or the pressure needed for the flow
   setpoint), capped by limiters and the pump curve (full flow up to 1 bar
   below `maxPressure`, then falling to zero) with a 0.8 s lag. The puck
   erodes 0.6 %/s, down to 40 %.

**Is it hydraulically plausible?** As a first-order model, yes: fill by
volume, Darcy flow through the puck, a pump curve and erosion are the
standard ingredients, and simulated shots look like real ones (D-Flow on a
DE1: fill ~6 s, pour ~20 s, ~48 s total). Known simplifications:

- Real pucks are not linear: flow rises less than proportionally at high
  pressure because the puck compacts. The model is linear.
- Wetting volume (0.7 ml/g), dry resistance and the default puck resistance
  are assumptions chosen to give plausible timings, not measurements.
- Headspace compliance (trapped air) is folded into `fillVolume`.

**What is learned, and where:**

- *Machine* properties (fill volume) don't change shot to shot. The fill
  volume is measured whenever a pressure sensor sees pressure build, and
  stored on the preparation.
- *Puck* properties (resistance, wetting) depend on grind, dose, beans and
  humidity – and D-Flow is designed to be robust to them. They are **not**
  carried between shots; each shot starts from the defaults and corrects
  them live (resistance from pressure ÷ flow once it drips).
- Simulated shots never teach anything.

## Drawing

Modelled on Pressensor / Brewmeo: the whole shot is in view (0 to the
expected end), pressure on the left axis, flow on the right, small unit
labels in the plot, a faint grid and plain seconds on the time axis.

- **Idealised shot** – before the shot, the model's expected pressure, flow
  into the cup and cup weight for this profile on this machine, as smooth
  grey lines (light fill under flow). It is what the curves should look like
  when the profile is followed.
- **Live** – measured values (smoothed) draw over it in colour from left to
  right; a soft vertical bar marks "now". Where there is no sensor for a
  quantity, the grey expectation stays visible as the best guess.
- **Ahead** – the grey lines keep showing what comes next. When the shot
  differs from the plan they bend towards the new expectation (each point
  eases with a 0.8 s time constant, step boundaries too) instead of jumping,
  and they always start from the current measurement.
- **Constraints** – each step's target (dashed, e.g. the pour's 1.7 ml/s on
  the flow axis), limiter ceilings (dash-dot, e.g. "don't exceed 8.5 bar"),
  the exits of the current and next step (dotted, on their own axis) and the
  stop weight (dashed across the chart, labelled). They are drawn behind the
  curves but thicker (4.5 px vs 2.5 px), so they stay visible where a curve
  runs along them.
- **Tap to highlight** – tapping the instruction ("Hold 3 bar") lights up
  that step's target and limit for ~2 s; tapping its conditions line lights
  up its exits; the "In n s" line or a plan entry lights up both for that
  step; "Stop at 50 g" lights up the stop weight.

The panel shows the step's instruction, live progress towards each way the
step ends, what to do next and when, when to stop, and big live numbers in
the line colours. Pump volume is never shown – nothing the person sees
measures it; it only backs up the other exits. Pre-infusion time (when the
pour starts) and first drip time (first drops on the scale) are filled in
automatically.

## Machine presets

| Preset | Max flow | Min flow | Max pressure | Source |
| --- | --- | --- | --- | --- |
| Lelit Bianca (paddle) | 6 ml/s | 1.5 ml/s | 10 bar | home-barista.com owners: 5.2–6.5 ml/s fully open, ~1.5 ml/s closed; Lelit: 100–110 ml in 20 s at 10 bar |
| Bianca V3 Low Flow | 3 ml/s | 1.6 ml/s | 10 bar | home-barista.com V3 review |
| E61 with flow control | 12 ml/s | 1.5 ml/s | 9 bar | home-barista.com: E61 gicleur ≈ 12 ml/s |
| Decent DE1 (preview only) | 8 ml/s | 0 | 12 bar | D-Flow / A-Flow fill flow |

Fill volume (40 ml) and actuation delay (1 s by hand) are defaults to adjust.

## D-Flow guidance

The dial hints, flavour slider and troubleshooting are based on the D-Flow
plugin's own help texts (Damian Brakel) and Decent's guides "How to dial in
D-Flow", "How to dial in Londonium" and "5 profiles for medium roasted
beans" ("pressure = body, flow = clarity"). The slider interpolates between
three starting points (chocolate & body / balanced = D-Flow default / fruit
& clarity); the exact numbers are our interpolation of the ranges in those
sources, not Decent's.
