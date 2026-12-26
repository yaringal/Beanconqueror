import { inject, Injectable } from '@angular/core';

import { ModalController, Platform } from '@ionic/angular/standalone';

import { FilePicker } from '@capawesome/capacitor-file-picker';
import { TranslateService } from '@ngx-translate/core';

import { GraphAddComponent } from '../app/graph-section/graph/graph-add/graph-add.component';
import { GraphDetailComponent } from '../app/graph-section/graph/graph-detail/graph-detail.component';
import { GraphEditComponent } from '../app/graph-section/graph/graph-edit/graph-edit.component';
import { Brew } from '../classes/brew/brew';
import { IDecentProfile } from '../classes/decent/decentProfile';
import { DecentProfileParser } from '../classes/decent/decentProfileParser';
import { Graph } from '../classes/graph/graph';
import { UIAlert } from './uiAlert';
import { UIFileHelper } from './uiFileHelper';

/**
 * Handles every helping functionalities
 */

@Injectable({
  providedIn: 'root',
})
export class UIGraphHelper {
  private readonly modalController = inject(ModalController);
  private readonly platform = inject(Platform);
  private readonly uiAlert = inject(UIAlert);
  private readonly translate = inject(TranslateService);
  private readonly uiFileHelper = inject(UIFileHelper);

  public async addGraph() {
    const modal = await this.modalController.create({
      component: GraphAddComponent,
      id: GraphAddComponent.COMPONENT_ID,
      componentProps: {},
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async editGraph(_graph: Graph) {
    if (_graph?.decent_profile?.builtin_id) {
      // a profile that comes with Beanconqueror is read-only
      await this.detailGraph(_graph);
      return;
    }
    const editModal = await this.modalController.create({
      component: GraphEditComponent,
      componentProps: { graph: _graph },
      id: GraphEditComponent.COMPONENT_ID,
    });
    await editModal.present();
    await editModal.onWillDismiss();
  }

  public async detailGraph(_graph: Graph) {
    const modal = await this.modalController.create({
      component: GraphDetailComponent,
      id: GraphDetailComponent.COMPONENT_ID,
      componentProps: { graph: _graph },
    });
    await modal.present();
    await modal.onWillDismiss();
  }
  public async detailBrewGraph(_brew: Brew) {
    const modal = await this.modalController.create({
      component: GraphDetailComponent,
      id: GraphDetailComponent.COMPONENT_ID,
      componentProps: { brew: _brew },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async detailGraphRawData(_flowData: any) {
    const modal = await this.modalController.create({
      component: GraphDetailComponent,
      id: GraphDetailComponent.COMPONENT_ID,
      componentProps: { flowProfileData: _flowData },
    });
    await modal.present();
    await modal.onWillDismiss();
  }

  public async chooseGraph(): Promise<any> {
    try {
      const fileUri = await FilePicker.pickFiles({ limit: 1 });

      if (!fileUri.files || !fileUri.files[0]?.path) {
        return;
      }
      const uri = fileUri.files[0]?.path;
      const data = await this.uiFileHelper.readJSONFile(uri);
      return data;
    } catch (error) {
      this.uiAlert.showMessage(
        this.translate.instant('ERROR_ON_FILE_READING') + error,
      );
    }
  }

  /**
   * Let the user pick a file that is either a Beanconqueror graph (BrewFlow
   * JSON / exported graph) or a Decent Espresso profile (de1app v2 JSON,
   * visualizer.coffee profile/shot JSON, or legacy .tcl).
   */
  public async chooseGraphOrDecentProfile(): Promise<
    { graphData?: any; decentProfile?: IDecentProfile } | undefined
  > {
    try {
      const fileUri = await FilePicker.pickFiles({ limit: 1 });
      if (!fileUri.files || !fileUri.files[0]?.path) {
        return undefined;
      }
      const text = await this.uiFileHelper.readFileAsText(
        fileUri.files[0].path,
      );
      return UIGraphHelper.interpretGraphFileText(text);
    } catch (error) {
      void this.uiAlert.showMessage(
        this.translate.instant('ERROR_ON_FILE_READING') + error,
      );
      return undefined;
    }
  }

  public static interpretGraphFileText(_text: string): {
    graphData?: any;
    decentProfile?: IDecentProfile;
  } {
    let json: any;
    try {
      json = JSON.parse(_text);
    } catch (ex) {
      json = undefined;
    }
    const isBrewFlow = (d: any) =>
      !!(d && (d.weight || d.pressureFlow || d.temperatureFlow));
    if (json && (isBrewFlow(json) || isBrewFlow(json.DATA))) {
      return { graphData: json };
    }
    const decentProfile = DecentProfileParser.parseText(_text);
    if (decentProfile?.steps?.length > 0) {
      return { decentProfile: decentProfile };
    }
    return { graphData: json };
  }

  public async saveGraph(_uuid: string, _jsonObj): Promise<string> {
    const savingPath = 'graphs/' + _uuid + '_flow_profile.json';
    await this.uiFileHelper.writeInternalFileFromText(
      JSON.stringify(_jsonObj),
      savingPath,
    );
    return savingPath;
  }

  public async readFlowProfile(_flowProfilePath: string): Promise<any> {
    if (!this.platform.is('capacitor')) {
      return (await import('../assets/BeanconquerorFlowTestDataFourth.json'))
        .default;
    }
    if (_flowProfilePath === '') {
      throw new Error('_flowProfilePath is empty');
    }

    return this.uiFileHelper.readInternalJSONFile(_flowProfilePath);
  }
}
