import {
  Component,
  ElementRef,
  HostListener,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
  ViewChild,
} from '@angular/core';

import { Platform } from '@ionic/angular/standalone';

import { HistoryListingEntry } from '@meticulous-home/espresso-api/dist/types';
import { TranslateService } from '@ngx-translate/core';

import { BrewFlow } from '../../classes/brew/brewFlow';
import {
  applyDecentChartAxes,
  applyDecentChartLayout,
  decentAxisTops,
} from '../../classes/decent/decentChartLayout';
import {
  IDecentMachineSettings,
  normaliseDecentMachine,
} from '../../classes/decent/decentMachine';
import { IDecentProfile } from '../../classes/decent/decentProfile';
import { DecentProfileLiveSession } from '../../classes/decent/decentProfileLiveSession';
import { MeticulousDevice } from '../../classes/preparationDevice/meticulous/meticulousDevice';
import { Settings } from '../../classes/settings/settings';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { GraphHelperService } from '../../services/graphHelper/graph-helper.service';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UIHelper } from '../../services/uiHelper';

declare var Plotly;
@Component({
  selector: 'graph-display-card',
  templateUrl: './graph-display-card.component.html',
  styleUrls: ['./graph-display-card.component.scss'],
  imports: [],
})
export class GraphDisplayCardComponent implements OnInit, OnChanges, OnDestroy {
  private readonly uiHelper = inject(UIHelper);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly platform = inject(Platform);
  private readonly graphHelper = inject(GraphHelperService);
  private readonly translate = inject(TranslateService);

  @Input() public flowProfileData: any;
  @Input() public flowProfilePath: any;

  @Input() public meticulousHistoryData: HistoryListingEntry;
  @Input() public meticulousDevice: MeticulousDevice;
  @Input() public gaggiuinoHistoryData: BrewFlow;
  @Input() public gaggimateHistoryData: BrewFlow;

  @Input() public chartWidth: number;
  @Input() public chartHeight: number;
  /** a brew that followed a Decent profile: no per-second smoothed flow */
  @Input() public hideCalculatedFlow: boolean = false;

  @Input() public staticChart: boolean = false;

  /**
   * A Decent profile: drawn as its simulated (idealised) shot with the shared
   * Decent chart, like while brewing, instead of from a flow profile.
   */
  @Input() public decentProfile: IDecentProfile;
  /** Machine to simulate the profile on (defaults to a hand-operated one). */
  @Input() public decentMachine: Partial<IDecentMachineSettings>;

  public flow_profile_raw: BrewFlow = new BrewFlow();

  public settings: Settings;

  public traces: any = {};

  @ViewChild('canvaContainer', { read: ElementRef, static: true })
  public canvaContainer: ElementRef;
  @ViewChild('profileDiv', { read: ElementRef, static: true })
  public profileDiv: ElementRef;

  public async ngOnInit() {
    if (this.decentProfile?.steps?.length) {
      setTimeout(() => {
        this.initializeFlowChart();
      }, 50);
      return;
    }
    if (this.flowProfilePath) {
      await this.readFlowProfile();
    } else if (this.flowProfileData) {
      this.flow_profile_raw = this.uiHelper.cloneData(this.flowProfileData);
    } else if (this.meticulousHistoryData) {
      await this.ensureMeticulousShotData();
      this.flow_profile_raw = MeticulousDevice.returnBrewFlowForShotData(
        this.meticulousHistoryData.data,
      );
    } else if (this.gaggiuinoHistoryData) {
      //ebugger;
      this.flow_profile_raw = this
        .gaggiuinoHistoryData as BrewFlow; /**GaggiuinoDevice.returnBrewFlowForShotData(
        this.gaggiuinoHistoryData.data,
      );**/
    } else if (this.gaggimateHistoryData) {
      this.flow_profile_raw = this
        .gaggimateHistoryData as BrewFlow; /**GaggimateDevice.returnBrewFlowForShotData(
       this.gaggimateHistoryData.data,
       );**/
    }
    setTimeout(() => {
      this.initializeFlowChart();
    }, 50);
  }

  public ngOnChanges(changes: SimpleChanges) {
    if (
      changes?.['decentProfile'] &&
      !changes['decentProfile'].firstChange &&
      this.decentProfile?.steps?.length
    ) {
      this.initializeFlowChart();
      return;
    }
    if (
      changes &&
      changes['flowProfileData'] &&
      !changes['flowProfileData'].firstChange &&
      this.flowProfileData
    ) {
      // e.g. Decent/D-Flow profile dials changed -> redraw the preview
      this.flow_profile_raw = this.uiHelper.cloneData(this.flowProfileData);
      this.initializeFlowChart();
    }
    if (
      changes &&
      changes['meticulousHistoryData'] &&
      !changes['meticulousHistoryData'].firstChange
    ) {
      if (this.meticulousHistoryData) {
        this.flow_profile_raw = MeticulousDevice.returnBrewFlowForShotData(
          this.meticulousHistoryData.data,
        );
        this.initializeFlowChart();
      }
    }
  }

  /**
   * History listing entries are loaded without their shot data for
   * performance. When a card is actually rendered we lazily fetch the detail
   * for its own entry and cache it back onto the entry (mutating in place, so
   * the owning list keeps a stable object reference and the virtual scroll is
   * not reset).
   */
  private async ensureMeticulousShotData() {
    if (
      !this.meticulousHistoryData ||
      this.meticulousHistoryData.data ||
      !this.meticulousDevice
    ) {
      return;
    }
    try {
      const details = await this.meticulousDevice.getHistoryEntryDetails(
        this.meticulousHistoryData.id,
      );
      if (details?.data) {
        (this.meticulousHistoryData as any).data = details.data;
      }
    } catch {
      // ignore - an empty graph will be rendered
    }
  }

  @HostListener('window:resize')
  @HostListener('window:orientationchange')
  public onOrientationChange() {
    setTimeout(() => {
      this.initializeFlowChart();
    }, 250);
  }

  private getChartConfig() {
    const config: any = {
      responsive: false,
      scrollZoom: false,
      displayModeBar: false, // this is the line that hides the bar.
    };
    if (this.staticChart) {
      config.staticPlot = true;
    }
    return config;
  }
  private getChartLayout() {
    /* Important - we use scatter instead of scattergl, because we can't have many openGL contexts
     * - https://github.com/plotly/plotly.js/issues/2333 -
     * */

    const ownWidth: number = this.canvaContainer.nativeElement.offsetWidth - 10;
    // the card's own width when it has one (it is laid out); the given
    // width only while it isn't (e.g. a hidden slide) – a resize redraws
    let chartWidth: number = ownWidth;
    if (!(ownWidth > 100) && this.chartWidth > 0) {
      chartWidth = this.chartWidth;
    }
    let chartHeight: number = 150;
    if (this.chartHeight) {
      chartHeight = this.chartHeight;
    }

    const layout = this.graphHelper.getChartLayout(
      this.traces,
      PREPARATION_STYLE_TYPE.FULL_IMMERSION,
      false,
      false,
      true,
      chartWidth,
      chartHeight,
      true,
    );

    return layout;
  }
  public initializeFlowChart(): void {
    this.watchCardWidth();
    setTimeout(() => {
      try {
        Plotly.purge(this.profileDiv.nativeElement);
      } catch (ex) {}

      if (this.decentProfile?.steps?.length) {
        this.drawDecentProfile();
        return;
      }

      this.traces = this.graphHelper.initializeTraces();
      this.traces = this.graphHelper.fillTraces(this.traces, null, true);

      this.graphHelper.fillDataIntoTraces(this.flow_profile_raw, this.traces);

      if (this.hideCalculatedFlow && this.traces.flowPerSecondTrace) {
        this.traces.flowPerSecondTrace.visible = false;
      }
      const chartData = [
        this.traces.weightTrace,
        this.traces.flowPerSecondTrace,
        this.traces.realtimeFlowTrace,
      ];

      const layout = this.getChartLayout();
      this.fitAxesToData(layout);

      chartData.push(this.traces.pressureTrace);
      chartData.push(this.traces.temperatureTrace);
      chartData.push(this.traces.waterDispensedTrace);
      chartData.push(this.traces.waterDispensedFlowSecondTrace);
      chartData.push(this.traces.weightTraceSecond);
      chartData.push(this.traces.realtimeFlowTraceSecond);

      if (this.traces.customTraces) {
        for (const [key, trace] of Object.entries(this.traces.customTraces) as [
          string,
          any,
        ][]) {
          if (trace) {
            chartData.push(trace);
          }
        }
      }

      Plotly.newPlot(
        this.profileDiv.nativeElement,
        chartData,
        layout,
        this.getChartConfig(),
      );
      this.profileDiv.nativeElement.removeAllListeners();
      this.profileDiv.nativeElement.removeAllListeners('plotly_click');
    }, 100);
  }

  /**
   * A saved shot reads like the live chart: the same axes (pressure on the
   * left from 0 to at least 10 bar, flow on the right to at least 4 g/s,
   * weight without ticks), fitted to what the shot reached.
   */
  private fitAxesToData(_layout: any) {
    const top = (...traces: any[]) => {
      let m = 0;
      for (const tr of traces) {
        if (!tr || tr.visible === false) continue;
        for (const v of tr.y ?? []) {
          if (typeof v === 'number' && Number.isFinite(v) && v > m) m = v;
        }
      }
      return m;
    };
    const t = this.traces;
    const colors = {
      pressure:
        _layout.yaxis4?.tickfont?.color ||
        t.pressureTrace?.line?.color ||
        '#05C793',
      flow:
        _layout.yaxis2?.tickfont?.color ||
        t.realtimeFlowTrace?.line?.color ||
        '#7F97A2',
      weight:
        _layout.yaxis?.tickfont?.color ||
        t.weightTrace?.line?.color ||
        '#cdc2ac',
    };
    // the lines in the live chart's colours, matching their axes
    const paint = (_trace: any, _color: string, _fill = false) => {
      if (!_trace) return;
      _trace.line = { ...(_trace.line || {}), color: _color };
      if (_fill) {
        _trace.fill = 'tozeroy';
        _trace.fillcolor = 'rgba(127,151,162,0.12)';
      }
    };
    paint(t.weightTrace, colors.weight);
    paint(t.flowPerSecondTrace, colors.flow);
    paint(t.realtimeFlowTrace, colors.flow, true);
    paint(t.pressureTrace, colors.pressure);
    applyDecentChartAxes(
      _layout,
      decentAxisTops({
        pressure: top(t.pressureTrace),
        flow: top(
          t.flowPerSecondTrace,
          t.realtimeFlowTrace,
          t.realtimeFlowTraceSecond,
        ),
        weight: top(t.weightTrace, t.weightTraceSecond),
      }),
      colors,
      { compact: true },
    );
  }

  /** The profile's simulated shot, drawn exactly like the live chart. */
  private drawDecentProfile() {
    const session = new DecentProfileLiveSession(this.decentProfile, {
      machine: normaliseDecentMachine(this.decentMachine),
      getElapsedSeconds: () => 0,
      showLabels: false,
    });
    try {
      this.traces = this.graphHelper.initializeTraces();
      this.traces = this.graphHelper.fillTraces(this.traces, null, true);
      const layout = this.getChartLayout();
      applyDecentChartLayout(
        layout,
        session,
        {
          pressure: this.traces.pressureTrace?.line?.color || '#05C793',
          flow:
            layout.yaxis2?.tickfont?.color ||
            this.traces.flowPerSecondTrace?.line?.color ||
            '#7F97A2',
          weight:
            layout.yaxis?.tickfont?.color ||
            this.traces.weightTrace?.line?.color ||
            '#cdc2ac',
        },
        {
          pressureUnit: String(
            this.translate.instant('DECENT_PROFILE.AXIS_PRESSURE'),
          ),
          flowUnit: String(this.translate.instant('DECENT_PROFILE.AXIS_FLOW')),
          stopWeight: (_w: number) =>
            String(
              this.translate.instant('DECENT_PROFILE.AXIS_STOP_WEIGHT', {
                weight: _w,
              }),
            ),
        },
        { compact: true },
      );
      Plotly.newPlot(
        this.profileDiv.nativeElement,
        session.getPlotTraces(),
        layout,
        this.getChartConfig(),
      );
      this.profileDiv.nativeElement.removeAllListeners?.();
      this.profileDiv.nativeElement.removeAllListeners?.('plotly_click');
    } catch (ex) {
      // never let a preview break the page
    } finally {
      session.destroy();
    }
  }

  private async readFlowProfile() {
    if (!this.platform.is('capacitor')) {
      const dummyData = (
        await import('../../assets/BeanconquerorFlowTestDataFourth.json')
      ).default;
      this.flow_profile_raw = dummyData as any;
      return;
    }

    if (this.flowProfilePath === '') {
      return;
    }

    try {
      const jsonParsed = await this.uiFileHelper.readInternalJSONFile(
        this.flowProfilePath,
      );
      this.flow_profile_raw = jsonParsed;
    } catch (ex) {
      // ignore
    }
  }
  public ngOnDestroy() {
    this.cardResize?.disconnect();
    try {
      Plotly.purge(this.profileDiv.nativeElement);
    } catch (ex) {}
  }

  /** Redraws when the card's own width changes (rotation, a slide shown). */
  private cardResize: ResizeObserver = undefined;
  private cardWidth = 0;
  private watchCardWidth() {
    const el = this.canvaContainer?.nativeElement as HTMLElement;
    if (!el || this.cardResize || typeof ResizeObserver === 'undefined') {
      return;
    }
    this.cardWidth = el.offsetWidth;
    this.cardResize = new ResizeObserver(() => {
      const w = el.offsetWidth;
      if (w > 100 && Math.abs(w - this.cardWidth) > 20) {
        this.cardWidth = w;
        this.onOrientationChange();
      }
    });
    this.cardResize.observe(el);
  }
}
