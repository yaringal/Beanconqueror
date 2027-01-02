import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  inject,
  Input,
  OnInit,
  Output,
  ViewChild,
} from '@angular/core';

import {
  IonButton,
  IonCard,
  IonCardContent,
  IonCol,
  IonGrid,
  IonIcon,
  IonRow,
  ModalController,
  Platform,
} from '@ionic/angular/standalone';

import { TranslateService } from '@ngx-translate/core';

import { BrewFlow } from '../../classes/brew/brewFlow';
import { Graph } from '../../classes/graph/graph';
import { Settings } from '../../classes/settings/settings';
import GRAPH_TRACKING from '../../data/tracking/graphTracking';
import { LongPressDirective } from '../../directive/long-press.directive';
import { GRAPH_ACTION } from '../../enums/graph/graphAction';
import { UIAlert } from '../../services/uiAlert';
import { UIAnalytics } from '../../services/uiAnalytics';
import { UIBrewHelper } from '../../services/uiBrewHelper';
import { UIFileHelper } from '../../services/uiFileHelper';
import { UIGraphHelper } from '../../services/uiGraphHelper';
import { UIGraphStorage } from '../../services/uiGraphStorage.service';
import { UIHelper } from '../../services/uiHelper';
import { UISettingsStorage } from '../../services/uiSettingsStorage';
import { UIToast } from '../../services/uiToast';
import {
  ActionsPopoverComponent,
  popoverAction,
  PopoverAction,
} from '../actions-popover/actions-popover.component';
import { GraphDisplayCardComponent } from '../graph-display-card/graph-display-card.component';

declare var Plotly;
@Component({
  selector: 'graph-information-card',
  templateUrl: './graph-information-card.component.html',
  styleUrls: ['./graph-information-card.component.scss'],
  imports: [
    LongPressDirective,
    GraphDisplayCardComponent,
    IonCard,
    IonCardContent,
    IonGrid,
    IonRow,
    IonCol,
    IonButton,
    IonIcon,
  ],
})
export class GraphInformationCardComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly uiAlert = inject(UIAlert);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly platform = inject(Platform);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly translate = inject(TranslateService);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  protected readonly uiBrewHelper = inject(UIBrewHelper);
  private readonly uiHelper = inject(UIHelper);

  @Input() public graph: Graph;
  @Output() public graphAction: EventEmitter<any> = new EventEmitter();

  public settings: Settings;

  public radioSelection: string;

  public async ngOnInit() {
    this.settings = this.uiSettingsStorage.getSettings();
  }

  public async show() {
    await this.detail();
  }

  public async showActions(event): Promise<void> {
    event.stopPropagation();
    event.stopImmediatePropagation();
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.POPOVER_ACTIONS,
    );
    const popover = await ActionsPopoverComponent.create(this.modalController, {
      id: 'graph-popover-actions',
      items: this.buildGraphActions(),
      breakpoints: [0, 0.75, 1],
      initialBreakpoint: 0.75,
    });
    await popover.present();
    const data = await popover.onWillDismiss();
    if (data.role !== undefined) {
      await this.internalAction(data.role as GRAPH_ACTION);
      this.graphAction.emit([data.role as GRAPH_ACTION, this.graph]);
    }
  }

  /**
   * A profile that comes with Beanconqueror: read-only, and it can't be
   * deleted (it is kept up to date with the app instead).
   */
  public get isBuiltIn(): boolean {
    return !!this.graph?.decent_profile?.builtin_id;
  }

  private buildGraphActions(): PopoverAction[] {
    return [
      popoverAction({
        role: GRAPH_ACTION.DETAIL,
        translationKey: 'DETAIL',
        icon: 'beanconqueror-detail',
      }),
      popoverAction({
        role: GRAPH_ACTION.EDIT,
        translationKey: 'EDIT',
        icon: 'beanconqueror-edit',
        visible: !this.isBuiltIn,
      }),
      popoverAction({
        role: GRAPH_ACTION.SHARE,
        translationKey: 'SHARE',
        icon: 'share-social-outline',
      }),
      popoverAction({
        role: GRAPH_ACTION.ARCHIVE,
        translationKey: 'ARCHIVE',
        icon: 'beanconqueror-finished',
        visible: this.graph.finished === false,
      }),
      // back to the current graphs (built-in profiles too: they can't be
      // edited, so this is their only way back)
      popoverAction({
        role: GRAPH_ACTION.UNARCHIVE,
        translationKey: 'GRAPH_UNARCHIVE',
        icon: 'beanconqueror-finished',
        visible: this.graph.finished === true,
      }),
      popoverAction({
        role: GRAPH_ACTION.DELETE,
        translationKey: 'DELETE',
        icon: 'beanconqueror-delete',
        visible: !this.isBuiltIn,
      }),
    ];
  }

  private async internalAction(action: GRAPH_ACTION) {
    switch (action) {
      case GRAPH_ACTION.DETAIL:
        await this.detail();
        break;
      case GRAPH_ACTION.EDIT:
        await this.edit();
        break;
      case GRAPH_ACTION.DELETE:
        await this.delete();
        break;

      case GRAPH_ACTION.ARCHIVE:
        await this.archive();
        break;
      case GRAPH_ACTION.UNARCHIVE:
        await this.unarchive();
        break;
      case GRAPH_ACTION.SHARE:
        await this.share();
        break;
      default:
        break;
    }
  }
  public async archive() {
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.ARCHIVE,
    );
    this.graph.finished = true;
    await this.uiGraphStorage.update(this.graph);
    this.uiToast.showInfoToast('TOAST_GRAPH_ARCHIVED_SUCCESSFULLY');
  }

  public async unarchive() {
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.UNARCHIVE,
    );
    this.graph.finished = false;
    await this.uiGraphStorage.update(this.graph);
    void this.uiToast.showInfoToast('TOAST_GRAPH_UNARCHIVED_SUCCESSFULLY');
  }

  public async share() {
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.SHARE,
    );
    try {
      const flowData: BrewFlow = (await this.uiGraphHelper.readFlowProfile(
        this.graph.flow_profile,
      )) as BrewFlow;
      const exportData = {
        NAME: this.graph.name,
        NOTE: this.graph.note,
        DATA: flowData,
      };
      try {
        await this.uiHelper.exportJSON(
          this.graph.config.uuid + '_export.json',
          JSON.stringify(exportData),
          true,
        );
      } catch (ex) {}
    } catch (ex) {}
  }

  public async longPressEdit(event) {
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (this.isBuiltIn) {
      // read-only: show it instead
      await this.detail();
      return;
    }
    await this.edit();
    this.graphAction.emit([GRAPH_ACTION.EDIT, this.graph]);
  }

  public async edit() {
    await this.uiGraphHelper.editGraph(this.graph);
  }

  public async detail() {
    await this.uiGraphHelper.detailGraph(this.graph);
  }

  public async delete(): Promise<void> {
    const choice = await this.uiAlert.showConfirm(
      'DELETE_GRAPH_QUESTION',
      'SURE_QUESTION',
      true,
    );
    if (choice !== 'YES') {
      return;
    }

    await this.uiAlert.withLoadingSpinner(async () => {
      this.uiAnalytics.trackEvent(
        GRAPH_TRACKING.TITLE,
        GRAPH_TRACKING.ACTIONS.DELETE,
      );
      await this.__delete();
      this.uiToast.showInfoToast('TOAST_GRAPH_DELETED_SUCCESSFULLY');
    });
  }

  private async __delete() {
    if (this.graph.flow_profile) {
      try {
        // Could be after importing that the storage path is given, but the file is not existing.
        await this.uiFileHelper.deleteInternalFile(this.graph.flow_profile);
      } catch (ex) {}
    }
    await this.uiGraphStorage.removeByObject(this.graph);
  }

  /** "Rao Allongé · Scott Rao · light roasts…": the name on top, the rest below */
  public nameMain(_name: string): string {
    return (_name || '').split(' · ')[0];
  }
  public nameRest(_name: string): string {
    return (_name || '').split(' · ').slice(1).join(' · ');
  }
}
