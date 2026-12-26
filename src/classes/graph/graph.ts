import { IGraph } from '../../interfaces/graph/iGraph';
import { IDecentProfile } from '../decent/decentProfile';
import { Config } from '../objectConfig/objectConfig';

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
