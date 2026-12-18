import { Injectable, Type } from '@angular/core';
import { RouteTableComponent } from '@components/resources/route-table/details/route-table.component';
import { NsgComponent } from '@components/resources/nsg/details/nsg.component';
import { VnetComponent } from '@components/resources/vnet/details/vnet.component';
import { StorageAccountComponent } from '@components/resources/storage-account/storage-account-details.component';
import { CosmosDbComponent } from '@components/resources/cosmosdb/details/cosmosdb.component';
import {
  LogAnalyticsWorkspaceComponent
} from '@components/resources/law/log-analytics-workspace.component';
import {
  DiagnosticSettingsComponent
} from '@components/resources/diagnostic-settings/diagnostic-settings.component';
import {
  WebSiteComponent
} from '@components/resources/web-app/details/web-site.component';
import {
  PolicyViolationDetailComponent
} from '@app/components/resources/policy/policy-violation.component';


export type PanelVariant = 'default' | 'wide' | 'content';

export interface ResourceDetailItem {
  resource: any;
}

export type ResourceDetailComponentType = Type<ResourceDetailItem> & {
  preferredVariant?: PanelVariant; // The preferred layout variant for displaying the resource detail component.
};

@Injectable({
  providedIn: 'root'
})
export class ResourceDetailRegistryService {
  private registry = new Map<string, ResourceDetailComponentType>();

  constructor() {
    this.register('microsoft.insights/diagnosticsettings', DiagnosticSettingsComponent);
    this.register('microsoft.documentdb/databaseaccounts', CosmosDbComponent);
    this.register('microsoft.network/networksecuritygroups', NsgComponent);
    this.register('microsoft.network/routetables', RouteTableComponent);
    this.register('microsoft.network/virtualnetworks', VnetComponent);
    this.register('microsoft.operationalinsights/workspaces', LogAnalyticsWorkspaceComponent);
    this.register('microsoft.policyinsights/policystates', PolicyViolationDetailComponent);
    this.register('microsoft.storage/storageaccounts', StorageAccountComponent);
    this.register('microsoft.web/sites', WebSiteComponent);
  }

  public register(resourceType: string, component: ResourceDetailComponentType): void {
    this.registry.set(resourceType.toLowerCase(), component);
  }

  public getComponent(resourceType: string): ResourceDetailComponentType | null {
    if (!resourceType) return null;
    return this.registry.get(resourceType.toLowerCase()) || null;
  }
}
