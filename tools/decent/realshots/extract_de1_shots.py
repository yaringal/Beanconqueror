"""Collect real DE1 shots (time, pressure, pump flow, weight) into one JSON
file for fit.py and the analysis scripts.

usage: python3 extract_de1_shots.py OUT.json VISUALIZER_TEST_FILES [MHT_JSON ...]

VISUALIZER_TEST_FILES  test/files of github.com/miharekar/visualizer (its
                       de1app .shot files: TurboBloom, two Easy-blooming
                       shots, D-Flow / daily)
MHT_JSON               shots saved from visualizer.coffee pages and run
                       through extract_mht.py (must have Flow = pump flow,
                       i.e. DE1 shots), e.g. the Milky shot
                       visualizer.coffee/shots/20be0b8f-04a1-44b0-a935-97f7422f03e2

Shot data belongs to the people who shared it, so it is not kept in the
repository: fetch it again with these scripts.
"""
import json
import re
import sys

SHOT_FILES = [  # file, dose (g) – the dose isn't always in the file
    ('dsx_weight.shot', 18),
    ('20211019T100744.shot', 18),
    ('20210921T085910.shot', 18),
    ('20240202T063530.shot', 15),
]


def from_shot(path, dose):
    s = open(path, encoding='utf8', errors='ignore').read()

    def arr(name):
        return [float(x) for x in re.search(r'\b' + name + r'\s*\{([^}]*)\}', s).group(1).split()]

    title = re.search(r'profile_title \{?([^}\n]*)', s).group(1)
    return dict(name=title, dose=dose, t=arr('espresso_elapsed'), P=arr('espresso_pressure'),
                Q=arr('espresso_flow'), W=arr('espresso_weight'))


def from_mht_json(path, dose=18):
    j = json.load(open(path))
    d = {x['name']: x['data'] for x in j['series']}
    t = [p[0] / 1000 for p in d['Pressure']]

    def col(n):
        m = dict((p[0] / 1000, p[1]) for p in d[n])
        return [m.get(x) or 0 for x in t]

    return dict(name=j.get('summary') or path, dose=dose, t=t, P=col('Pressure'), Q=col('Flow'), W=col('Weight'))


def main():
    out, files = sys.argv[1], sys.argv[2]
    shots = [from_shot(f'{files}/{f}', dose) for f, dose in SHOT_FILES]
    shots += [from_mht_json(p) for p in sys.argv[3:]]
    for s in shots:  # the series can differ in length by a sample
        n = min(len(s[k]) for k in 'tPQW')
        for k in 'tPQW':
            s[k] = s[k][:n]
    json.dump(shots, open(out, 'w'))
    for s in shots:
        print(s['name'], len(s['t']), 'samples, dose', s['dose'])


if __name__ == '__main__':
    main()
