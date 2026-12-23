# Following Decent profiles in Beanconqueror

## What this is and why

A Decent Espresso DE1 runs _profiles_: a shot split into steps (fill, soak,
pour …), each with a pressure or flow target, limits, and conditions that
move it on to the next step (“pour once 4 g are in the cup”). Profiles such
as **D-Flow**, **A-Flow**, Gagné's adaptive profiles, Rao's blooming espresso
or the Londinium lever profiles are some of the best-understood recipes in
espresso – but only a DE1 can run them.

This feature lets you **follow any Decent profile by hand on another
machine** – a Lelit Bianca's paddle, an E61 flow-control valve, a lever –
using Beanconqueror with a smart scale and/or a pressure sensor:

- **Before the shot** you see the profile as the shot it should produce on
  _your_ machine: a smooth grey **idealised shot** (expected pressure, flow
  into the cup and weight), each step's **target** (thick dashed – the
  current one bold, with a ring to aim at), and a plan of what to do when.
- **In hand phases.** A DE1 profile often starts with several steps that
  only matter to a machine that meters water into the puck (prefill, fill,
  compressing …). By hand you simply open the paddle and wait for the gauge,
  so those steps are grouped into one **phase** ("Fill – Open the paddle
  fully · until the gauge passes 3 bar"); the DE1 steps are still listed
  underneath. See [Hand phases](#hand-phases).
- **During the shot** your measured lines draw over the idealised shot from
  left to right. A panel tells you what to do now (“Hold 3 bar”), how the
  phase ends (“0.5 / 4 g in the cup”), what comes next and when (“In 6 s:
  Pouring – Keep 1.7 g/s”), and when to stop. The "In n s" line lights
  up a few seconds ahead so you can get ready, and a soft ding sounds your
  reaction time before the change: act on the ding and the change lands on
  time.
- **Dialling in.** Each profile that comes with Beanconqueror shows how to
  dial it in before the shot, and after the shot one line says how the shot
  went and which way to adjust the grind. See
  [Dialling in each profile](#dialling-in-each-profile).
- **The prediction adapts**: a simple hydraulic model of your machine and the
  puck predicts when each step will end; when the shot runs differently, the
  grey lines ahead bend smoothly towards the new expectation.
- **Without sensors** everything runs on simulated readings, so you can try a
  profile and practise the hand movements before pulling a real shot.
  Simulated readings are never saved. When a scale or pressure sensor
  connects, the chart switches to it at once – the grey idealised shot stays
  and follows the real readings. A simulated shot – running, paused or
  finished – is cleared and the timer goes back to 0:00, so the next start
  is a real shot; real readings never continue a simulated one. Resetting
  the timer (or the switch to real sensors) clears the pre-infusion,
  first-drip and "out" values a simulated shot filled in, unless you changed
  them.
- **Repeat** a brew that followed a profile and the new brew follows the same
  profile (its times and cup weight start from zero).

Temperatures in profiles are ignored. Beanconqueror never controls the
machine – you do.

## Quick start

|                                                                                                                    |                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| <img src="images/decent-profiles/1-brews-add.png?v=5" alt="Brews tab, + button" width="260">                       | **1. Start a brew.** Brews tab → **+** (top right).                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| <img src="images/decent-profiles/2-follow-profile.png?v=5" alt="While brewing card: Follow a profile" width="260"> | **2. Follow a profile.** Scroll to the **While brewing** card and tap **Follow a profile**. Once a profile is chosen the button shows _Following: name_ – tap it to change.                                                                                                                                                                                                                                                                                                                                              |
| <img src="images/decent-profiles/3-add-profile.png?v=5" alt="Reference chooser, + button" width="260">             | **3. Pick a profile, or add your own.** Decent's recommended profiles and D-Flow / default are already there (see below); under each name, who made it and what it is for. To add another, tap **+**.                                                                                                                                                                                                                                                                                                                    |
| <img src="images/decent-profiles/4-create-dflow.png?v=5" alt="Add graph: Create D-Flow profile" width="260">       | **4. Create or import it.** Tap **Create D-Flow profile**, or **Upload graph** for a de1app / visualizer.coffee `.json` or a legacy `.tcl`. Give it a name and **Save**.                                                                                                                                                                                                                                                                                                                                                 |
| <img src="images/decent-profiles/5-dflow-editor.png?v=5" alt="D-Flow editor with preview" width="260">             | **Optional: tune D-Flow.** Slide between _chocolate & body_ and _fruit & clarity_, pick a preset, or set the dials. The preview is the profile's simulated shot. Each step lists what to do and when to go on (“Go to the next step when …”).                                                                                                                                                                                                                                                                            |
| <img src="images/decent-profiles/6-choose-profile.png?v=5" alt="Choose the profile" width="260">                   | **5. Choose it.** Select the profile and tap **Choose**.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| <img src="images/decent-profiles/7-before-shot.png?v=5" alt="Before the shot" width="260">                         | **6. Read the plan.** The chart shows the idealised shot; the first phase's target is bold. Below it, every phase with its expected start time and what to do; the grey "DE1 steps" line names the profile's own steps (tap it to list them). Tap a phase to highlight its lines.                                                                                                                                                                                                                                        |
| <img src="images/decent-profiles/14-dialin-card.png?v=5" alt="Dialling in card" width="260">                       | **Dialling in.** Above the plan, a card says what the profile is for, what a well-dialled shot looks like and how to tell too fine from too coarse. Tap **Hide** once you know it.                                                                                                                                                                                                                                                                                                                                       |
| <img src="images/decent-profiles/8-infusing.png?v=5" alt="During the shot" width="260">                            | **7. Pull the shot.** Tap ▶ next to _Time_ together with opening the valve (or let a pressure sensor start it – see [Starting the timer automatically](#starting-the-timer-automatically-pressure-sensor)). Follow the panel and steer so your line runs through the **ring** on the bold target; the readout repeats it (“○ target 3.0”). In the fill, before any drops reach the cup, the panel says how far to open the paddle (with a small dial) and you watch the gauge. The measured lines replace the grey ones. |
| <img src="images/decent-profiles/9-pouring.png?v=5" alt="Pouring" width="260">                                     | **8. Act on the cue.** The “In n s” line lights up a few seconds ahead – get ready; make the change on the ding; tap **Next** only if you want to move on to the next phase early. Stop at the stop weight.                                                                                                                                                                                                                                                                                                              |
| <img src="images/decent-profiles/15-dialin-advice.png?v=5" alt="Advice after the shot" width="260">                | **After the shot.** One line reads the shot you just made – here a milk-drink shot ground too fine: the pressure peaked over the 6–9 bar to aim for – and says which way to go next time.                                                                                                                                                                                                                                                                                                                                |
| <img src="images/decent-profiles/10-saved-brew.png?v=5" alt="Saved brew" width="260">                              | **9. Save.** The brew keeps the profile: it is shown in the brew's details and when you edit it, and **Repeat** follows it again. Pre-infusion, first-drip time and the beverage quantity (“out”) are filled in for you.                                                                                                                                                                                                                                                                                                 |

**Your machine** (once): **Methods** (bottom bar) → your espresso machine →
⋮ → **Edit** → **Following Decent profiles**. Pick a preset (Lelit Bianca,
Bianca V3 Low Flow, E61 with flow control – rotary or vibration pump) and
adjust flow, pump pressure, the water needed before pressure builds, and your
reaction time – see [Machine settings](#machine-settings-reaction-time-flow-pressure).

Turn the phone or tablet sideways for a side-by-side layout:

<img src="images/decent-profiles/12-landscape.png?v=5" alt="Landscape layout" width="520">

The full-screen chart (the expand button next to **While brewing**) fits
below the profile panel and re-fits as the panel grows or shrinks during the
shot. On a phone held sideways it goes side by side as well: the
instructions on the left, scrolling on their own, the chart on the right at
full height, and at the bottom of the left column the timer – a pill, the
clock beside the time – next to the round button. The value tiles are left
out there: the panel already shows pressure, flow and weight. Once the shot
is over, full screen offers Reset only, as the normal page does.

## Starting the timer automatically (pressure sensor)

With a pressure sensor you don't have to tap ▶: **☰ → Settings → Pressure
device → "Start timer with predefined pressure"**, then set **Threshold
pressure** (default 0.5 bar). The timer – and the profile with it – starts
by itself when the sensor reads that pressure.

Pressure only rises once water has filled the space above the puck, so the
timer starts a few seconds after you open the valve (about 6 s for D-Flow's
fill). The profile's **Fill** phase is then short – often it moves on to
the next phase almost at once, because the pressure is already near the
value the fill waits for – and the chart and brew time start from that moment rather than
from opening the valve. Everything after it is followed as usual. A low
threshold (0.1–0.5 bar) keeps the gap smallest.

With a pressure sensor connected, the panel says this before the shot: when
the setting is on it shows the threshold; when it is off it points to the
setting.

Leave **"Stop timer with predefined pressure"** off: it stops the timer as
soon as the pressure drops when you close the paddle, cutting off the drip
the profile uses to land the cup on the stop weight and to learn your drip
time. The profile's own stop at weight ends the shot.

<img src="images/decent-profiles/13-auto-start.png?v=5" alt="Before the shot: the timer starts at 0.5 bar" width="260">

## Hand phases

A DE1 meters water into the puck, so many profiles begin with steps such as
_prefill_, _fill_, _compressing_ or a 2-second _temperature boost_ – each a
different instruction to the DE1's pump, all of which mean the same thing on
a lever, a paddle or a valve: **open up and wait for the pressure to build**.
Beanconqueror groups the profile's steps into **phases** a person can follow:

- **Fill** – the steps before pressure builds, up to the first pressure
  exit ("until the gauge passes 3 bar"). The instruction says how far to
  open the paddle or valve (fully, about ½ …) from your machine's
  [paddle positions](#paddle-and-valve-positions) – before the first drops
  the scale can't show flow, so a g/s figure would mean nothing.
- **Rest** – the water is off (a bloom, a drip pause): "Stop the water".
- **Steps that do the same thing** run together – a "pressure up" and
  "9 bar hold" become one phase, a step split in two by de1app is one phase.
- Everything else stays one phase per step, with the step's own name.

Under each phase a grey line lists its DE1 steps (the current one in bold);
tap it to see them one by one. Targets, cues, the ding and **Next** work on
phases. The grouping was checked on all 92 profiles of de1app, de1app's
profile repository and A-Flow: 572 steps become 424 phases (297 → 188 for
the 57 espresso profiles), the same on every machine preset.

A few more rules of the chart follow from this:

- There is always a target. A flow target holds from the start of its
  phase – it is what you set the paddle to, even before the first drops
  reach the cup and the scale can show it. Where the water is off (a rest),
  the target is 0 bar: close the valve.
- A fill aims at the pressure it waits for ("target 3 bar"), not at the
  DE1's internal pump setting.
- A pressure step that rises under a flow limit until a pressure is reached
  (Adaptive's _Pressurize_: 11 bar, ≤ 3.5 ml/s, until 7.7 bar) aims at the
  7.7 bar it ends on: "Let the pressure rise to 7.7 bar – no faster than
  3.5 g/s".
- A smooth step that the shot ends before it finishes says "towards" ("Raise
  the flow gradually towards 3.5 g/s") rather than a time.
- Pressure and flow share one scale, as in de1app (0–10, higher only if a
  profile needs it): 2 g/s sits as high as 2 bar, so the flow lines – usually
  the smaller numbers – run below the pressure lines. The stop weight runs
  along the top edge.

## Reading the chart

- **Grey lines** – the idealised shot: what pressure (left axis, bar), flow
  into the cup (right axis, g/s – same scale as bar, light fill) and weight in the cup (dotted)
  should do.
- **Coloured lines** – what is happening (smoothed sensor readings, or
  simulated ones). A soft vertical bar marks “now”.
- **Thick dashed** – each phase's **target** (e.g. 3 bar soak, 1.7 g/s pour).
  The current phase's target is drawn strong, labelled in bold ("target
  3 bar" – while a target ramps, the label gives its value now and where it
  is heading, "target 2.9 → 3.5 g/s"; the readout gives the value now) and carries a **ring at "now"**: steer so your line runs through
  the ring. Other phases' targets are faint. The readout under the chart
  repeats it ("○ target 3.0"). The **stop weight** is the thick dashed line
  along the top edge, labelled "stop at 50 g".
- **Thin faint dashed** – a condition that moves you to the next step (e.g.
  “next at 4 g”). For information.
- **Thin faint dotted** – a limit not to go past (e.g. “max 8.5 bar”). A
  flow limit that lowers the pressure as the flow rises shows as a curved
  pressure target instead – see [Limits](#the-shot-model).
- Small labels name the current step's lines. Tapping a line of the panel
  briefly highlights the lines it refers to.

Volume (water pushed through the puck) is never shown: nothing you can see
measures it. Weight is what lands in the cup.

## Where to find it (summary)

- **Brew screen → "While brewing" card → Follow a profile** (choose a
  profile or reference shot). The button is there even with no scale or
  pressure sensor connected.
- In the chooser, **+** adds a graph: upload a Decent profile (`.json` from
  de1app / visualizer.coffee, or a legacy `.tcl`) or tap **Create D-Flow
  profile**. Profiles also appear in the Graphs section (Settings → show
  graph section).
- **Methods (bottom bar) → your machine → ⋮ → Edit → "Following Decent
  profiles"** (espresso methods only): machine preset (Lelit Bianca, Bianca
  V3 Low Flow, E61 with flow control – rotary or vibration pump), your
  reaction time and the values used to estimate what no sensor measures –
  see [Machine settings](#machine-settings-reaction-time-flow-pressure).
  Beanconqueror does not drive a machine: a person always follows the
  profile by hand. (A DE1 preset is used internally only.)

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

| Rule                         | DE1                                                  | Beanconqueror                                                |
| ---------------------------- | ---------------------------------------------------- | ------------------------------------------------------------ |
| time limit (`seconds`)       | firmware                                             | same                                                         |
| `seconds` = 0                | step skipped                                         | same (A-Flow uses this to toggle stages)                     |
| pressure exit                | group pressure                                       | pressure sensor; model estimate without one                  |
| flow exit                    | pump flow into the group                             | model pump flow until the first drops, scale flow afterwards |
| move on at weight (`weight`) | de1app, cumulative scale weight                      | same                                                         |
| volume (`volume`)            | firmware `MaxVol`                                    | **estimated** pumped volume during the step                  |
| stop at weight               | after preinfusion steps and 5 s                      | same                                                         |
| smooth transition            | firmware `Interpolate`: setpoint ramps over the step | same; an early exit cuts the ramp short, as on a DE1         |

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
   and the cup already passed the _next_ step's move-on weight, the tracker
   moves on – so D-Flow without a pressure sensor pours at 4 g even though
   its Filling step carries its own 5 g. A DE1 only checks the current step's
   weight.
5. **Reaction time.** A
   step's measured pressure/flow exit waits `actuationDelay` seconds after
   the step starts (the person has not reacted yet), and the model assumes
   the new target is applied after that delay. The "In n s: …" line in the
   panel lights up `max(3, delay + 2)` seconds before a predicted step
   change (time to get ready); a soft ding sounds `delay` seconds before it
   (act now), or when a step comes sooner than predicted. Two lower dings
   mean stop.
6. **No exits at the very instant a step starts** (pressure/flow), since
   nothing has moved yet. Consecutive exits still cascade one per tick
   (0.1 s), which Gagné's adaptive scan relies on.
7. **Smooth ramps start** from the previous step's setpoint when it
   controlled the same quantity, otherwise from the current (measured or
   modelled) value. The firmware's exact start value is not documented.
8. **"power" pump mode** steps are shown but not modelled.
9. **D-Flow soak pressure** goes down to 1.2 bar, as in the plugin (3.1).
   Decent's dial-in guide says "set it to 0" for light roasts; the fill is a
   pressure step at the soak pressure, so 0 would let no water in, and the
   lowest setting is the closest D-Flow gets.
10. **D-Flow fill exit.** Like the plugin, the fill exit is recalculated
    from the soak pressure (`p < 2.8 ? p : p/2 + 0.6`, at least 1.2 bar)
    whenever a D-Flow setting changes – so the stock "D-Flow / default"
    1.5 bar becomes 2.1 bar after any edit. The editor explains this next to
    the dials.

## The shot model

**Dialled-in puck for the idealised shot.** The idealised shot assumes a
puck ground the way the profile's own guide asks, so the grey curve is the
shot to aim for:

| Profile                                                           | The idealised shot is ground for                                                                                                                                                                        |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-Flow                                                            | the pressure just touching the pour's limit (≥ 98 %) before easing off as the flow reaches its cap – Decent's "right" D-Flow shot                                                                       |
| Rao Allongé                                                       | a peak just under its 8.6 bar cap (aim 8–9 bar)                                                                                                                                                         |
| Blooming Espresso                                                 | a peak of 7.5 bar after the bloom (aim 6–9); it drips about 7 g before the ramp (aim 8 ± 2) and takes about 64 s (aim 60–70)                                                                            |
| Adaptive v3                                                       | a peak of about 8.5 bar                                                                                                                                                                                 |
| Flow profile for milky drinks                                     | a peak of 7.5 bar (aim 6–9)                                                                                                                                                                             |
| Extractamundo Dos                                                 | about 2.5 g/s at the end (aim 2.5–4), which gives a peak near 4 bar – owners report 4–6 bar peaks; the model's puck changes too little during the shot to give both a higher peak and a higher end flow |
| Damian's LRv3                                                     | about 32 s (aim 30–35)                                                                                                                                                                                  |
| Gentle and sweet                                                  | about 35 s (its mellower, sweeter style)                                                                                                                                                                |
| other profiles with a flow held under a pressure limit (A-Flow …) | the target flow at about 85 % of the limit                                                                                                                                                              |

The resistance is found by searching the simulated shot (a few milliseconds).
During a real shot the model follows the measurements, so with a too-fine
grind you will see the flow fall short of the grey line.

**Limits.** A DE1 has one actuator, its pump, just as you have one paddle
or valve: pressure and flow can't be set separately – the puck links them.
A limit only decides where to stop.

- **A pressure cap on a flow step** (Adaptive, Rao Allongé, D-Flow, the
  milk-drink profile): aim for the flow and stop pushing at the cap –
  "don't exceed 8.6 bar", one dotted "max" line. The DE1 may creep slightly
  past it (by the limiter's _range_, typically 0.6 bar); that changes
  nothing you do, so the model treats the cap as firm.
- **A flow limit with a range on a pressure step** (de1app's usual 0.6 and
  wider – Extractamundo Dos, Gentle and sweet): the DE1 lowers the pressure
  the faster it flows. Extractamundo's author calls it "a flow-based pressure
  drop". Each flow has one pressure, whatever the grind: for Extractamundo's
  6 bar with a 1 g/s limit and a 3 g/s range, 6 bar up to 1 g/s, about
  4.8 bar at 2 g/s, 2.6 bar at 3 g/s, nothing at 4 g/s. So the bold pressure
  target is a **curve**: the pressure for the flow you have (measured so far,
  predicted ahead), and the instruction reads "Open until the pressure meets
  the target – it is lower the faster it flows (6 bar up to 1 g/s, about
  4.8 at 2 g/s, 2.6 at 3 g/s)". There is no separate limit line.
- **A narrower flow limit** (under 0.5 g/s): a plain limit, "no more than
  3.5 g/s".

The curve comes from the limiter in Decent's Decaid app's simulated DE1
(`limit + range × excess / (range + excess)`, an approximation of the
firmware, whose source isn't published; de1app only sends the two numbers
to the machine). Why the DE1 has a range at all isn't documented; most
likely it hands over gradually from the pressure goal to the limit instead
of switching at once, which would make the pump hunt between the two.

**Exits that can never happen are ignored.** A step that ends "when the flow
drops below 0" (Extractamundo Dos's last step) never ends that way – flow
and pressure don't go below zero – so it is read as having no such exit and
runs until its time or weight is up, as on a DE1.

**A shot ends at its stop weight.** When the last step that pours runs out
of time before the cup reaches the stop weight, it carries on at its final
target until it does – the double ding is about the weight. That is how
these shots end on a DE1 with a scale: "Flow profile for milky drinks"
holds 1.2 ml/s for 30 s, and shots shared on visualizer.coffee reach its
36 g in 21–31 s, before the hold runs out. Only the time gives way: the
step's exits still end the shot, a last step that pours nothing (Blooming
espresso's 1 s "reset temperature") ends it as on the machine, and **Next**
ends it too.

**The double ding comes early, so the cup ends on the stop weight.** After
the ding the water runs on for your reaction time, and once it's shut the
puck still drips: about 0.65 s worth of the flow at that moment (real Bianca
shots: 0.5–1 s – 0.6 to 3.7 g). So the ding sounds when the weight plus the
flow × (reaction time + 0.65 s) reaches the stop weight – on a Bianca with
1 s reaction time, 1.65 s of flow early (~7 g at 4 g/s); a DE1, which stops
by itself, 0.65 s. The measured lines go on after the ding until the last
drops are in: once the water is shut, the cup's flow under 0.3 g/s for half
a second (only a pressure sensor: under 0.3 bar), at the latest 5 s after
the shut – on real Bianca shots the scale got there 1.2–3.2 s after the
stop. Then they stop; the after-shot advice reads the shot then, with
the cup's final weight (the shot's time still ends at the ding).

An estimated "flow under" exit waits while the pump is still speeding up:
a rising flow hasn't dropped below anything.

A lumped hydraulic model, used for prediction and for anything no sensor
measures, fitted to real shots shared on visualizer.coffee (four DE1 shots
with pump flow, pressure and weight, and Lelit Bianca shots):

1. **Fill:** the pump fills `fillVolume` – the headspace above the puck,
   without pressure (10 ml on the E61 presets, 20 ml on the DE1, whose
   sensor reads the shower screen's ~1 bar meanwhile).
2. **Trapped air:** after that the water compresses ~10 ml of air above the
   puck, so pressure builds slowly at first and quickly later
   (P = x / (10 − x) for x ml beyond the fill).
3. **Soaking:** the puck takes water up until it has absorbed
   `0.8 ml/g × dose`; its resistance rises from almost nothing to the
   puck's as it saturates (to the third power: the pressure builds as it
   nears saturation, and the drops come at ~3–4 bar, as in real shots).
4. **Pouring:** flow through the puck = pressure / resistance (Darcy) goes
   to the cup. The puck erodes with the water pushed through it since the
   drops started: its resistance falls towards 55 % of the start, by e-fold
   over 20 g – fast at first, then flattening, so a soak (barely any flow)
   hardly erodes and a flow-held pour eases off like a lever: about 25–35 %
   in 12–14 s at 1.7–2.4 ml/s, as in a real DE1 D-Flow shot on Visualizer
   and Damian Brakel's D-Flow demo shots (La Pavoni, Q). (Earlier versions
   used an unfitted 0.6 %/s, which kept flow-held pours nearly flat.)

The pump follows the step: a flow step pumps its flow (stopping short of a
pressure limit), a pressure step whatever moves the pressure to its target
(0.8 s lag), its flow limited by a limiter; both capped by the pump curve.
It gets there with a lag: a real DE1 takes ~1.3 s to spin up and to slow
down on a flow step, but cuts the pump within ~0.3 s to hold a pressure.
On a machine you follow by hand, the model assumes you act on the ding –
it sounds your reaction time ahead, so the change lands on time; only the
simulated shot's person reacts to the change itself, a little late. A step
that asks for the same as the one before (Adaptive's Prefill → Fill) needs
no reaction, so its exit counts at once.
So the cup gets what the puck lets through, not what the pump pushes: after
a fast fill into a slow hold (Milky: 8 → 1.2 ml/s) the compressed headspace
keeps pouring while the pressure falls – 8 g by 8 s in the real shot.

**How close is it?** Against the real shots, at the resistance each shot
shows while pouring (pressure ÷ the scale's flow, 1.4–2):

| Shot                      | 2 g in the cup, real / model                 | Later weight, real / model |
| ------------------------- | -------------------------------------------- | -------------------------- |
| TurboBloom, DE1           | 7.2 / 7.2 s                                  | 29.9 g at 16.7 / 16.2 s    |
| Milky, DE1                | 6.8 / 7.2 s                                  | 33.2 g at 26.7 / 26.6 s    |
| Lelit Bianca opened fully | 0.5 bar at 4.4 / 4.4 s, drops at 6.7 / 6.9 s | –                          |

The tests in `decentRealShots.spec.ts` keep it there. Known simplifications:

- Real pucks are not linear (they compact at high pressure; their
  resistance rises for the first seconds of the pour). The model is.
- A DE1's own flow reading is ~10–20 % low (the scale saw 4.2 g/s where
  it showed 3.4 ml/s); the model follows the scale.
- The default puck resistance (1.8) is the middle of the real shots; a
  built-in profile's ideal grind is set from its guide's target instead.

With a pressure sensor, the pump flow follows from the measured pressure
(what the puck let through plus what compressed the air), not from what
the step asks – a pressure that doesn't rise means the pump isn't pushing.

**What is learned, and where:**

- _Machine_ properties (fill volume) don't change shot to shot. The fill
  volume is measured whenever a pressure sensor sees pressure build (what
  was pumped, less what the air took up at that pressure), and stored on
  the preparation. Fill volumes saved for the earlier model (40 ml by
  default, or learned the old way) are replaced by the preset's.
- _Puck_ properties (resistance, wetting) depend on grind, dose, beans and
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
- **Constraints** – each step's target (thick dashed, e.g. the pour's
  1.7 g/s on the flow axis) and the stop weight (thick dashed across the
  chart, labelled) are drawn behind the curves but wider than them (4.5 px
  vs 2.5 px), so they stay visible where a curve runs along them. The
  current step's target is the focal point: full strength, a bold "target …"
  label just above the line and a ring at "now" in the line's colour; the
  other steps' targets are faint. Exits of
  the current and next step (thin faint dashed) and limiter ceilings (thin
  faint dotted) are for information only. Small labels name the current
  step's lines.
- **Previews** – the graph editor, the reference chooser, the graph list and
  a saved brew draw the same chart from the profile's simulated shot (on a
  hand-operated machine), so a profile looks the same everywhere.
- **Tap to highlight** – tapping the instruction ("Hold 3 bar") lights up
  that step's target and limit for ~2 s; tapping its conditions line lights
  up its exits; the "In n s" line or a plan entry lights up both for that
  phase; "Stop at 50 g" lights up the stop weight. Only lines the chart
  draws light up, each once: a phase's hidden DE1 steps (e.g. a 2 s
  temperature boost) add nothing, and an exit drawn as the target ("fill
  to 4 bar") isn't lit a second time.

The panel shows the step's instruction, live progress towards each way the
step ends, what to do next and when, when to stop, and big live numbers in
the line colours. Pump volume is never shown – nothing the person sees
measures it; it only backs up the other exits. Pre-infusion time (when the
pour starts) and first drip time (first drops on the scale) are filled in
automatically.

## Machine settings (reaction time, flow, pressure)

Beanconqueror uses a few facts about your machine to predict when each step
starts and to estimate what no sensor measures. They are stored on the
machine (the preparation method), so they apply to every brew made with it.

**Where to find them**

1. Tap **Methods** in the bottom bar.
2. On your machine, tap **⋮ → Edit**. (The settings appear when editing,
   not when first adding a method.)
3. Scroll down to **Following Decent profiles**, just above Notes.
4. Pick the **Machine** preset closest to yours, then adjust any value and
   save.

If the section is missing, set the method's **Style** (near the top of the
same screen) to **Espresso** – the settings only apply to espresso methods.

<img src="images/decent-profiles/11-machine-settings.png?v=5" alt="Machine settings" width="260">

| Setting                             | What it means                                                                                                                                                                                                                         | How to measure it                                                                                                                 |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Machine                             | Preset that fills in the values below (see the table).                                                                                                                                                                                | –                                                                                                                                 |
| Flow, flow control fully open (g/s) | Water flow with nothing in the group and the paddle / valve fully open ("water debit").                                                                                                                                               | Run the group into a cup on a scale for 20 s, paddle fully open; divide grams by 20.                                              |
| Flow, flow control closed (g/s)     | Flow with the paddle / valve as far closed as it goes. For information.                                                                                                                                                               | Same, paddle closed.                                                                                                              |
| Maximum pump pressure / OPV (bar)   | The highest pressure your pump delivers.                                                                                                                                                                                              | Gauge reading with a blind basket.                                                                                                |
| Water before pressure builds (ml)   | Headspace above the puck plus the group's dead volume: water that goes in before the gauge starts to rise.                                                                                                                            | Learned automatically from shots with a pressure sensor ("Measured with your pressure sensor: … ml"; tap **Forget** to reset it). |
| Your reaction time incl. valve (s)  | Time from a cue (the ding, "In 1 s: …") to the machine actually changing: you hearing it and moving the paddle, plus the valve and puck responding. The ding sounds this much before each step change, so acting on it lands on time. | Start with 1 s. If steps keep starting late, raise it; if you're early, lower it.                                                 |

### Paddle and valve positions

Before the first drops the scale can't show flow, so the fill phase tells
you how far to open instead ("Open the paddle about ½", with a small dial).
Each preset lists the flow with no puck at a few positions; edit them to
match your machine – run the group into a cup on the scale for 10 s at each
position.

<img src="images/decent-profiles/11b-paddle-positions.png?v=5" alt="Paddle positions" width="260">

| Preset                                 | Positions (g/s, no puck)             | Source                                                                                                                                                                                                                                  |
| -------------------------------------- | ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lelit Bianca (paddle)                  | ¼ 2.2 · ½ 3.6 · ¾ 4.9                | Graham J on home-barista.com timed 30 s at seven paddle positions over the paddle's ~210° travel (hard left 0.6 … 90° 3.62 … hard right 6.37 g/s); ¼ and ¾ interpolated between his positions. Other owners report 3.8–5 g/s half open. |
| Lelit Bianca V3 – Low Flow mode        | ½ 1.6                                | home-barista.com Bianca V3 review (1.6 g/s half closed).                                                                                                                                                                                |
| E61 with flow control (rotary pump)    | ⅛ turn 1.5 · 1¼ turns 11             | Whole Latte Love (1.5 g/s at ⅛ turn, 11 g/s stock); owners of the Profitec Pro 700 (11.9 at 1¼ turns) and ECM Synchronika (9.4 at 1¼, 11.5 at 1½).                                                                                      |
| E61 with flow control (vibration pump) | ¼ turn 1.5 · ½ turn 4 · 1¼ turns 7.5 | ECM / Profitec flow-control owners on home-barista.com.                                                                                                                                                                                 |

Closed and fully open are always the machine's own **closed** and **fully
open** flows from the table above, so there is one number for each; only the
positions in between are listed.
Positions are given as fractions of the paddle's travel or as valve turns –
whatever the machine's control uses.

**Presets and where the numbers come from** (water: 1 ml ≈ 1 g)

| Preset                                 | Fully open | Closed  | Max pressure | Sources                                                                                                                                                                                                                                                                              |
| -------------------------------------- | ---------- | ------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lelit Bianca (paddle)                  | 6 g/s      | 1.5 g/s | 10 bar       | Owners on home-barista.com: ~6.5 g/s fully open at the stock 10 bar, ~5.2 with the pump turned down to 9 bar, 5.8 (175 g in 30 s), ~1.5 closed as shipped; Whole Latte Love: 6–7 g/s; Lelit: 100–110 ml in 20 s at 10 bar, pump set to 10 bar at the factory (some dealers ship 11). |
| Lelit Bianca V3 – Low Flow mode        | 3.5 g/s    | 1.6 g/s | 10 bar       | home-barista.com Bianca V3 review: 3 g/s fully open with the pump at 9 bar ("a bit more on a stock Bianca"), 1.6 g/s half closed; coffeeblog.co.uk: about 4 g/s.                                                                                                                     |
| E61 with flow control (rotary pump)    | 12 g/s     | 0       | 9 bar        | Owners on home-barista.com: 11–13.6 g/s fully open; the valve shuts to 0. Whole Latte Love: 11 g/s stock.                                                                                                                                                                            |
| E61 with flow control (vibration pump) | 7.5 g/s    | 0       | 9 bar        | home-barista.com: 7.5–8 g/s stock; Bezzera's specification for the Aria: 8.2 g/s.                                                                                                                                                                                                    |
| Decent DE1 (previews only)             | 8 g/s      | 0       | 12 bar       | D-Flow / A-Flow fill flow. Not offered for your machines.                                                                                                                                                                                                                            |

Water before pressure builds (10 ml on the E61 presets, 20 ml on the DE1 –
see the shot model) and reaction time (1 s) are starting values. Measurements of either vary too much from
machine to machine and person to person to quote one figure: lab studies put
the time to react to a sound at about 0.15–0.2 s, but moving a paddle and the
valve and puck responding take longer, so 1 s is a starting point to adjust.
Machines differ (pump setting, gicleur, paddle calibration), so measuring
your own fully-open flow is worth the 20 seconds.

## Learning the machine and you (decent-learning branch)

The shot model has three kinds of unknowns. The aim is to measure the
first two, so that on a real shot only the puck is left to work out.

| Kind | What | Measured by |
|---|---|---|
| You | reaction time from a ding to the paddle / lever moving | water calibration (6 changes), every real shot's stop |
| Machine | flow at each paddle position (closed, ¼, ½, ¾, fully open) | water calibration |
| Machine | how fast the flow follows the paddle opening / closing | water calibration |
| Machine | pump pressure (OPV) | blind basket calibration |
| Machine | water the group takes before pressure builds, air trapped in it | blind basket calibration (after the water one) |
| Machine | how fast the group vents when the pump stops | blind basket calibration |
| Machine + puck | how long the cup drips after the water is shut | every real shot's stop (weight; the pressure sensor times the shut-off) |
| Puck | resistance, wetting, erosion | worked out live on each shot |

### Running a calibration

Calibrations are profiles like any other. In a brew choose **Follow a
profile** and pick **\* Calibrate (flow)** (no coffee, no portafilter) or
**\* Calibrate (pressure)** (no coffee, blind basket). Start the timer and on each ding
do what the panel says (open the paddle fully, ½, close it, lift or lower
the lever) as quickly as you can. **No coffee in either.**

- **Water** needs the scale: no portafilter, a large cup (300 ml or more) on
  the scale under the group.
- **Blind basket** needs the pressure sensor (on the group head), and uses
  the water run's flow and reaction time – run the water one first.

Without the sensor a calibration doesn't start. The run is saved as a brew
(delete it if you like); what it measured is kept with the preparation's
machine settings (**Learned on this machine**), with a switch to stop using
it and **Forget**. A measured value is used straight away – halfway to the
setting after one measurement, the median of the last 8 from two on.

What a shot or a calibration run measured counts once its brew is **saved**:
cancel the brew (or reset the shot) and it teaches nothing; **delete** the
brew later and its measurements are taken back out.

### Stop the same way every time

The drip after the double ding is learned from how you usually stop a shot,
so stop the same way each time. On an E61 there are two ways:

- **Close the paddle, lever up:** the water stops, but the pressure stays in
  the group and drains slowly through the puck – a long drip (about 1.5 s
  of the flow at the stop on a Bianca).
- **Lower the lever:** the 3-way valve vents the group to the drip tray –
  the drip stops sooner.

Either works. If you change from one to the other, tap **Forget** under
**Learned on this machine** first (and run the flow calibration again), so
the old drip time doesn't mix with the new one and ding at the wrong moment.

## D-Flow guidance

The dial hints, flavour slider and troubleshooting are based on the D-Flow
plugin's own help texts (Damian Brakel) and Decent's guides "How to dial in
D-Flow", "How to dial in Londonium" and "5 profiles for medium roasted
beans" ("pressure = body, flow = clarity"). The slider interpolates between
three starting points (chocolate & body / balanced = D-Flow default / fruit
& clarity); the exact numbers are our interpolation of the ranges in those
sources, not Decent's.

The taste presets and the slider also set the stop weight, from the dose
field: about 1:2 for chocolate & body, 1:2.4 balanced, 1:2.8 fruit & clarity
and 1:3 for the light-roast preset (John Buckman: from about 1:2 for dark
roasts to 1:2.8–1:3 for very light ones). Fruit & clarity follows Damian's
"for clarity" – a 7 bar limit and a 2.5 ml/s pour; the light-roast preset
soaks at the lowest pressure (1.2 bar) until 10 g, John's longer dripping
for very light roasts (D-Flow's 60 s soak limit may end it first). The
hints add what Damian and John say about the soak (it wets the whole puck
before the pressure rises – no doughnut, fewer channels, a more even
extraction), the soak weight (first drops: clarity; ~4 g: Londinium
thickness; past 10–12 g it swings back), the 8.5 bar limit (overshoots to
~8.7–8.9, under the 9 bar where harshness starts), raising the flow (grind
coarser too), temperature (~94 °C light, ~88 °C dark) and milk (towards
chocolate & body). Two troubleshooting lines: watery with no pressure –
finer; muddy – a lower limit or more flow. The D-Flow advice names the
off-target shots by their style, as John Buckman's D-Flow video does: a
_traditional flat shot_ (finer than the lever style) and _sweet and
gentle_ (coarser).

Two more presets are Damian Brakel's own profiles, which D-Flow installs in
de1app, with their dial values and a note on each:

- **Q** – his everyday profile: a quick fill, a 1 s infuse at 6 bar, a
  1.8 ml/s pour capped at 10 bar, stop at 36 g. He grinds it about 10 µm
  coarser than his other profiles.
- **La Pavoni** – his copy of his La Pavoni lever, matched by taste against
  a Slayer V3: fill and soak at 1.2 bar (about boiler pressure) until 0.2 g,
  a 2.4 ml/s pour capped at 9 bar, stop at 46 g.

His notes for both say to grind for a pressure peak of 6–9 bar, not for the
pour's limit, so a profile made from either (or imported from de1app under
its title) has its own dialling-in card and after-shot advice, and the
simulated ideal shot peaks at 7.5 bar. Picking a taste preset or moving the
slider turns it back into a plain D-Flow.

## D-Flow compatibility

Checked against the D-Flow plugin (v3.1,
[plugin.tcl](https://github.com/Damian-AU/D_Flow_Espresso_Profile/blob/main/plugin.tcl)):

| D-Flow plugin                                                                                                                                                                                                    | Beanconqueror                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `set_Dflow_default`: Filling 3 bar / 8 ml/s, exit > 1.5 bar or 5 g or 25 s; Infusing 3 bar, 60 s, 100 ml, 4 g; Pouring 1.7 ml/s, limit 8.5 bar (range 0.2), 127 s; stop at 50 g, counted from step 3             | Same (`DFlow.defaultProfile`)                                                                                             |
| `update_D-Flow`: fill pressure = soak pressure; fill exit = soak pressure below 2.8 bar, else soak/2 + 0.6 (one decimal), at least 1.2 bar; soak pressure / time / volume / weight; pour flow and pressure limit | Same (`DFlow.applyParams`)                                                                                                |
| Dials: soak pressure 1.2–12 bar, soak time 1–127 s, soak volume up to 127 ml, soak weight 0–500 g (arrows 0.2 g), pour flow 0.1–8 ml/s, pour pressure 1–12 bar, stop weight 0–1000 g                             | Same. The soak-volume dial is not shown (volume is never shown here) but is kept.                                         |
| Saved as "D-Flow / _name_"                                                                                                                                                                                       | Same                                                                                                                      |
| Temperatures (fill / pour)                                                                                                                                                                                       | Ignored – Beanconqueror does not control temperature                                                                      |
| D-Flow / Q and D-Flow / La Pavoni (Damian's profiles, `write_Q_profile`, `write_La_Pavoni_profile`)                                                                                                              | The wizard's Q and La Pavoni presets set the same dials; imported files are recognised by title. Judged by a 6–9 bar peak |
| Demo graph                                                                                                                                                                                                       | Replaced by the simulated (idealised) shot on your machine                                                                |

## Profiles that come with Beanconqueror

The profiles Decent recommends in its
[profile guide](https://decentespresso.com/profile_guide) are added the first
time you open **Follow a profile** (or the Graphs section), ready to follow.
Each name says who made it and what it is for. They are read-only and can't
be deleted: the graph card offers no Edit or Delete for them (a long press
shows the details), and each start keeps them as this version of the app has
them. To change one, import its file or make your own D-Flow. **Archive**
hides one you don't use; **Unarchive** in its menu (Archive tab) brings it
back – for any graph.

| Name in the app                                                                  | Designed by                                                              | File (GPL-3.0)                                                                                                                                              |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-Flow / default · Damian Brakel · easy to adjust, best with a scale             | Damian Brakel (D-Flow)                                                   | Beanconqueror's D-Flow re-implementation                                                                                                                    |
| Adaptive v3 · Decent · light to medium roasts, adapts to your grind              | Decent (uniting Brakel's Londinium, Rao's Blooming and Gagné's Adaptive) | [de1app `best_practice.tcl`](https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/best_practice.tcl)                                         |
| Extractamundo Dos! · Joe D · light roasts, fast low-pressure shot                | Joe D (based on Luca and Stéphane's Easy Blooming)                       | [de1app `Extractamundo_Dos.tcl`](https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/Extractamundo_Dos.tcl)                                 |
| Rao Allongé · Scott Rao · light roasts, long and fruity                          | Scott Rao                                                                | [de1app `rao_allonge.tcl`](https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/rao_allonge.tcl)                                             |
| Blooming Espresso · Scott Rao · light roasts, a 30 s bloom for high extraction   | Scott Rao                                                                | [de1app `Blooming espresso.tcl`](https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/Blooming%20espresso.tcl)                               |
| Damian's LRv3 · Damian Brakel · medium to dark roasts, lever style               | Damian Brakel (Londinium)                                                | [de1app `Damian's LRv3.tcl`](https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/Damian%27s%20LRv3.tcl)                                     |
| Flow profile for milky drinks · John Buckman · milk drinks, more body, forgiving | John Buckman (Decent)                                                    | [de1app `Flow profile for milky drinks.tcl`](https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/Flow%20profile%20for%20milky%20drinks.tcl) |
| Gentle and sweet · Decent · an easy first profile, low pressure                  | Decent                                                                   | [de1app `Gentle and sweet.tcl`](https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/Gentle%20and%20sweet.tcl)                               |

Decent's guide recommends Adaptive v2; de1app now ships its successor,
Adaptive v3, which is the one included. The files are included unmodified
(`src/classes/decent/builtInDecentProfiles.ts`) and each graph's note names
its author, origin and licence.

An earlier test version also added A-Flow, Gagné's adaptive and Buckman's
straight-espresso flow profile. Those are removed automatically
if they are unchanged and no brew uses them; otherwise they stay. All of them
can still be imported from de1app. (The milk-drink flow profile is back as a
built-in; a copy kept from the earlier version stands in for it. Rao's
Blooming Espresso is back too: a copy kept from the earlier version becomes
the read-only built-in, and brews that used it keep it.)

Blooming Espresso ends when its steps do: its last step is a 1 s "reset
temperature" with no water, so, as on the DE1, its 60 g stop weight is only
a cap and the panel says "Done in …" rather than "Stop at 60 g in …". By
hand it is three phases: fill until 4 bar, shut the water for 30 s while the
puck blooms, then raise the flow to 2.2 g/s for 25 s.

### Dialling in each profile

Before the shot, each of these profiles shows a short **Dialling in** card
(tap Hide / Show): what the profile is for, what to aim at and how to tell a
grind that is too fine from one that is too coarse. After the shot, one line
reads the shot you just made with whatever sensors you had – for example the
peak pressure, the grams that dripped before the pressure built (Adaptive),
the flow at the end (Extractamundo Dos) or the shot time – and says which way
to adjust. The notes are written in our own words from Decent's
[profile guide](https://decentespresso.com/profile_guide),
[Your first Decent espresso](https://decentespresso.com/first_decent_espresso),
[How to dial in D-Flow](https://decentespresso.com/docs/how_to_dial_in_dflow)
and each profile's own notes; each card names its sources.

|                                                                                                     |                                                                                                                                                                                                                                                        |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| <img src="images/decent-profiles/14-dialin-card.png?v=5" alt="Dialling in D-Flow" width="260">      | **Before the shot** – the D-Flow card: the right shot, too fine, too coarse, then by taste, and what to do for light and medium roasts. The numbers (8.5 bar, 1.7 g/s, infuse until 4 g …) come from the profile you chose, so they follow your edits. |
| <img src="images/decent-profiles/15-dialin-advice.png?v=5" alt="Advice after the shot" width="260"> | **After the shot** – a milk-drink shot ground too fine: the end of the fill peaked at 9.5 bar, over the 6–9 bar to aim for, so: grind coarser.                                                                                                         |

| Profile                       | What the card aims at                                                                                                                          | What is read after the shot                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D-Flow                        | pressure reaches the limit, then eases off as the flow rises to its cap; just under the limit with the flow at its cap is a good, lighter shot | whether the pressure reached the limit (within 1.5 bar: good, lighter body; further under: sweet and gentle – grind finer; stuck at the limit with the flow short: a traditional flat shot – grind coarser), whether it eased off for a fifth of the pour or more, and whether the flow reached its target (pressure sensor and scale); with one sensor, what it can tell                            |
| Adaptive v3                   | ~4 g (±1) dripped before the pressure builds, a peak of 8–9 bar, 25–32 s                                                                       | grams dripped before _Pressurize_; peak pressure (under 7 bar: too coarse)                                                                                                                                                                                                                                                                                                                           |
| Extractamundo Dos             | 2.5–4 g/s at the end, then the ratio to taste (1:2.2–1:4)                                                                                      | the flow over the last seconds                                                                                                                                                                                                                                                                                                                                                                       |
| Rao Allongé                   | a peak of 8–9 bar, 1:5, 30–40 s; once close, change the dose by 0.5 g                                                                          | peak pressure, or the time without a pressure sensor                                                                                                                                                                                                                                                                                                                                                 |
| Blooming Espresso             | about 8 g (±2) dripped before the ramp, then a peak of 6–9 bar with a gentle decline; 60–70 s for 1:2                                          | grams dripped before the ramp (over 10 g: finer; under 6 g: coarser), then the peak after the bloom                                                                                                                                                                                                                                                                                                  |
| Damian's LRv3                 | a peak around 9 bar with a slow decline, 30–35 s for 1:2                                                                                       | whether the flow ran past 2.8 g/s (the profile's switch to its flow limit = too coarse), peak pressure, time                                                                                                                                                                                                                                                                                         |
| Flow profile for milky drinks | a peak of 6–9 bar and a shot of about 25–30 s (Decent’s guide)                                                                                 | peak pressure once it drips – the end of the fast fill (a real shot peaks at 7 bar there, then pours at ~2 bar) – and the time to the double ding: in range but fast = a little finer, long = a little coarser; at the cap with the flow short = too fine; over 9 bar in a fast shot by hand = the fill ran on (close down sooner), not the grind. Without a pressure sensor it says it can’t judge. |
| Gentle and sweet              | brighter: coarser, under 20 s; mellower and sweeter: finer, about 35 s                                                                         | the shot time and which style it matched                                                                                                                                                                                                                                                                                                                                                             |

The cards and advice are in English only.

## Credits and licences

This feature stands on other people's work. Thank you to:

- **Decent Espresso** – [de1app](https://github.com/decentespresso/de1app)
  (GPL-3.0) defines the profile formats and the step rules followed here;
  `pressure_to_advanced_list` / `flow_to_advanced_list`
  (`de1plus/profile.tcl`) are ported to TypeScript in
  `src/classes/decent/decentProfileParser.ts`. Profiles from de1app and
  [de1app_profiles](https://github.com/decentespresso/de1app_profiles)
  (GPL-3.0) are used as test data. GPL-3.0 is Beanconqueror's licence too,
  so the ported code is distributed under the same terms.
- **Damian Brakel** – [D-Flow](https://github.com/Damian-AU/D_Flow_Espresso_Profile),
  the profile editor whose dials, default profile and fill-exit rule
  (`set_Dflow_default`, `update_D-Flow`) `src/classes/decent/dFlow.ts`
  re-implements, the dial values of his Q and La Pavoni profiles, and the
  Londinium-style profiles in de1app. Its behaviour and values are
  reproduced with credit, and its notes paraphrased; no code is copied. (The
  D-Flow repository is GPL-3.0 since December 2026, like Beanconqueror.)
- **Janek and Decent Espresso** – [A-Flow](https://github.com/decentespresso/A_Flow),
  whose profiles are supported.
- **Scott Rao** (Rao Allongé, Blooming Espresso), **Joe D** (Extractamundo Dos, based on Luca
  and Stéphane's Easy Blooming), **Damian Brakel** (Londinium LRv3), **John Buckman** (the flow profile
  for milky drinks) and **Decent** (Gentle and sweet; Adaptive v3, uniting Brakel's, Rao's and **Jonathan Gagné**'s
  work) – their profiles (as shipped with de1app, GPL-3.0) come with
  Beanconqueror; see "Profiles that come with Beanconqueror". Buckman's
  straight-espresso flow profile and Gagné's and Rao's other profiles are
  supported too.
- **Pressensor / Brewmeo** – the minimalist live chart (idealised shot under
  live lines, value tags, big readouts) is inspired by their app's design.
  No code or assets are used.
- **home-barista.com** owners' measurements, **Whole Latte Love**,
  **coffeeblog.co.uk**, **Lelit**'s and **Bezzera**'s published figures for
  the machine presets (sources are shown in the app), and Decent's
  articles "How to dial in D-Flow", "How to dial in Londonium" and "5
  profiles for medium roasted beans" for the D-Flow guidance, which is
  written in our own words.

Decent, DE1, D-Flow, A-Flow, Pressensor, Brewmeo, Lelit and Bezzera are names of
their respective owners. This feature is not affiliated with or endorsed by
any of them.

**Modification notice (GPL-3.0 §5a).** The Decent profile feature – the
files under `src/classes/decent/`, `src/components/decent-profile/`, the
changes to the brew, graph and preparation screens listed in the pull
request, and this document – was added to Beanconqueror in December 2026 in
the [yaringal/Beanconqueror](https://github.com/yaringal/Beanconqueror) fork.
It was written with the help of an AI assistant (Claude, by Anthropic) and
reviewed by the fork's author.
