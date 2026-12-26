"""Chart real shots against the old and the new shot model.

usage: python3 plot_model_vs_real.py DE1_JSON BIANCA_MHT_JSON NEW_CURVES OLD_CURVES OUT.png

DE1_JSON       from extract_de1_shots.py (TurboBloom is shot 0, Milky shot 4)
BIANCA_MHT_JSON a Bianca shot opened fully (extract_mht.py), e.g.
               visualizer.coffee/shots/4e89d1da-0762-4687-93bd-f5ab978b552f
NEW/OLD_CURVES analysis/model-curves.tpl.ts run against the current and the
               previous code (keys turbobloom_app, milky_app, bianca_app)

Pressure and weight are drawn as two rows (no second y axis).
"""
import json
import sys

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt  # noqa: E402

de1, bianca, new_path, old_path, out = sys.argv[1:6]
shots = json.load(open(de1))
new = json.load(open(new_path))
old = json.load(open(old_path))
y = json.load(open(bianca))
yd = {s['name']: s['data'] for s in y['series']}
yt = [p[0] / 1000 for p in yd['Pressure']]
yP = [p[1] or 0 for p in yd['Pressure']]
wm = dict((p[0], p[1]) for p in yd['Weight'])
yW = [wm.get(p[0]) or 0 for p in yd['Pressure']]
real = {'turbobloom': (shots[0]['t'], shots[0]['P'], shots[0]['W']),
        'milky': (shots[4]['t'], shots[4]['P'], shots[4]['W']),
        'bianca': (yt, yP, yW)}
titles = {'turbobloom': 'TurboBloom on a DE1', 'milky': 'Milky drinks on a DE1',
          'bianca': 'Lelit Bianca, paddle fully open'}
INK, SEC, GRID, NEW, OLD = '#191919', '#666666', '#e6e6e6', '#257de0', '#f47230'
plt.rcParams.update({'font.family': 'DejaVu Sans', 'font.size': 10, 'axes.edgecolor': GRID,
                     'axes.labelcolor': SEC, 'xtick.color': SEC, 'ytick.color': SEC})
fig, axs = plt.subplots(2, 3, figsize=(13, 6.6), dpi=150, sharex='col')
for c, k in enumerate(['turbobloom', 'milky', 'bianca']):
    t, P, W = real[k]
    n, o = new[k + '_app'], old[k + '_app']
    for r, (key, lab, ys) in enumerate([('pressure', 'Pressure (bar)', P), ('weight', 'Cup weight (g)', W)]):
        ax = axs[r][c]
        ax.plot(t, ys, color=INK, lw=2, label='Real shot')
        ax.plot([p['t'] for p in o], [p[key] for p in o], color=OLD, lw=2, ls=(0, (4, 3)), label='Old model')
        ax.plot([p['t'] for p in n], [p[key] for p in n], color=NEW, lw=2, label='New model')
        ax.grid(True, color=GRID, lw=0.8)
        ax.set_axisbelow(True)
        for sp in ['top', 'right']:
            ax.spines[sp].set_visible(False)
        ax.set_xlim(0, 50 if k != 'milky' else 42)
        if c == 0:
            ax.set_ylabel(lab)
        if r == 0:
            ax.set_title(titles[k], color=INK, fontsize=11, loc='left')
            ax.set_ylim(0, 11)
        else:
            ax.set_ylim(0, 48)
            ax.set_xlabel('Seconds')
h, l = axs[0][0].get_legend_handles_labels()
fig.legend(h, l, loc='upper center', ncol=3, frameon=False, bbox_to_anchor=(0.5, 1.0), fontsize=10)
fig.text(0.5, 0.005, 'Each model at its own default grind, as the app predicts the shot before it starts. '
         'Real shots: visualizer.coffee.', ha='center', color=SEC, fontsize=8.5)
fig.tight_layout(rect=(0, 0.02, 1, 0.95))
fig.savefig(out)
