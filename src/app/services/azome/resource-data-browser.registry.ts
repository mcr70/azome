import { Injectable, Type } from '@angular/core';
import { StorageAccountBrowserComponent } from '@components/resources/storage-account/browser/storage-account-browser.component';
import { CosmosDbBrowserComponent } from '@components/resources/cosmosdb/browser/cosmosdb-browser.component';
import { AzureResourceDetail } from '@services/azure/resource-graph.service';

export type ResourceDataBrowserComponent = Type<any>;

@Injectable({ providedIn: 'root' })
export class ResourceDataBrowserRegistryService {
  private readonly registry = new Map<string, ResourceDataBrowserComponent>();

  constructor() {
    this.register('microsoft.storage/storageaccounts', StorageAccountBrowserComponent);
    this.register('microsoft.documentdb/databaseaccounts', CosmosDbBrowserComponent);
  }

  /** Registers a data browser independently from the resource overview component. */
  public register(resourceType: string, component: ResourceDataBrowserComponent): void {
    this.registry.set(this.normalizeResourceType(resourceType), component);
  }

  /** Returns the browser registered for a resource type, if one exists. */
  public getComponent(resourceType: string): ResourceDataBrowserComponent | null {
    return this.registry.get(this.normalizeResourceType(resourceType)) ?? null;
  }

  /** Builds the inputs required by the registered browser. */
  public getInputs(resource: AzureResourceDetail): Record<string, unknown> {
    const type = this.normalizeResourceType(resource.type);
    if (type === 'microsoft.storage/storageaccounts') {
      return { resourceId: resource.id };
    }
    return { resource };
  }

  /**
   * Normalizes a resource type for registration and lookup.
   *
   * @param resourceType Azure resource type.
   * @returns The trimmed, lower-case resource type.
   */
  private normalizeResourceType(resourceType: string): string {
    return resourceType.trim().toLowerCase();
  }
}
