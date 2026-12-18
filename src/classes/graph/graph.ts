import { IGraph } from '../../interfaces/graph/iGraph';
import { IDecentProfile } from '../decent/decentProfile';
import { IDecentLearnedModel } from '../decent/decentShotModel';
import { Config } from '../objectConfig/objectConfig';

export class Graph implements IGraph {
  public name: string;
  public note: string;
  public flow_profile: string;
  public config: Config;
  public finished: boolean;
  public decent_profile?: IDecentProfile;
  public decent_learned_model?: IDecentLearnedModel;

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
