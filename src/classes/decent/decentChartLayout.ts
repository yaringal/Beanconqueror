import { DecentProfileLiveSession } from './decentProfileLiveSession';

/**
 * The one chart layout for Decent profiles – the live brew chart, the brew
 * detail, and every preview (add / edit graph, reference chooser, graph
 * list) use it, so a profile looks the same everywhere:
 * pressure on the left, flow on the right, weight without ticks (its stop
 * line carries a label), a faint grid, unit labels inside the plot and plain
 * seconds on the time axis (Pressensor / Brewmeo style).
 */
export interface IDecentChartColors {
  pressure: string;
  flow: string;
  weight: string;
}

export interface IDecentChartTexts {
  pressureUnit: string;
  flowUnit: string;
  stopWeight: (_weight: number) => string;
}

const GRID = 'rgba(128,128,128,0.15)';

/** Midnight today: the brew charts' time base. */
export function decentChartDayStart(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Apply the Decent layout to a plotly layout (mutated in place) and set the
 * session's colours and axis maximum to match.
 */
export function applyDecentChartLayout(
  _layout: any,
  _session: DecentProfileLiveSession,
  _colors: IDecentChartColors,
  _texts: IDecentChartTexts,
  _options: { height?: number; elapsed?: number; compact?: boolean } = {},
) {
  const max = _session.axisMaxima();
  const pressureMax = Math.max(10, Math.ceil(max.pressure + 1));
  const flowMax = Math.max(4, Math.ceil(max.flow * 1.3));
  // the stop weight sits at ~70 % height, clear of pressure limits (~85 %)
  const weightMax = Math.max(
    10,
    Math.ceil(Math.max(_session.targetWeight / 0.7, max.weight / 0.9)),
  );
  const tickFont = (color: string) => ({
    size: _options.compact ? 9 : 10,
    color: color,
  });

  _layout.margin = { l: 22, r: 26, b: 22, t: 8, pad: 2 };
  if (_options.height) {
    _layout.height = _options.height;
  }
  _layout.showlegend = false;
  _layout.xaxis = {
    ...(_layout.xaxis || {}),
    type: 'date',
    showgrid: true,
    gridcolor: GRID,
    zeroline: false,
    showline: false,
    fixedrange: true,
    tickfont: tickFont('#9e9e9e'),
  };
  _layout.yaxis4 = {
    title: '',
    anchor: 'x',
    overlaying: 'y',
    side: 'left',
    visible: true,
    showgrid: true,
    gridcolor: GRID,
    zeroline: false,
    fixedrange: true,
    tickfont: tickFont(_colors.pressure),
    range: [0, pressureMax],
    dtick: 2,
  };
  _layout.yaxis2 = {
    ...(_layout.yaxis2 || {}),
    title: '',
    anchor: 'x',
    overlaying: 'y',
    side: 'right',
    position: undefined,
    visible: true,
    showgrid: false,
    zeroline: false,
    fixedrange: true,
    tickfont: tickFont(_colors.flow),
    range: [0, flowMax],
  };
  _layout.yaxis = {
    ...(_layout.yaxis || {}),
    title: '',
    visible: true,
    showticklabels: false,
    showgrid: false,
    zeroline: false,
    fixedrange: true,
    range: [0, weightMax],
  };
  const corner = (
    text: string,
    color: string,
    x: number,
    xanchor: 'left' | 'right',
  ) => ({
    text: text,
    xref: 'paper',
    yref: 'paper',
    x: x,
    y: 1,
    xanchor: xanchor,
    yanchor: 'top',
    showarrow: false,
    font: { size: 10, color: color },
  });
  _layout.annotations = [
    corner(_texts.pressureUnit, _colors.pressure, 0.01, 'left'),
    corner(_texts.flowUnit, _colors.flow, 0.99, 'right'),
  ];
  const tw = _session.targetWeight;
  if (tw > 0) {
    _layout.annotations.push({
      text: _texts.stopWeight(tw),
      xref: 'paper',
      yref: 'y',
      x: 0.01,
      y: tw,
      xanchor: 'left',
      yanchor: 'bottom',
      showarrow: false,
      font: { size: 10, color: _colors.weight },
    });
  }
  _session.setPressureAxisMax(pressureMax);
  _session.setColors(_colors.pressure, _colors.flow, _colors.weight);
  applyDecentXRange(_layout, _session, _options.elapsed ?? 0);
}

/**
 * The whole shot in view: from 0 to the expected end, rounded up to 5 s so
 * the axis only moves when the expectation really changes. Plain seconds
 * (0, 10, 20 …). Returns true when the range changed.
 */
export function applyDecentXRange(
  _layout: any,
  _session: DecentProfileLiveSession,
  _elapsed: number,
): boolean {
  const end = Math.max(
    30,
    Math.ceil((Math.max(_session.displayEnd ?? 0, _elapsed) + 3) / 5) * 5,
  );
  const start = decentChartDayStart();
  const range = _layout.xaxis?.range;
  if (range?.[0] === start && range?.[1] === start + end * 1000) {
    return false;
  }
  _layout.xaxis = _layout.xaxis || {};
  _layout.xaxis.range = [start, start + end * 1000];
  const tick = end <= 45 ? 5 : 10;
  const tickvals: number[] = [];
  const ticktext: string[] = [];
  for (let s = 0; s <= end; s += tick) {
    tickvals.push(start + s * 1000);
    ticktext.push(String(s));
  }
  _layout.xaxis.tickmode = 'array';
  _layout.xaxis.tickvals = tickvals;
  _layout.xaxis.ticktext = ticktext;
  return true;
}
