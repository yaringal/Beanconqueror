import { IGraph } from '../../interfaces/graph/iGraph';
import { DECENT_CALIBRATION_IDS } from '../decent/decentCalibration';
import { IDecentProfile } from '../decent/decentProfile';
import { Config } from '../objectConfig/objectConfig';

/** The calibration runs, in the order they are meant to be run. */
const CALIBRATION_ORDER = [
  DECENT_CALIBRATION_IDS.water,
  DECENT_CALIBRATION_IDS.blind,
  DECENT_CALIBRATION_IDS.puck,
];

export class Graph implements IGraph {
  public name: string;
  public note: string;
  public flow_profile: string;
  public config: Config;

  /** Sort order for graph lists: newest first, then by name (same-second
   *  entries such as the built-ins keep a stable order). */
  public static newestFirst(a: Graph, b: Graph): number {
    // calibration and cleaning runs at the end of the list
    const last = (g: Graph) =>
      ['calibrate', 'cleaning'].includes(g?.decent_profile?.beverage_type)
        ? 1
        : 0;
    const byKind = last(a) - last(b);
    if (byKind) return byKind;
    // calibrations in the order they are run (flow, pressure, the puck),
    // then cleaning
    if (last(a)) {
      const rank = (g: Graph) => {
        const i = CALIBRATION_ORDER.indexOf(g?.decent_profile?.builtin_id);
        if (i >= 0) return i;
        return g?.decent_profile?.beverage_type === 'cleaning'
          ? CALIBRATION_ORDER.length + 1
          : CALIBRATION_ORDER.length;
      };
      const byRank = rank(a) - rank(b);
      if (byRank) return byRank;
    }
    const ta = a?.config?.unix_timestamp ?? 0;
    const tb = b?.config?.unix_timestamp ?? 0;
    return tb - ta || (a?.name ?? '').localeCompare(b?.name ?? '');
  }
  public finished: boolean;
  public decent_profile?: IDecentProfile;

  constructor() {
    this.name = '';
    this.note = '';
    this.flow_profile = '';
    this.config = new Config();
    this.finished = false;
  }

  public initializeByObject(graphObj: IGraph): void {
    Object.assign(this, graphObj);
  }
  public isDecentProfile(): boolean {
    return !!this.decent_profile?.steps?.length;
  }

  public getGraphPath() {
    const savingPath = 'graphs/' + this.config.uuid + '_flow_profile.json';
    return savingPath;
  }
}
