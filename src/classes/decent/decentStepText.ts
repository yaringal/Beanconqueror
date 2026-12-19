import {
  decentSoftCurvePoints,
  decentSoftFlowLimit,
  IDecentStep,
} from './decentProfile';

/**
 * Plain-language descriptions of Decent profile steps for the UI and for
 * spoken cues. Framework free: pass anything with ngx-translate's
 * `instant(key, params)`.
 */
/** Flow at or above which a step means "open fully" on a manual machine. */
const OPEN_FULLY_FLOW = 6;
/** Larger step volumes are safety caps, not something to plan for. */

export interface ITranslate {
  instant(_key: string, _params?: object): string;
}

/** Human readable "what the machine aims for" of a step. */
export function describeDecentStepTarget(
  _translate: ITranslate,
  _step: IDecentStep,
): string {
  const parts: string[] = [];
  if (_step.pump === 'pressure') {
    parts.push(
      _translate.instant('DECENT_PROFILE.TARGET_PRESSURE_VALUE', {
        value: fmt(_step.pressure),
      }),
    );
    if (_step.limiter?.value > 0) {
      parts.push(
        _translate.instant(
          decentSoftFlowLimit(_step)
            ? 'DECENT_PROFILE.LIMIT_FLOW_SOFT'
            : 'DECENT_PROFILE.LIMIT_FLOW',
          { value: fmt(_step.limiter.value) },
        ),
      );
    }
  } else {
    parts.push(
      _translate.instant('DECENT_PROFILE.TARGET_FLOW_VALUE', {
        value: fmt(_step.flow),
      }),
    );
    if (_step.limiter?.value > 0) {
      parts.push(
        _translate.instant('DECENT_PROFILE.LIMIT_PRESSURE', {
          value: fmt(_step.limiter.value),
        }),
      );
    }
  }
  if (_step.transition === 'smooth') {
    parts.push(_translate.instant('DECENT_PROFILE.SMOOTH'));
  }
  if (_step.unsupported === 'power') {
    parts.push(_translate.instant('DECENT_PROFILE.UNSUPPORTED_POWER'));
  }
  return parts.join(', ');
}

/** Human readable list of everything that ends a step. */
export function describeDecentStepConditions(
  _translate: ITranslate,
  _step: IDecentStep,
): string[] {
  if (_step.seconds <= 0) {
    return [String(_translate.instant('DECENT_PROFILE.STEP_DISABLED'))];
  }
  const out: string[] = [];
  if (_step.exit) {
    out.push(
      _translate.instant(
        'DECENT_PROFILE.EXIT_' +
          _step.exit.type.toUpperCase() +
          '_' +
          _step.exit.condition.toUpperCase(),
        { value: fmt(_step.exit.value) },
      ),
    );
  }
  if (_step.weight > 0) {
    out.push(
      _translate.instant('DECENT_PROFILE.EXIT_WEIGHT', {
        value: fmt(_step.weight),
      }),
    );
  }
  out.push(
    _translate.instant('DECENT_PROFILE.EXIT_TIME', {
      value: fmt(_step.seconds),
    }),
  );
  if (_step.volume > 0) {
    out.push(
      _translate.instant('DECENT_PROFILE.EXIT_VOLUME', {
        value: fmt(_step.volume),
      }),
    );
  }
  return out;
}

function fmt(_n: number): string {
  if (!Number.isFinite(_n)) {
    return '-';
  }
  return String(Math.round(_n * 10) / 10);
}

/**
 * What a person following the profile by hand should *do* in a step, e.g.
 * "Fill: open up until the gauge passes 1.5 bar (aim for 3 bar)",
 * "Hold 3 bar", "Keep 1.7 ml/s – don't exceed 8.5 bar".
 */
export function describeDecentStepAction(
  _translate: ITranslate,
  _step: IDecentStep,
): string {
  const t = (key: string, params?: object): string =>
    String(_translate.instant('DECENT_PROFILE.' + key, params));
  const exit = _step.exit;
  const soft = decentSoftFlowLimit(_step);
  const limit = soft
    ? t('ACTION_LIMIT_SOFT', {
        curve: describeDecentSoftCurve(_translate, _step),
      })
    : _step.limiter?.value > 0
      ? t(
          _step.pump === 'pressure'
            ? 'ACTION_LIMIT_FLOW'
            : 'ACTION_LIMIT_PRESSURE',
          { value: fmt(_step.limiter.value) },
        )
      : '';

  // Filling: a step that ends when pressure starts to build.
  if (exit?.type === 'pressure' && exit.condition === 'over') {
    const aim =
      _step.pump === 'pressure' && _step.pressure > exit.value
        ? _step.pressure
        : undefined;
    return aim !== undefined
      ? t('ACTION_FILL_AIM', { value: fmt(exit.value), aim: fmt(aim) })
      : t('ACTION_FILL', { value: fmt(exit.value) }) + limit;
  }
  // A fast flow step (DE1 fills at 8 ml/s): on a manual machine, open fully.
  if (
    _step.pump === 'flow' &&
    _step.flow >= OPEN_FULLY_FLOW &&
    _step.transition === 'fast'
  ) {
    return t('ACTION_OPEN_FULLY') + limit;
  }
  // Pause: no water.
  if (
    (_step.pump === 'flow' && _step.flow <= 0 && _step.transition === 'fast') ||
    (_step.pump === 'pressure' &&
      _step.pressure <= 0 &&
      _step.transition === 'fast')
  ) {
    return t('ACTION_PAUSE');
  }
  if (_step.pump === 'pressure') {
    return (
      (_step.transition === 'smooth'
        ? t('ACTION_RAMP_PRESSURE', {
            value: fmt(_step.pressure),
            seconds: fmt(_step.seconds),
          })
        : soft
          ? t('ACTION_HOLD_SOFT', {
              curve: describeDecentSoftCurve(_translate, _step),
            })
          : t('ACTION_HOLD_PRESSURE', { value: fmt(_step.pressure) })) +
      (soft && _step.transition !== 'smooth' ? '' : limit)
    );
  }
  return (
    (_step.transition === 'smooth'
      ? t('ACTION_RAMP_FLOW', {
          value: fmt(_step.flow),
          seconds: fmt(_step.seconds),
        })
      : t('ACTION_HOLD_FLOW', { value: fmt(_step.flow) })) + limit
  );
}

/**
 * What ends a step, in plain words – only conditions that can realistically
 * end it: "until 4 g in the cup or 60 s at most". Volume limits above
 * pump volume is never shown (nothing the person sees measures it); the last step names the
 * stop weight instead of its time cap.
 */
export function describeDecentStepUntil(
  _translate: ITranslate,
  _step: IDecentStep,
  _options: { isLast?: boolean; stopWeight?: number } = {},
): string {
  const t = (key: string, params?: object): string =>
    String(_translate.instant('DECENT_PROFILE.' + key, params));
  const parts: string[] = [];
  const exit = _step.exit;
  // the fill's pressure exit is already part of its action text
  if (exit && !(exit.type === 'pressure' && exit.condition === 'over')) {
    parts.push(
      t(
        'EXIT_' + exit.type.toUpperCase() + '_' + exit.condition.toUpperCase(),
        {
          value: fmt(exit.value),
        },
      ),
    );
  }
  if (_step.weight > 0) {
    parts.push(t('UNTIL_WEIGHT', { value: fmt(_step.weight) }));
  }
  if (_options.isLast && _options.stopWeight > 0) {
    parts.push(t('UNTIL_STOP_WEIGHT', { value: fmt(_options.stopWeight) }));
  } else {
    parts.push(t('UNTIL_TIME', { value: fmt(_step.seconds) }));
  }
  if (parts.length === 1 && !(_options.isLast && _options.stopWeight > 0)) {
    return t('FOR_UP_TO', { value: fmt(_step.seconds) });
  }
  const last = parts.pop();
  const list = parts.length ? parts.join(', ') + t('OR') + last : last;
  return t('UNTIL', { conditions: list });
}

/**
 * Every way a step ends, for listing under "Go to the next step when":
 * ["gauge passes 1.5 bar", "5 g in the cup", "25 s at most"]. Pump volume is
 * left out – nobody can see it; it only backs up the other conditions.
 */
export function describeDecentStepExits(
  _translate: ITranslate,
  _step: IDecentStep,
  _options: { isLast?: boolean; stopWeight?: number } = {},
): string[] {
  const t = (key: string, params?: object): string =>
    String(_translate.instant('DECENT_PROFILE.' + key, params));
  const parts: string[] = [];
  const exit = _step.exit;
  if (exit) {
    parts.push(
      t(
        'EXIT_' + exit.type.toUpperCase() + '_' + exit.condition.toUpperCase(),
        { value: fmt(exit.value) },
      ),
    );
  }
  if (_step.weight > 0) {
    parts.push(t('UNTIL_WEIGHT', { value: fmt(_step.weight) }));
  }
  if (_options.isLast && _options.stopWeight > 0) {
    parts.push(t('UNTIL_STOP_WEIGHT', { value: fmt(_options.stopWeight) }));
  }
  parts.push(t('UNTIL_TIME', { value: fmt(_step.seconds) }));
  return parts;
}

/**
 * A soft flow limit as words (decentSoftFlowLimit): "6 bar up to 1 g/s,
 * about 4.8 at 2 g/s, 2.6 at 3 g/s". Empty for any other step.
 */
export function describeDecentSoftCurve(
  _translate: ITranslate,
  _step: IDecentStep,
): string {
  const soft = decentSoftFlowLimit(_step);
  if (!soft) {
    return '';
  }
  const t = (key: string, params?: object): string =>
    String(_translate.instant('DECENT_PROFILE.' + key, params));
  const parts = [
    t('SOFT_CURVE_START', {
      pressure: fmt(_step.pressure),
      flow: fmt(soft.limit),
    }),
  ];
  decentSoftCurvePoints(_step.pressure, soft).forEach((p, i) =>
    parts.push(
      t(i === 0 ? 'SOFT_CURVE_FIRST' : 'SOFT_CURVE_POINT', {
        pressure: fmt(p.pressure),
        flow: fmt(p.flow),
      }),
    ),
  );
  return parts.join(', ');
}
