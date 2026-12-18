/**
 * Created by lars on 12/21/2017.
 */
import { IDecentProfile } from '../../classes/decent/decentProfile';
import { IDecentLearnedModel } from '../../classes/decent/decentShotModel';
import { IConfig } from '../objectConfig/iObjectConfig';

export interface IGraph {
  name: string;
  note: string;
  flow_profile: string;
  finished: boolean;
  config: IConfig;
  /** Set when this graph was imported from a Decent (DE1) profile. */
  decent_profile?: IDecentProfile;
  /** Fill time, first-drop time and puck resistance learned from shots with this profile. */
  decent_learned_model?: IDecentLearnedModel;
}
