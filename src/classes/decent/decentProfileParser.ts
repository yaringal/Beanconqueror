import {
  decentExitUnreachable,
  detectDecentProfileFamily,
  IDecentExit,
  IDecentProfile,
  IDecentStep,
} from './decentProfile';

/**
 * Credits: the profile formats and the settings_2a / settings_2b expansion
 * (`pressure_to_advanced_list` / `flow_to_advanced_list` in
 * de1plus/profile.tcl) are ported from de1app by Decent Espresso,
 * https://github.com/decentespresso/de1app – GPL-3.0, the same licence as
 * Beanconqueror. See docs/decent-profiles.md ("Credits and licences").
 *
 * Parses Decent Espresso profiles in all formats commonly found in the wild:
 *
 *  - de1app v2 JSON (`profiles_v2/*.json`, visualizer.coffee "Download profile")
 *  - de1app shot files / visualizer shot JSON that embed the profile under `profile`
 *  - legacy de1app TCL profiles (`profiles/*.tcl`), including
 *      - settings_2c / settings_2c2 advanced profiles (D-Flow, A-Flow, …)
 *      - settings_2a simple pressure profiles and settings_2b simple flow
 *        profiles, which are expanded into frames exactly like de1app's
 *        `pressure_to_advanced_list` / `flow_to_advanced_list` do.
 *
 * The parser is deliberately free of Angular dependencies so it can be unit
 * tested and reused (e.g. in a web worker).
 */
export class DecentProfileParser {
  /**
   * Try to parse a Decent profile from raw file text. Returns undefined when
   * the text is not a Decent profile.
   */
  /**
   * "Until the flow drops below 0" can never happen – neither pressure nor
   * flow goes below zero – so on the DE1 such a step simply runs until its
   * time (or weight) is up. Treat it as no exit rather than show it.
   * (Extractamundo Dos's last step has exit_flow_under 0.)
   */
  private static reachableExit(_exit: IDecentExit): IDecentExit | undefined {
    return decentExitUnreachable(_exit) ? undefined : _exit;
  }

  public static parseText(_text: string): IDecentProfile | undefined {
    if (typeof _text !== 'string') {
      return undefined;
    }
    const text = _text.replace(/^\uFEFF/, '').trim();
    if (text === '') {
      return undefined;
    }
    if (text.startsWith('{') || text.startsWith('[')) {
      try {
        return DecentProfileParser.parseObject(JSON.parse(text));
      } catch (ex) {
        // Not JSON – maybe a TCL file starting with a brace list
      }
    }
    try {
      return DecentProfileParser.parseTcl(text);
    } catch (ex) {
      return undefined;
    }
  }

  /**
   * Parse an already JSON-decoded object. Accepts the v2 profile itself or
   * any wrapper that carries it (`profile`, `data.profile`, visualizer shots).
   */
  public static parseObject(_obj: any): IDecentProfile | undefined {
    if (!_obj || typeof _obj !== 'object') {
      return undefined;
    }
    const candidates = [
      _obj,
      _obj.profile,
      _obj.data?.profile,
      _obj.shot?.profile,
      _obj.DATA?.profile,
    ];
    for (const candidate of candidates) {
      if (candidate && typeof candidate === 'object') {
        if (Array.isArray(candidate.steps)) {
          return DecentProfileParser.fromV2Json(candidate);
        }
        if (
          'advanced_shot' in candidate ||
          'settings_profile_type' in candidate
        ) {
          // Legacy settings serialised as JSON (de1app shot "settings" blob)
          return DecentProfileParser.fromLegacySettings(candidate, 'json');
        }
      }
      if (typeof candidate === 'string' && candidate.trim() !== '') {
        // Some shot exports carry the TCL profile as a string
        const parsed = DecentProfileParser.parseText(candidate);
        if (parsed) {
          return parsed;
        }
      }
    }
    if (_obj.settings && typeof _obj.settings === 'object') {
      return DecentProfileParser.fromLegacySettings(_obj.settings, 'json');
    }
    return undefined;
  }

  /** Parse a legacy de1app .tcl profile. */
  public static parseTcl(_text: string): IDecentProfile | undefined {
    const tokens = TclList.parse(_text);
    if (tokens.length < 2) {
      return undefined;
    }
    const settings: Record<string, string> = {};
    for (let i = 0; i + 1 < tokens.length; i += 2) {
      settings[tokens[i]] = tokens[i + 1];
    }
    if (
      !('advanced_shot' in settings) &&
      !('settings_profile_type' in settings)
    ) {
      return undefined;
    }
    return DecentProfileParser.fromLegacySettings(settings, 'tcl');
  }

  // ---------------------------------------------------------------------------
  // v2 JSON
  // ---------------------------------------------------------------------------

  private static fromV2Json(_json: any): IDecentProfile {
    const steps: IDecentStep[] = (_json.steps || []).map((s: any) =>
      DecentProfileParser.v2Step(s),
    );
    const legacyType = str(_json.legacy_profile_type) || '';
    let type: IDecentProfile['type'] = 'advanced';
    const jsonType = str(_json.type).toLowerCase();
    if (jsonType === 'pressure' || legacyType === 'settings_2a') {
      type = 'pressure';
    } else if (jsonType === 'flow' || legacyType === 'settings_2b') {
      type = 'flow';
    }
    const title = str(_json.title);
    return {
      title: title,
      author: str(_json.author),
      notes: str(_json.notes),
      beverage_type: str(_json.beverage_type) || 'espresso',
      steps: steps,
      target_weight: num(_json.target_weight),
      target_volume: num(_json.target_volume),
      target_volume_count_start: num(_json.target_volume_count_start),
      legacy_profile_type: legacyType,
      type: type,
      family: detectDecentProfileFamily(title, steps),
      source_format: 'json',
    };
  }

  private static v2Step(_s: any): IDecentStep {
    const step = DecentProfileParser.baseStep(_s);
    if (_s.exit && typeof _s.exit === 'object') {
      const exitType = str(_s.exit.type).toLowerCase();
      const condition = str(_s.exit.condition).toLowerCase();
      if (
        (exitType === 'pressure' || exitType === 'flow') &&
        (condition === 'over' || condition === 'under')
      ) {
        step.exit = DecentProfileParser.reachableExit({
          type: exitType,
          condition: condition,
          value: num(_s.exit.value),
        });
      }
    }
    if (_s.limiter && typeof _s.limiter === 'object') {
      const value = num(_s.limiter.value);
      if (value > 0) {
        step.limiter = { value: value, range: num(_s.limiter.range) };
      }
    }
    return step;
  }

  // ---------------------------------------------------------------------------
  // Legacy settings (TCL, or the same key/value pairs stored as JSON)
  // ---------------------------------------------------------------------------

  private static fromLegacySettings(
    _settings: Record<string, any>,
    _format: 'tcl' | 'json',
  ): IDecentProfile {
    const s = _settings;
    const profileType = DecentProfileParser.fixProfileType(
      str(s.settings_profile_type),
    );

    let steps: IDecentStep[];
    let countStart: number;
    let targetWeight: number;
    let type: IDecentProfile['type'];

    if (profileType === 'settings_2a') {
      const res = DecentProfileParser.pressureToAdvanced(s);
      steps = res.steps;
      countStart = res.countStart;
      targetWeight = num(s.final_desired_shot_weight);
      type = 'pressure';
    } else if (profileType === 'settings_2b') {
      const res = DecentProfileParser.flowToAdvanced(s);
      steps = res.steps;
      countStart = res.countStart;
      targetWeight = num(s.final_desired_shot_weight);
      type = 'flow';
    } else {
      steps = DecentProfileParser.parseAdvancedShot(s.advanced_shot);
      countStart = num(s.final_desired_shot_volume_advanced_count_start);
      targetWeight = num(s.final_desired_shot_weight_advanced);
      type = 'advanced';
    }

    const title = str(s.profile_title);
    return {
      title: title,
      author: str(s.author),
      notes: str(s.profile_notes),
      beverage_type: str(s.beverage_type) || 'espresso',
      steps: steps,
      target_weight: targetWeight,
      target_volume: num(
        profileType === 'settings_2c' || profileType === 'settings_2c2'
          ? s.final_desired_shot_volume_advanced
          : s.final_desired_shot_volume,
      ),
      target_volume_count_start: countStart,
      legacy_profile_type: profileType,
      type: type,
      family: detectDecentProfileFamily(title, steps),
      source_format: _format,
    };
  }

  /** Mirrors ::profile::fix_profile_type in de1app */
  private static fixProfileType(_type: string): string {
    switch (_type) {
      case 'settings_2':
      case 'settings_2a':
        return 'settings_2a';
      case 'settings_2b':
        return 'settings_2b';
      case 'settings_2c2':
        return 'settings_2c2';
      case 'settings_2c':
      default:
        return _type ? _type : 'settings_2c';
    }
  }

  private static parseAdvancedShot(_advancedShot: any): IDecentStep[] {
    let rawSteps: any[] = [];
    if (Array.isArray(_advancedShot)) {
      rawSteps = _advancedShot;
    } else if (typeof _advancedShot === 'string') {
      rawSteps = TclList.parse(_advancedShot).map((stepText) =>
        TclList.toDict(stepText),
      );
    }
    return rawSteps.map((raw) =>
      DecentProfileParser.legacyStep(
        typeof raw === 'string' ? TclList.toDict(raw) : raw,
      ),
    );
  }

  private static legacyStep(_p: Record<string, any>): IDecentStep {
    const step = DecentProfileParser.baseStep(_p);
    // exit_if is only honoured when set; exit_type alone means nothing.
    if (num(_p.exit_if) === 1) {
      const exitType = str(_p.exit_type);
      const map: Record<
        string,
        [IDecentExit['type'], IDecentExit['condition']]
      > = {
        pressure_over: ['pressure', 'over'],
        pressure_under: ['pressure', 'under'],
        flow_over: ['flow', 'over'],
        flow_under: ['flow', 'under'],
      };
      if (map[exitType]) {
        step.exit = DecentProfileParser.reachableExit({
          type: map[exitType][0],
          condition: map[exitType][1],
          value: num(_p['exit_' + exitType]),
        });
      }
    }
    const limiterValue = num(
      _p.max_flow_or_pressure ?? _p.MaxFlowOrPressure ?? 0,
    );
    if (limiterValue > 0) {
      step.limiter = {
        value: limiterValue,
        range: num(_p.max_flow_or_pressure_range ?? _p.MaxFoPRange ?? 0.6),
      };
    }
    return step;
  }

  private static baseStep(_p: Record<string, any>): IDecentStep {
    const pumpRaw = str(_p.pump || 'pressure').toLowerCase();
    let pump: IDecentStep['pump'] = 'pressure';
    let unsupported: string;
    if (pumpRaw === 'flow') {
      pump = 'flow';
    } else if (pumpRaw === 'lever') {
      // Lever mode starts at the given pressure and lets it fall naturally –
      // the closest representation is a pressure target.
      pump = 'pressure';
    } else if (pumpRaw === 'power') {
      pump = 'pressure';
      unsupported = 'power';
    }
    const transitionRaw = str(_p.transition || 'fast').toLowerCase();
    const step: IDecentStep = {
      name: str(_p.name),
      pump: pump,
      // "hold" (newer firmware) behaves like an immediate setpoint.
      transition: transitionRaw === 'smooth' ? 'smooth' : 'fast',
      pressure: num(_p.pressure),
      flow: num(_p.flow),
      seconds: num(_p.seconds),
      volume: num(_p.volume),
      weight: num(_p.weight),
      temperature: num(_p.temperature),
    };
    if (unsupported) {
      step.unsupported = unsupported;
    }
    return step;
  }

  /** Port of ::profile::pressure_to_advanced_list (de1app profile.tcl). */
  private static pressureToAdvanced(_s: Record<string, any>): {
    steps: IDecentStep[];
    countStart: number;
  } {
    const steps: IDecentStep[] = [];
    let countStart = 0;
    const preinfusionTime = num(_s.preinfusion_time);
    let holdTime = num(_s.espresso_hold_time);
    let declineTime = num(_s.espresso_decline_time);
    const espressoPressure = num(_s.espresso_pressure);
    const maximumFlow = num(_s.maximum_flow);
    const maximumFlowRange = num(_s.maximum_flow_range_default ?? 1);
    const { firstFrameLen, secondFrameLen } =
      DecentProfileParser.preinfusionFrames(_s, preinfusionTime);

    const withFlowLimit = (step: IDecentStep): IDecentStep => {
      if (maximumFlow > 0) {
        step.limiter = { value: maximumFlow, range: maximumFlowRange };
      }
      return step;
    };

    const preinfusionStep = (name: string, seconds: number): IDecentStep => ({
      name: name,
      pump: 'flow',
      transition: 'fast',
      pressure: 1,
      flow: num(_s.preinfusion_flow_rate),
      seconds: seconds,
      volume: 0,
      weight: 0,
      exit: {
        type: 'pressure',
        condition: 'over',
        value: num(_s.preinfusion_stop_pressure),
      },
    });

    if (firstFrameLen > 0) {
      steps.push(preinfusionStep('preinfusion temp boost', firstFrameLen));
      countStart++;
    }
    if (secondFrameLen > 0) {
      steps.push(preinfusionStep('preinfusion', secondFrameLen));
      countStart++;
    }
    const pressureStep = (
      name: string,
      seconds: number,
      transition: IDecentStep['transition'],
      pressure: number,
    ): IDecentStep =>
      withFlowLimit({
        name: name,
        pump: 'pressure',
        transition: transition,
        pressure: pressure,
        flow: 0,
        seconds: seconds,
        volume: 0,
        weight: 0,
      });

    if (holdTime > 0) {
      if (holdTime > 3) {
        steps.push(pressureStep('forced rise', 3, 'fast', espressoPressure));
        countStart++;
        holdTime = holdTime - 3;
      }
      steps.push(
        pressureStep('rise and hold', holdTime, 'fast', espressoPressure),
      );
    }
    if (declineTime > 0) {
      // NB: de1app compares against the already shortened hold time here, so
      // a 4s hold results in a second forced rise. We mirror that on purpose
      // – it is what the machine actually runs.
      if (holdTime < 3 && declineTime > 3) {
        steps.push(pressureStep('forced rise', 3, 'fast', espressoPressure));
        countStart++;
        declineTime = declineTime - 3;
      }
      steps.push(
        pressureStep('decline', declineTime, 'smooth', num(_s.pressure_end)),
      );
    }
    if (steps.length === 0) {
      steps.push(DecentProfileParser.emptyStep());
    }
    return { steps, countStart };
  }

  /** Port of ::profile::flow_to_advanced_list (de1app profile.tcl). */
  private static flowToAdvanced(_s: Record<string, any>): {
    steps: IDecentStep[];
    countStart: number;
  } {
    const steps: IDecentStep[] = [];
    let countStart = 0;
    const preinfusionTime = num(_s.preinfusion_time);
    const holdTime = num(_s.espresso_hold_time);
    const declineTime = num(_s.espresso_decline_time);
    const maximumPressure = num(_s.maximum_pressure);
    const maximumPressureRange = num(_s.maximum_pressure_range_default ?? 0.9);
    const { firstFrameLen, secondFrameLen } =
      DecentProfileParser.preinfusionFrames(_s, preinfusionTime);

    const preinfusionStep = (name: string, seconds: number): IDecentStep => ({
      name: name,
      pump: 'flow',
      transition: 'fast',
      pressure: 1,
      flow: num(_s.preinfusion_flow_rate),
      seconds: seconds,
      volume: 0,
      weight: 0,
      exit: {
        type: 'pressure',
        condition: 'over',
        value: num(_s.preinfusion_stop_pressure),
      },
    });
    if (firstFrameLen > 0) {
      steps.push(preinfusionStep('preinfusion boost', firstFrameLen));
      countStart++;
    }
    if (secondFrameLen > 0) {
      steps.push(preinfusionStep('preinfusion', secondFrameLen));
      countStart++;
    }
    const flowStep = (
      name: string,
      seconds: number,
      transition: IDecentStep['transition'],
      flow: number,
    ): IDecentStep => {
      const step: IDecentStep = {
        name: name,
        pump: 'flow',
        transition: transition,
        pressure: 0,
        flow: flow,
        seconds: seconds,
        volume: 0,
        weight: 0,
      };
      if (maximumPressure > 0) {
        step.limiter = { value: maximumPressure, range: maximumPressureRange };
      }
      return step;
    };
    if (holdTime > 0) {
      steps.push(flowStep('hold', holdTime, 'fast', num(_s.flow_profile_hold)));
      // de1app only adds the decline when there is a hold (sic).
      steps.push(
        flowStep(
          'decline',
          declineTime,
          'smooth',
          num(_s.flow_profile_decline),
        ),
      );
    }
    if (steps.length === 0) {
      steps.push(DecentProfileParser.emptyStep());
    }
    return { steps, countStart };
  }

  private static preinfusionFrames(
    _s: Record<string, any>,
    _preinfusionTime: number,
  ): { firstFrameLen: number; secondFrameLen: number } {
    if (num(_s.espresso_temperature_steps_enabled) === 1) {
      const bump =
        _s.temp_bump_time_seconds !== undefined
          ? num(_s.temp_bump_time_seconds)
          : 2;
      return {
        firstFrameLen: bump,
        secondFrameLen: Math.max(0, _preinfusionTime - bump),
      };
    }
    return { firstFrameLen: 0, secondFrameLen: _preinfusionTime };
  }

  private static emptyStep(): IDecentStep {
    return {
      name: 'empty',
      pump: 'flow',
      transition: 'smooth',
      pressure: 0,
      flow: 0,
      seconds: 0,
      volume: 0,
      weight: 0,
    };
  }
}

function num(_v: any): number {
  if (_v === undefined || _v === null || _v === '') {
    return 0;
  }
  const n = typeof _v === 'number' ? _v : parseFloat(String(_v));
  return Number.isFinite(n) ? n : 0;
}

function str(_v: any): string {
  if (_v === undefined || _v === null) {
    return '';
  }
  return String(_v);
}

/**
 * Minimal Tcl list parser – enough for de1app profile files:
 * whitespace separated words, `{…}` groups (nested, verbatim content),
 * `"…"` quoted words and backslash escapes.
 */
export class TclList {
  public static parse(_text: string): string[] {
    const out: string[] = [];
    const s = _text;
    let i = 0;
    const n = s.length;
    const isSpace = (c: string) =>
      c === ' ' ||
      c === '\t' ||
      c === '\n' ||
      c === '\r' ||
      c === '\f' ||
      c === '\v';

    while (i < n) {
      while (i < n && isSpace(s[i])) {
        i++;
      }
      if (i >= n) {
        break;
      }
      const c = s[i];
      if (c === '{') {
        let depth = 1;
        let j = i + 1;
        while (j < n && depth > 0) {
          const cj = s[j];
          if (cj === '\\') {
            j += 2;
            continue;
          }
          if (cj === '{') {
            depth++;
          } else if (cj === '}') {
            depth--;
          }
          j++;
        }
        out.push(s.substring(i + 1, j - 1));
        i = j;
      } else if (c === '"') {
        let j = i + 1;
        let word = '';
        while (j < n && s[j] !== '"') {
          if (s[j] === '\\' && j + 1 < n) {
            word += TclList.unescape(s[j + 1]);
            j += 2;
          } else {
            word += s[j];
            j++;
          }
        }
        out.push(word);
        i = j + 1;
      } else {
        let word = '';
        while (i < n && !isSpace(s[i])) {
          if (s[i] === '\\' && i + 1 < n) {
            word += TclList.unescape(s[i + 1]);
            i += 2;
          } else {
            word += s[i];
            i++;
          }
        }
        out.push(word);
      }
    }
    return out;
  }

  public static toDict(_text: string): Record<string, string> {
    const items = TclList.parse(_text);
    const dict: Record<string, string> = {};
    for (let i = 0; i + 1 < items.length; i += 2) {
      dict[items[i]] = items[i + 1];
    }
    return dict;
  }

  private static unescape(_c: string): string {
    switch (_c) {
      case 'n':
        return '\n';
      case 't':
        return '\t';
      case 'r':
        return '\r';
      default:
        return _c;
    }
  }
}
