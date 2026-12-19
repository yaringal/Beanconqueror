import { Component, inject, Input, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonCard,
  IonCol,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonRow,
  IonTextarea,
  ModalController,
  Platform,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import {
  cloudUploadOutline,
  informationCircleOutline,
  trashOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { BrewFlow } from '../../../../classes/brew/brewFlow';
import { normaliseDecentMachine } from '../../../../classes/decent/decentMachine';
import { IDecentProfile } from '../../../../classes/decent/decentProfile';
import { DecentProfileGraph } from '../../../../classes/decent/decentProfileGraph';
import { DFlow } from '../../../../classes/decent/dFlow';
import { Graph } from '../../../../classes/graph/graph';
import { DecentProfileEditorComponent } from '../../../../components/decent-profile/decent-profile-editor/decent-profile-editor.component';
import { GraphDisplayCardComponent } from '../../../../components/graph-display-card/graph-display-card.component';
import { HeaderDismissButtonComponent } from '../../../../components/header/header-dismiss-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
import GRAPH_TRACKING from '../../../../data/tracking/graphTracking';
import { IGraph } from '../../../../interfaces/graph/iGraph';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIFileHelper } from '../../../../services/uiFileHelper';
import { UIGraphHelper } from '../../../../services/uiGraphHelper';
import { UIGraphStorage } from '../../../../services/uiGraphStorage.service';
import { UIHelper } from '../../../../services/uiHelper';
import { UIToast } from '../../../../services/uiToast';

@Component({
  selector: 'app-graph-edit',
  templateUrl: './graph-edit.component.html',
  styleUrls: ['./graph-edit.component.scss'],
  imports: [
    FormsModule,
    GraphDisplayCardComponent,
    DecentProfileEditorComponent,
    TranslatePipe,
    HeaderComponent,
    HeaderDismissButtonComponent,
    IonHeader,
    IonButton,
    IonIcon,
    IonContent,
    IonCard,
    IonItem,
    IonInput,
    IonLabel,
    IonTextarea,
    IonFooter,
    IonRow,
    IonCol,
  ],
})
export class GraphEditComponent implements OnInit {
  private readonly modalController = inject(ModalController);
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiHelper = inject(UIHelper);
  private readonly uiToast = inject(UIToast);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly platform = inject(Platform);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiAlert = inject(UIAlert);
  private readonly translate = inject(TranslateService);

  public static COMPONENT_ID = 'graph-edit';
  public data: Graph = new Graph();

  public flowData: BrewFlow = undefined;

  private flowDataHasBeenChanged: boolean = false;

  @Input() private graph: IGraph;

  constructor() {
    addIcons({ cloudUploadOutline, informationCircleOutline, trashOutline });
  }

  public ionViewWillEnter(): void {
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.EDIT,
    );
    this.data = this.uiHelper.copyData(this.graph);
    this.readFlowProfile();
  }

  public async editGraph(form) {
    if (form.valid) {
      await this.__editGraph();
    }
  }

  public saveDisabled(): boolean {
    if (
      this.data.name === undefined ||
      this.data.name === '' ||
      this.flowData === undefined
    ) {
      return true;
    }
    return false;
  }

  public async __editGraph() {
    DFlow.applyProfileName(this.data.decent_profile, this.data.name);
    if (this.flowDataHasBeenChanged === true) {
      // Resave the new flow because a user has updated to a new one.
      try {
        const flowPath: string = await this.uiGraphHelper.saveGraph(
          this.data.config.uuid,
          this.flowData,
        );
        this.data.flow_profile = flowPath;
      } catch (ex) {}
    }
    await this.uiGraphStorage.update(this.data);
    this.uiToast.showInfoToast('TOAST_GRAPH_EDITED_SUCCESSFULLY');
    this.uiAnalytics.trackEvent(
      GRAPH_TRACKING.TITLE,
      GRAPH_TRACKING.ACTIONS.EDIT_FINISH,
    );
    this.dismiss();
  }
  public async showGraph() {
    await this.uiGraphHelper.detailGraphRawData(this.flowData);
  }

  private async readDummyFlowProfile(): Promise<any> {
    return (
      await import('../../../../assets/BeanconquerorFlowTestDataFifth.json')
    ).default;
  }

  private async readFlowProfile() {
    if (!this.platform.is('capacitor')) {
      this.flowData = await this.readDummyFlowProfile();
      return;
    }

    if (this.data.flow_profile !== '') {
      try {
        const jsonParsed = await this.uiFileHelper.readInternalJSONFile(
          this.data.flow_profile,
        );
        this.flowData = jsonParsed;
      } catch (ex) {}
    }
  }

  /** Start from the D-Flow plugin's default profile, no file needed. */
  public createDFlowProfile() {
    this.setDecentProfile(DFlow.defaultProfile(), true);
  }

  public decentProfileChanged(_profile: IDecentProfile) {
    this.setDecentProfile(_profile, false);
  }

  private setDecentProfile(_profile: IDecentProfile, _fromFile: boolean) {
    this.data.decent_profile = _profile;
    if (_fromFile) {
      if (!this.data.name) {
        this.data.name = _profile.title;
      }
      if (!this.data.note && _profile.notes) {
        this.data.note = _profile.notes;
      }
    }
    this.flowData = DecentProfileGraph.toPreviewBrewFlow(_profile, {
      // the same hand-operated machine the previews simulate
      machine: normaliseDecentMachine(undefined),
    });
    this.flowDataHasBeenChanged = true;
  }

  public async uploadGraph() {
    try {
      if (!this.platform.is('capacitor')) {
        this.flowData = await this.readDummyFlowProfile();
        return;
      }

      const picked = await this.uiGraphHelper.chooseGraphOrDecentProfile();
      if (!picked) {
        return;
      }
      if (picked.decentProfile) {
        this.setDecentProfile(picked.decentProfile, true);
        return;
      }
      const data: any = picked.graphData;
      if (this.data.decent_profile) {
        // A plain graph replaces a previously chosen Decent profile.
        delete this.data.decent_profile;
      }
      if (
        data &&
        (data?.weight || data?.pressureFlow || data?.temperatureFlow)
      ) {
        // Export from a normal flow data
        this.flowData = data as BrewFlow;
      } else {
        // Export from graph object
        if (
          data &&
          (data?.DATA?.weight ||
            data?.DATA?.pressureFlow ||
            data?.DATA?.temperatureFlow)
        ) {
          this.flowData = data.DATA as BrewFlow;
          if (data.NAME) {
            this.data.name = data.NAME;
          }
          if (data.NOTE) {
            this.data.note = data.NOTE;
          }
        } else {
          this.uiAlert.showMessage(
            this.translate.instant('INVALID_FILE_FORMAT'),
          );
        }
      }
    } catch (ex) {}
  }
  public async deleteGraph() {
    this.flowData = undefined;
    delete this.data.decent_profile;
    this.flowDataHasBeenChanged = true;
  }

  public dismiss(): void {
    this.modalController.dismiss(
      {
        dismissed: true,
      },
      undefined,
      GraphEditComponent.COMPONENT_ID,
    );
  }
  public ngOnInit() {}
}
