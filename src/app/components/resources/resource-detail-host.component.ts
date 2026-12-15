import { Component, Input, OnChanges, SimpleChanges, Type } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PanelVariant, ResourceDetailItem, ResourceDetailRegistryService } from '@services/azome/resource-detail.registry';
import { GenericOverviewComponent } from './generic-overview.component';
import { ResourceOverviewConfigService } from '@services/azome/resource-overview-config.service';

@Component({
  selector: 'app-resource-detail-host',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './resource-detail-host.component.html',
  styleUrls: ['./resource-detail-host.component.scss']
})
export class ResourceDetailHostComponent implements OnChanges {
  @Input() resource: any;
  @Input() showTabs = true;
  public activeTab: 'overview' | 'json' = 'overview';
  public currentComponent: Type<ResourceDetailItem> = GenericOverviewComponent;
  public componentInputs: { [key: string]: any } = {};
  public hasCustomComponent: boolean = false;

  constructor(private registryService: ResourceDetailRegistryService, private overviewConfigService: ResourceOverviewConfigService) {
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['resource'] && this.resource) {
      const targetComponent = this.registryService.getComponent(this.resource.type);
      const config = targetComponent ? null : this.overviewConfigService.getConfig(this.resource.type);
      this.hasCustomComponent = true;
      this.currentComponent = targetComponent || GenericOverviewComponent;
      this.activeTab = 'overview';
      this.componentInputs = config && !targetComponent
        ? { resource: this.resource, config }
        : { resource: this.resource };
    }
  }

  public setTab(tab: 'overview' | 'json'): void {
    this.activeTab = tab;
  }
}
