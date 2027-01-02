/* eslint-disable max-len */
/**
 * Decent profiles that come with Beanconqueror: the profiles Decent
 * Espresso recommends in its profile guide (https://decentespresso.com/profile_guide)
 * – Adaptive, Extractamundo Dos, Rao Allongé, Rao's Blooming Espresso, the
 * Londinium (LRv3), the flow profile for milky drinks and Gentle and sweet –
 * plus D-Flow / default (built from Beanconqueror's own D-Flow
 * re-implementation, dFlow.ts).
 *
 * Every file here is the unmodified profile from Decent Espresso's de1app
 * repository (de1plus/profiles), licensed under the GNU General Public
 * License v3.0 – the same licence as Beanconqueror:
 * https://github.com/decentespresso/de1app
 * Design credits are given per profile (`credit`). See
 * docs/decent-profiles.md ("Credits and licences").
 */
export interface IBuiltInDecentProfile {
  /** stable id, stored on the graph so it is added only once */
  id: string;
  /** who designed the profile */
  credit: string;
  /** translation key: what the profile is for, shown in its name */
  forKey: string;
  /** repository the file comes from */
  origin: string;
  /** link to the original file */
  source: string;
  license: 'GPL-3.0';
  /**
   * Stop weight Beanconqueror adds when the profile has none (de1app leaves
   * it to the person); `stopWeightReason` says where the number comes from.
   */
  stopWeight?: number;
  stopWeightReason?: string;
  /**
   * Brew ratio the stop weight is set from (dose × ratio, the dose the
   * brew's own): the de1app files store a fixed weight, for Decent's usual
   * 18 g basket (DECENT_REFERENCE_DOSE). `ratioSource` says where the
   * ratio comes from.
   */
  ratio?: number;
  ratioSource?: string;
  /** the profile file, verbatim (de1app TCL format) */
  tcl: string;
  /**
   * What to tell the person at each step in place of the action worked out
   * from it: `pressure` for a step that builds pressure, `pause` for one
   * with no water (a cleaning profile on an E61: lever up / down).
   */
  says?: { pressure: string; pause: string };
}

/** Built-in profiles of earlier versions, no longer included. */
export const RETIRED_BUILT_IN_DECENT_PROFILE_IDS: string[] = [
  // replaced by D-Flow / chocolate & body, balanced, fruit & clarity
  'dflow-default',
  'aflow-like-dflow',
  'aflow-medium',
  'aflow-dark',
  'aflow-very-dark',
  'gagne-adaptive-espresso',
  'gagne-adaptive-allonge',
  'buckman-straight',
  'buckman-milky',
];

export const BUILT_IN_DECENT_PROFILES: IBuiltInDecentProfile[] = [
  {
    id: 'decent-adaptive-v3',
    ratio: 2,
    ratioSource: "1:2 – the file's 36 g for an 18 g dose",
    credit: 'Decent',
    forKey: 'DECENT_PROFILE.BUILTIN_FOR_ADAPTIVE',
    origin: 'de1app (Decent Espresso)',
    source:
      'https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/best_practice.tcl',
    license: 'GPL-3.0',
    tcl: "advanced_shot {{exit_if 0 flow 8.0 volume 100 max_flow_or_pressure_range 0.6 transition fast popup {} exit_flow_under 0 temperature 93.00 weight 0.0 name Prefill pressure 3.0 pump flow sensor coffee exit_type pressure_over exit_flow_over 1.00 exit_pressure_over 3.00 max_flow_or_pressure 0 seconds 5.00 exit_pressure_under 0} {exit_if 1 flow 8.0 volume 100 max_flow_or_pressure_range 0.6 transition fast popup \"\" exit_flow_under 0 temperature 93.00 weight 0.0 name Fill pressure 3.0 pump flow sensor coffee exit_type pressure_over exit_flow_over 1.00 exit_pressure_over 3.00 max_flow_or_pressure 0 exit_pressure_under 0 seconds 12.00} {exit_if 1 flow 6.8 volume 100 max_flow_or_pressure_range 0.6 transition fast exit_flow_under 3.00 temperature 88.00 name Compressing pressure 3.0 sensor coffee pump pressure exit_type flow_under exit_flow_over 1.00 exit_pressure_over 3.00 max_flow_or_pressure 0 seconds 12.00 exit_pressure_under 0} {exit_if 0 flow 6.8 volume 0 max_flow_or_pressure_range 0.6 transition fast popup {} exit_flow_under 0 temperature 88.00 weight 0 name Dripping pressure 0.1 sensor coffee pump pressure exit_type flow_over exit_flow_over 1.00 exit_pressure_over 1.5 max_flow_or_pressure 0 seconds 6.00 exit_pressure_under 0} {exit_if 1 volume 100 max_flow_or_pressure_range 0.6 transition smooth popup {$weight} exit_flow_under 0 temperature 88.00 weight 0.0 name Pressurize pressure 11.0 pump pressure sensor coffee exit_type pressure_over exit_flow_over 6 exit_pressure_over 7.70 max_flow_or_pressure 3.5 seconds 6.00 exit_pressure_under 0} {exit_if 1 flow 1.5 volume 0 max_flow_or_pressure_range 0.6 transition fast exit_flow_under 0 temperature 88.00 name {Extraction start} pressure 3.0 sensor coffee pump flow exit_type pressure_over exit_flow_over 6 exit_pressure_over 0 max_flow_or_pressure 8.6 exit_pressure_under 0 seconds 0.00} {exit_if 0 flow 3.5 volume 100 max_flow_or_pressure_range 0.6 transition smooth popup {} exit_flow_under 0 temperature 88.00 weight 0.0 name Extraction pressure 3.0 sensor coffee pump flow exit_flow_over 6 exit_pressure_over 11 max_flow_or_pressure 8.6 seconds 60.00 exit_pressure_under 0}}\nespresso_temperature_steps_enabled 1\nauthor Decent\nespresso_hold_time 15\npreinfusion_time 20\nespresso_pressure 6.0\nespresso_decline_time 30\npressure_end 4.0\nespresso_temperature 93.00\nespresso_temperature_0 89.00\nespresso_temperature_1 89.00\nespresso_temperature_2 89.00\nespresso_temperature_3 89.00\nsettings_profile_type settings_2c\nflow_profile_preinfusion 4\nflow_profile_preinfusion_time 5\nflow_profile_hold 2\nflow_profile_hold_time 8\nflow_profile_decline 1.2\nflow_profile_decline_time 17\nflow_profile_minimum_pressure 4\npreinfusion_flow_rate 4\nprofile_notes {This profile aims to unite the best practices in espresso extraction that we have learned so far with the Decent. It unites Brakel's Londonium, Rao's Blooming and Gagné's Adaptive profiles. The flow rate during extraction will automatically adjust itself from the flow rate actually happening during the Pressurize step and then gently increase it from there.  A 15g dose is typical.  Aim for a flow rate around 1.5 ml/s at the Pressurize step. 15g in, 33g out, in 32 seconds is a typical recipe for a medium roast.  Grind fine enough to keep dripping during preinfusion to around 4g. If you have a bluetooth scale, you can keep track of how much dripping into the cup there is before the ramp stage.  4 grams of total dripping, within 1 gram, seems to give the best tasting results. Try adusting your grind and dose to get that amount of dripping, and see if you like how it tastes.}\nfinal_desired_shot_volume 36\nfinal_desired_shot_weight 36\nfinal_desired_shot_weight_advanced 36\ntank_desired_water_temperature 0\nfinal_desired_shot_volume_advanced 36\nprofile_title {Adaptive v3}\nprofile_language en\npreinfusion_stop_pressure 4.0\nprofile_hide 0\nfinal_desired_shot_volume_advanced_count_start 3\nbeverage_type espresso\nmaximum_pressure 0\nmaximum_pressure_range_advanced 0.6\nmaximum_flow_range_advanced 0.6\nmaximum_flow 0\nmaximum_pressure_range_default 0.9\nmaximum_flow_range_default 1.0\nread_only 1\n",
  },
  {
    id: 'joe-d-extractamundo-dos',
    ratio: 2.2,
    ratioSource:
      "1:2.2 – the file's 40 g for 18 g; Decent's profile guide: 1:2.2 to 1:4",
    credit: 'Joe D',
    forKey: 'DECENT_PROFILE.BUILTIN_FOR_EXTRACTAMUNDO',
    origin: 'de1app (Decent Espresso)',
    source:
      'https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/Extractamundo_Dos.tcl',
    license: 'GPL-3.0',
    tcl: "advanced_shot {{exit_if 0 flow 8.0 volume 100 max_flow_or_pressure_range 1.0 transition fast popup {} exit_flow_under 0 temperature 83.5 weight 0.0 name {preinfusion start} pressure 8.0 pump pressure sensor coffee exit_type pressure_over exit_flow_over 6 exit_pressure_over 4.50 max_flow_or_pressure 0 exit_pressure_under 0 seconds 2} {exit_if 1 flow 8.0 volume 100 max_flow_or_pressure_range 1.0 transition fast exit_flow_under 0 temperature 83.5 weight 0.0 name preinfusion pressure 8.0 pump pressure sensor coffee exit_type pressure_over exit_flow_over 6 exit_pressure_over 4.50 max_flow_or_pressure 0 seconds 20.00 exit_pressure_under 0} {exit_if 1 flow 0 volume 100 max_flow_or_pressure_range 1.0 transition fast exit_flow_under 0 temperature 67.5 name {dynamic bloom} pressure 6.0 sensor coffee pump flow exit_type pressure_under exit_flow_over 6 max_flow_or_pressure 0 exit_pressure_over 11 seconds 40.00 exit_pressure_under 2.20} {exit_if 1 flow 2.2 volume 100 max_flow_or_pressure_range 3.0 transition fast exit_flow_under 0 temperature 74.5 name {6 bar} pressure 6.0000000000000036 sensor coffee pump pressure exit_type flow_under exit_flow_over 6 max_flow_or_pressure 1.0 exit_pressure_over 11 seconds 60.00 exit_pressure_under 0}}\nespresso_temperature_steps_enabled 0\nauthor Decent\nespresso_hold_time 15\npreinfusion_time 20\nespresso_pressure 6.0\nespresso_decline_time 30\npressure_end 4.0\nespresso_temperature 83.5\nespresso_temperature_0 83.5\nespresso_temperature_1 83.5\nespresso_temperature_2 83.5\nespresso_temperature_3 83.5\nsettings_profile_type settings_2c\nflow_profile_preinfusion 4\nflow_profile_preinfusion_time 5\nflow_profile_hold 2\nflow_profile_hold_time 8\nflow_profile_decline 1.2\nflow_profile_decline_time 17\nflow_profile_minimum_pressure 4\npreinfusion_flow_rate 4\nprofile_notes {Dynamic bloom into pressure extraction. Based on the 'easy blooming' profile structure from Luca and Stephane and modified to primarily target high extraction grinders at high flow rates, typically ending around 2.5-4ml/s. Dial with ratio once grind is giving an ending flowrate in the range. Includes a significant temperature drop that reduces harshness (although the actual temperature drop is much less than programmed). Improves upon TurboBloom by using a flow-based pressure drop instead of a programmed pressure drop. By Joe D.}\nfinal_desired_shot_volume 0\nfinal_desired_shot_weight 0\nfinal_desired_shot_weight_advanced 40.0\ntank_desired_water_temperature 0\nfinal_desired_shot_volume_advanced 0\nprofile_title {Extractamundo Dos!}\nprofile_language en\npreinfusion_stop_pressure 4.0\nprofile_hide 0\nfinal_desired_shot_volume_advanced_count_start 2\nbeverage_type espresso\nmaximum_pressure 0\nmaximum_pressure_range_advanced 1.0\nmaximum_flow_range_advanced 3.0\nmaximum_flow 0\nmaximum_pressure_range_default 0.9\nmaximum_flow_range_default 1.0\nread_only 1",
  },
  {
    id: 'rao-allonge',
    ratio: 5,
    ratioSource:
      "1:5 – the profile's notes and Decent's profile guide (the file's 135 g is a cap)",
    credit: 'Scott Rao',
    forKey: 'DECENT_PROFILE.BUILTIN_FOR_ALLONGE',
    origin: 'de1app (Decent Espresso)',
    source:
      'https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/rao_allonge.tcl',
    license: 'GPL-3.0',
    tcl: 'advanced_shot {{exit_if 0 flow 4.50 volume 500 max_flow_or_pressure_range 0.6 transition fast popup {} exit_flow_under 0 temperature 92.00 weight 0.0 pressure 0 name {hold at 4.5 ml/s} pump flow sensor coffee exit_flow_over 6 exit_pressure_over 11 max_flow_or_pressure 8.6 seconds 2 exit_pressure_under 0} {exit_if 0 flow 4.50 volume 500 max_flow_or_pressure_range 0.6 transition fast exit_flow_under 0 temperature 92.00 pressure 0 name {hold at 4.5 ml/s} sensor coffee pump flow exit_flow_over 6 max_flow_or_pressure 8.6 exit_pressure_over 11 seconds 60.00 exit_pressure_under 0}}\nauthor Decent\nread_only 1\nespresso_hold_time 10\npreinfusion_time 20\nespresso_pressure 8.6\nespresso_decline_time 18\npressure_end 6.0\nespresso_temperature 92.00\nespresso_temperature_0 92.00\nespresso_temperature_1 92.00\nespresso_temperature_2 92.00\nespresso_temperature_3 92.00\nsettings_profile_type settings_2c\nflow_profile_preinfusion 4\nflow_profile_preinfusion_time 5\nflow_profile_hold 4.5\nflow_profile_hold_time 8\nflow_profile_decline 3.5\nflow_profile_decline_time 17\nflow_profile_minimum_pressure 4\npreinfusion_flow_rate 4.5\nprofile_notes {An amazing long espresso for light roasts, this is the biggest fruit bomb of any brewing method we know.  5:1 ratio, 35-40 seconds, coarse espresso grind. If close to the right pressure, make 0.5g dose adjustments to get to an 8-9 bar peak. The very high flow rate means small grind adjustments cause big pressure changes. An advanced technique, allongé averages 24% extraction.}\nfinal_desired_shot_volume 100\nfinal_desired_shot_weight 32\nfinal_desired_shot_weight_advanced 135\ntank_desired_water_temperature 0\nfinal_desired_shot_volume_advanced 180\nprofile_title {Rao Allongé}\nprofile_language en\npreinfusion_stop_pressure 4\nprofile_hide 0\nfinal_desired_shot_volume_advanced_count_start 0\nbeverage_type espresso\nmaximum_pressure 0\nmaximum_pressure_range_advanced 0.6\nmaximum_flow_range_advanced 0.6\nmaximum_flow 0\nmaximum_pressure_range_default 0.9\nmaximum_flow_range_default 1.0\n\n',
  },
  {
    id: 'rao-blooming-espresso',
    ratio: 3,
    ratioSource:
      "1:3 – Rao's ratio for blooming espresso (the file's 60 g: 1:3.3 for 18 g)",
    credit: 'Scott Rao',
    forKey: 'DECENT_PROFILE.BUILTIN_FOR_BLOOMING',
    origin: 'de1app (Decent Espresso)',
    source:
      'https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/Blooming%20espresso.tcl',
    license: 'GPL-3.0',
    tcl: 'advanced_shot {{exit_if 0 flow 4 volume 500 max_flow_or_pressure_range 0.6 transition fast popup {} exit_flow_under 0 temperature 97.5 weight 0.0 name {preinfusion start} pressure 1 sensor coffee pump flow exit_type pressure_over exit_flow_over 6 exit_pressure_over 4.00 max_flow_or_pressure 0 exit_pressure_under 0 seconds 2} {exit_if 1 flow 4 volume 500 transition fast exit_flow_under 0 temperature 97.5 name preinfusion pressure 1 sensor coffee pump flow exit_type pressure_over exit_flow_over 6 exit_pressure_over 4.00 seconds 23.00 exit_pressure_under 0} {exit_if 0 flow 0 volume 500 transition fast exit_flow_under 0 temperature 90.0 name pause pressure 6.0 sensor coffee pump flow exit_flow_over 6 exit_pressure_over 11 exit_pressure_under 0 seconds 30.0} {exit_if 0 flow 2.2 volume 500 transition smooth exit_flow_under 0 temperature 92.0 name {ramp} popup {$weight} pressure 4.0 sensor coffee pump flow exit_flow_over 6 exit_pressure_over 11 exit_pressure_under 0 seconds 5.0} {exit_if 0 flow 2.2 volume 500 max_flow_or_pressure_range 0.6 transition fast exit_flow_under 0 temperature 92.0 name {flat flow} pressure 4.0 sensor coffee pump flow exit_flow_over 6 exit_pressure_over 11 max_flow_or_pressure 8.6 seconds 20.0 exit_pressure_under 0} {exit_if 0 flow 0.0 volume 500 transition fast exit_flow_under 0 temperature 98.0 name {reset temperature} pressure 4.0 sensor coffee pump flow exit_flow_over 6 exit_pressure_over 11 seconds 1.0 exit_pressure_under 0}}\nauthor Decent\nespresso_hold_time 15\npreinfusion_time 20\nespresso_pressure 6.0\nespresso_decline_time 30\npressure_end 4.0\nespresso_temperature 97.5\nespresso_temperature_0 97.5\nespresso_temperature_1 97.5\nespresso_temperature_2 97.5\nespresso_temperature_3 97.5\nsettings_profile_type settings_2c\nflow_profile_preinfusion 4\nflow_profile_preinfusion_time 5\nflow_profile_hold 2\nflow_profile_hold_time 8\nflow_profile_decline 1.2\nflow_profile_decline_time 17\nflow_profile_minimum_pressure 4\npreinfusion_flow_rate 4\nprofile_notes {This technique causes a furor when Rao first published it.  His extraction of 24% is 2% higher than what is usually attainable with only the very best grinders, yet Rao did it with an inexpensive home grinder.  This technique is especially appropriate for lightly roasted, complex and expensive coffee beans.  If you have a bluetooth scale, you can keep track of how much dripping into the cup there is before the ramp stage.  8 grams of total dripping, within 2 grams, seems to give the best tasting results. Try adusting your grind and dose to get that amount of dripping, and see if you like how it tastes.}\nfinal_desired_shot_volume 42\nfinal_desired_shot_weight 42\nfinal_desired_shot_weight_advanced 60\ntank_desired_water_temperature 0\nfinal_desired_shot_volume_advanced 0\nprofile_title {Blooming Espresso}\nprofile_language en\npreinfusion_stop_pressure 4.0\nprofile_hide 0\nfinal_desired_shot_volume_advanced_count_start 2\nbeverage_type espresso\nmaximum_pressure 0\nmaximum_pressure_range_advanced 0.6\nmaximum_flow_range_advanced 0.6\nmaximum_flow 0\nmaximum_pressure_range_default 0.9\nmaximum_flow_range_default 1.0\nread_only 1',
  },
  {
    id: 'damian-lrv3',
    ratio: 2,
    ratioSource: "1:2 – the file's 36 g for an 18 g dose",
    credit: 'Damian Brakel',
    forKey: 'DECENT_PROFILE.BUILTIN_FOR_LONDINIUM',
    origin: 'de1app (Decent Espresso)',
    source:
      'https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/Damian%27s%20LRv3.tcl',
    license: 'GPL-3.0',
    tcl: "advanced_shot {{exit_if 0 flow 8 volume 100 max_flow_or_pressure_range 0.6 transition fast popup {} exit_flow_under 0 temperature 90.00 weight 0.0 name {Fill start} pressure 2.00 sensor coffee pump pressure exit_type pressure_over exit_flow_over 6 exit_pressure_over 1.5 max_flow_or_pressure 0 seconds 2 exit_pressure_under 0} {exit_if 1 flow 8 volume 100 transition fast exit_flow_under 0 temperature 90.00 name Fill pressure 2.00 sensor coffee pump pressure exit_type pressure_over exit_flow_over 6 exit_pressure_over 1.5 exit_pressure_under 0 seconds 25.00} {exit_if 0 flow 8 volume 100 transition fast exit_flow_under 0 temperature 89.50 name Infuse pressure 3.0 sensor coffee pump pressure exit_type pressure_over exit_flow_over 6 exit_pressure_over 3.0 exit_pressure_under 0 seconds 12.0} {exit_if 0 volume 100 transition fast exit_flow_under 0 temperature 89.00 name {Pressure Up} pressure 9.0 sensor coffee pump pressure exit_flow_over 6 exit_pressure_over 11 exit_pressure_under 0 seconds 4.00} {exit_if 1 volume 100 transition fast exit_flow_under 0 temperature 89.00 name {9 Bar Hold} pressure 9.0 sensor coffee pump pressure exit_type flow_over exit_flow_over 1.90 exit_pressure_over 11 exit_pressure_under 0 seconds 30.00} {exit_if 1 volume 100 transition smooth exit_flow_under 0 temperature 89.00 name {Pressure Decline} pressure 5.50 sensor coffee pump pressure exit_type flow_over exit_flow_over 2.80 exit_pressure_over 11 exit_pressure_under 0 seconds 35.00} {exit_if 1 volume 100 transition fast exit_flow_under 0 temperature 89.00 name {5 Bar Hold} pressure 5.50 sensor coffee pump pressure exit_type flow_over exit_flow_over 2.80 exit_pressure_over 11 exit_pressure_under 0 seconds 127} {exit_if 0 flow 2.20 volume 100 transition fast exit_flow_under 0 temperature 89.00 name {Flow Limit} pressure 3.0 sensor coffee pump flow exit_flow_over 6 exit_pressure_over 11 exit_pressure_under 0 seconds 127}}\nauthor Decent\nbeverage_type espresso\nespresso_decline_time 30\nespresso_hold_time 15\nespresso_pressure 6.0\nespresso_temperature 90.00\nespresso_temperature_0 90.00\nespresso_temperature_1 90.00\nespresso_temperature_2 90.00\nespresso_temperature_3 90.00\nfinal_desired_shot_volume 95\nfinal_desired_shot_volume_advanced 0\nfinal_desired_shot_volume_advanced_count_start 2\nfinal_desired_shot_weight 42\nfinal_desired_shot_weight_advanced 36.0\nflow_profile_decline 1.2\nflow_profile_decline_time 17\nflow_profile_hold 2\nflow_profile_hold_time 8\nflow_profile_minimum_pressure 4\nflow_profile_preinfusion 4\nflow_profile_preinfusion_time 5\nmaximum_flow 0\nmaximum_flow_range_advanced 0.6\nmaximum_flow_range_default 1.0\nmaximum_pressure 0\nmaximum_pressure_range_advanced 0.6\nmaximum_pressure_range_default 0.9\npreinfusion_flow_rate 4\npreinfusion_stop_pressure 4.0\npreinfusion_time 20\npressure_end 4.0\nprofile_hide 1\nprofile_language en\nprofile_notes {This profile simulates a Londinium R machines extraction style. This is an advanced profile with some added steps to assist with less than ideal puck prep. Christee-Lee described it as like having a milkshake with extra syrup. Great body and flavour range. 3rd edition. By Damian Brakel}\nprofile_title {Damian's LRv3}\nread_only 1\nsettings_profile_type settings_2c\ntank_desired_water_temperature 0\n\n",
  },
  {
    id: 'decent-milky-flow',
    ratio: 2,
    ratioSource: "1:2 – the file's 36 g for an 18 g dose",
    credit: 'John Buckman',
    forKey: 'DECENT_PROFILE.BUILTIN_FOR_MILKY',
    origin: 'de1app (Decent Espresso)',
    source:
      'https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/Flow%20profile%20for%20milky%20drinks.tcl',
    license: 'GPL-3.0',
    tcl: 'advanced_shot {{exit_if 1 flow 6.0 volume 100 transition fast exit_flow_under 4.0 temperature 84.0 name preinfusion pressure 1 sensor coffee pump flow exit_type pressure_over exit_flow_over 6 exit_pressure_over 3.0 seconds 10.0 exit_pressure_under 0} {exit_if 0 volume 100 transition fast exit_flow_under 0 temperature 81.0 name {rise and hold} pressure 7.5 sensor coffee pump pressure exit_flow_over 6 exit_pressure_over 11 seconds 8.0 exit_pressure_under 0} {exit_if 0 volume 100 transition smooth exit_flow_under 0 temperature 78.0 name decline pressure 3.0 sensor coffee pump pressure exit_flow_over 6 exit_pressure_over 11 seconds 30.0 exit_pressure_under 0}}\nauthor Decent\nbeverage_type espresso\nespresso_decline_time 0\nespresso_hold_time 30\nespresso_pressure 8.6\nespresso_temperature 88.0\nespresso_temperature_0 88.0\nespresso_temperature_1 88.0\nespresso_temperature_2 88.0\nespresso_temperature_3 88.0\nespresso_temperature_steps_enabled 1\nfinal_desired_shot_volume 36\nfinal_desired_shot_volume_advanced 0\nfinal_desired_shot_volume_advanced_count_start 0\nfinal_desired_shot_weight 36\nfinal_desired_shot_weight_advanced 42\nflow_profile_decline 1\nflow_profile_decline_time 23\nflow_profile_hold 1.2\nflow_profile_hold_time 0\nflow_profile_minimum_pressure 6\nflow_profile_preinfusion 4.2\nflow_profile_preinfusion_time 6\nmaximum_flow 0\nmaximum_flow_range_advanced 0.6\nmaximum_flow_range_default 1.0\nmaximum_pressure 8.6\nmaximum_pressure_range_advanced 0.6\nmaximum_pressure_range_default 0.9\npreinfusion_flow_rate 8.0\npreinfusion_stop_pressure 5.0\npreinfusion_time 20\npressure_end 4.0\nprofile_hide 1\nprofile_language en\nprofile_notes {John Buckman, the founder of Decent Espresso, finds that this flow profile produces the best espresso shots for milky drinks in the widest variety of circumstances. It is especially tolerant of not-yet-very-good barista technique.}\nprofile_title {Flow profile for milky drinks}\nread_only 1\nsettings_profile_type settings_2b\ntank_desired_water_temperature 0\n\n',
  },
  {
    id: 'decent-gentle-sweet',
    ratio: 2,
    ratioSource:
      "1:2 – the file's 36 g for an 18 g dose. Decent's profile guide: about 35 s at 1:2 for a mellower shot; for a brighter one, under 20 s at 1:2, or 1:3",
    credit: 'Decent',
    forKey: 'DECENT_PROFILE.BUILTIN_FOR_GENTLE',
    origin: 'de1app (Decent Espresso)',
    source:
      'https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/Gentle%20and%20sweet.tcl',
    license: 'GPL-3.0',
    tcl: 'advanced_shot {}\nespresso_temperature_steps_enabled 1\nauthor Decent\nread_only 1\nespresso_hold_time 16\npreinfusion_time 20\nespresso_pressure 6.0\nespresso_decline_time 30\npressure_end 4.0\nespresso_temperature 88.0\nespresso_temperature_0 88.0\nespresso_temperature_1 88.0\nespresso_temperature_2 88.0\nespresso_temperature_3 88.0\nsettings_profile_type settings_2a\nflow_profile_preinfusion 4\nflow_profile_preinfusion_time 5\nflow_profile_hold 2\nflow_profile_hold_time 8\nflow_profile_decline 1.2\nflow_profile_decline_time 17\nflow_profile_minimum_pressure 4\npreinfusion_flow_rate 8.0\nprofile_notes {This is a very easy espresso to successfully make and is suggested if you are having difficulty making good drinks.  The pressure rises to only 6 bar and then slowly descends to 4 bar.  The resulting espresso should be free of channeling, have low acidity and quite pleasant to drink straight or with milk.}\nfinal_desired_shot_volume 36\nfinal_desired_shot_weight 36\nfinal_desired_shot_weight_advanced 135\ntank_desired_water_temperature 0\nfinal_desired_shot_volume_advanced 135\nprofile_title {Gentle and sweet}\nprofile_language en\npreinfusion_stop_pressure 4.0\nprofile_hide 0\nfinal_desired_shot_volume_advanced_count_start 0\nbeverage_type espresso\nmaximum_pressure 0\nmaximum_pressure_range_advanced 0.6\nmaximum_flow_range_advanced 0.6\nmaximum_flow 4.0\nmaximum_pressure_range_default 0.9\nmaximum_flow_range_default 1.0\n\n',
  },
];

/**
 * Not coffee: kept apart from the coffee profiles (no dial-in, no stop
 * weight), listed after them.
 */
export const BUILT_IN_DECENT_CLEANING: IBuiltInDecentProfile[] = [
  {
    id: 'decent-cleaning-flush-x5',
    credit: 'Decent',
    forKey: 'DECENT_PROFILE.BUILTIN_FOR_CLEANING',
    origin: 'de1app (Decent Espresso)',
    source:
      'https://github.com/decentespresso/de1app/blob/main/de1plus/profiles/Cleaning_forward_flush_x5.tcl',
    license: 'GPL-3.0',
    // the E61 way: pump on builds pressure on the blind basket, pump off
    // (the lever down) flushes it back through the group
    says: {
      pressure: 'Paddle fully open, lift the lever',
      pause: 'Lower the lever (the group flushes)',
    },
    tcl: 'advanced_shot {{exit_if 0 flow 4.00 volume 500 max_flow_or_pressure_range 0.6 transition fast popup {} exit_flow_under 0 temperature 85.00 weight 0.0 name {Pressure rise 1 start} pressure 9.999999999999993 pump pressure sensor coffee exit_type pressure_over exit_flow_over 6 exit_pressure_over 0 max_flow_or_pressure 0.0 exit_pressure_under 0 seconds 2} {exit_if 0 flow 4.00 volume 500 max_flow_or_pressure_range 0.6 transition fast popup {} exit_flow_under 0 temperature 85.00 weight 0.0 name {Pressure rise 1} pressure 9.999999999999993 pump pressure sensor coffee exit_type pressure_over exit_flow_over 6 exit_pressure_over 0 max_flow_or_pressure 0.0 seconds 18.00 exit_pressure_under 0} {exit_if 0 flow 6.50 volume 500 max_flow_or_pressure_range 0.6 transition fast exit_flow_under 0 temperature 85.00 name {Pause 1} pressure 0 sensor coffee pump pressure exit_type pressure_over exit_flow_over 6 exit_pressure_over 7.00 max_flow_or_pressure 0.0 seconds 15.00 exit_pressure_under 0} {exit_if 0 flow 6.50 volume 500 max_flow_or_pressure_range 0.6 transition fast exit_flow_under 0 temperature 85.00 name {Pressure rise 2} pressure 9.999999999999993 sensor coffee pump pressure exit_type pressure_over exit_flow_over 6 exit_pressure_over 7.00 max_flow_or_pressure 0.0 seconds 15.00 exit_pressure_under 0} {exit_if 0 flow 6.50 volume 500 max_flow_or_pressure_range 0.6 transition fast exit_flow_under 0 temperature 85.00 name {Pause 2} pressure -3.885780586188048e-16 sensor coffee pump pressure exit_type pressure_over exit_flow_over 6 exit_pressure_over 7.00 max_flow_or_pressure 0 seconds 15.00 exit_pressure_under 0} {exit_if 0 flow 6.50 volume 500 max_flow_or_pressure_range 0.6 transition fast exit_flow_under 0 temperature 85.00 name {Pressure rise 3} pressure 9.999999999999993 sensor coffee pump pressure exit_type pressure_over exit_flow_over 6 exit_pressure_over 7.00 max_flow_or_pressure 0 seconds 15.00 exit_pressure_under 0} {exit_if 0 flow 6.50 volume 500 max_flow_or_pressure_range 0.6 transition fast exit_flow_under 0 temperature 85.00 name {Pause 3} pressure -5.717648576819556e-15 sensor coffee pump pressure exit_type pressure_over exit_flow_over 6 exit_pressure_over 7.00 max_flow_or_pressure 0 seconds 15.00 exit_pressure_under 0} {exit_if 0 flow 6.50 volume 500 max_flow_or_pressure_range 0.6 transition fast exit_flow_under 0 temperature 85.00 name {Pressure rise 4} pressure 9.999999999999993 sensor coffee pump pressure exit_type pressure_over exit_flow_over 6 exit_pressure_over 7.00 max_flow_or_pressure 0 seconds 15.00 exit_pressure_under 0} {exit_if 0 flow 6.50 volume 500 max_flow_or_pressure_range 0.6 transition fast exit_flow_under 0 temperature 85.00 name {Pause 4} pressure -5.717648576819556e-15 sensor coffee pump pressure exit_type pressure_over exit_flow_over 6 exit_pressure_over 7.00 max_flow_or_pressure 0 seconds 15.00 exit_pressure_under 0} {exit_if 0 flow 6.50 volume 500 max_flow_or_pressure_range 0.6 transition fast exit_flow_under 0 temperature 85.00 name {Pressure rise 5} pressure 9.999999999999993 sensor coffee pump pressure exit_type pressure_over exit_flow_over 6 exit_pressure_over 7.00 max_flow_or_pressure 0 seconds 15.00 exit_pressure_under 0}}\nauthor Decent\nbeverage_type cleaning\nespresso_decline_time 30\nespresso_hold_time 10\nespresso_pressure 8.4\nespresso_temperature 85.0\nespresso_temperature_0 85.0\nespresso_temperature_1 85.0\nespresso_temperature_2 85.0\nespresso_temperature_3 85.0\nespresso_temperature_steps_enabled 0\nfinal_desired_shot_volume 0.0\nfinal_desired_shot_volume_advanced 0\nfinal_desired_shot_volume_advanced_count_start 2\nfinal_desired_shot_weight 0.0\nfinal_desired_shot_weight_advanced 0.0\nflow_profile_decline 1.0\nflow_profile_decline_time 23\nflow_profile_hold 4.0\nflow_profile_hold_time 2\nflow_profile_minimum_pressure 6\nflow_profile_preinfusion 4.2\nflow_profile_preinfusion_time 6\nmaximum_flow 0\nmaximum_flow_range_advanced 0.6\nmaximum_flow_range_default 1.0\nmaximum_pressure 0\nmaximum_pressure_range_advanced 0.6\nmaximum_pressure_range_default 0.9\npreinfusion_flow_rate 3.5\npreinfusion_stop_pressure 4.0\npreinfusion_time 20\npressure_end 6.0\nprofile_hide 1\nprofile_language en\nprofile_notes {A convenient way to 5 times flush and clean your group head.  (1) Put a blind basket in your portafilter  (2) Put 3g (1/2 teaspoon) of espresso machine detergent in the blind basket  (3) Run this profile  (4) When it is done, remove the portafilter off Flush the DE1 until the water goes clear  (5) Put the portafilter back without detergent and run this profile again  (6) Finally, run FLUSH for 20 seconds.}\nprofile_title {Cleaning/Forward Flush x5}\nread_only 1\nsettings_profile_type settings_2c\ntank_desired_water_temperature 0\n\n',
  },
];

/** The dose (g) de1app's stop weights are for: Decent's usual 18 g basket. */
export const DECENT_REFERENCE_DOSE = 18;
