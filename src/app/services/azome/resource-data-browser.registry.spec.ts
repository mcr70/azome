import { TestBed } from '@angular/core/testing';
import { AzureResourceDetail } from '@services/azure/resource-graph.service';
import { CosmosDbBrowserComponent } from '@components/resources/cosmosdb/browser/cosmosdb-browser.component';
import { StorageAccountBrowserComponent } from '@components/resources/storage-account/browser/storage-account-browser.component';
import { ResourceDataBrowserRegistryService } from './resource-data-browser.registry';
import { ResourceDetailRegistryService } from './resource-detail.registry';

describe('ResourceDataBrowserRegistryService', () => {
  let registry: ResourceDataBrowserRegistryService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    registry = TestBed.inject(ResourceDataBrowserRegistryService);
  });

  it('resolves Storage Account browsing independently of its detail overview', () => {
    const resource = {
      id: '/subscriptions/sub/resourceGroups/rg/providers/Microsoft.Storage/storageAccounts/store',
      name: 'store',
      type: 'Microsoft.Storage/storageAccounts'
    } as AzureResourceDetail;

    expect(registry.getComponent(resource.type)).toBe(StorageAccountBrowserComponent);
    expect(registry.getInputs(resource)).toEqual({ resourceId: resource.id });
  });

  it('keeps Cosmos DB browsing registered with its resource input', () => {
    const resource = {
      id: '/subscriptions/sub/resourceGroups/rg/providers/Microsoft.DocumentDB/databaseAccounts/db',
      name: 'db',
      type: 'Microsoft.DocumentDB/databaseAccounts'
    } as AzureResourceDetail;

    expect(registry.getComponent(resource.type)).toBe(CosmosDbBrowserComponent);
    expect(registry.getInputs(resource)).toEqual({ resource });
    expect(TestBed.inject(ResourceDetailRegistryService).getComponent(resource.type)).toBeNull();
  });

  it('normalizes resource types when registering, resolving and building browser inputs', () => {
    const resource: AzureResourceDetail = {
      id: 'storage-id',
      name: 'store',
      type: '  Microsoft.Storage/storageAccounts  '
    };

    expect(registry.getComponent(resource.type)).toBe(StorageAccountBrowserComponent);
    expect(registry.getInputs(resource)).toEqual({ resourceId: resource.id });

    registry.register('  CUSTOM/Type  ', CosmosDbBrowserComponent);
    expect(registry.getComponent('custom/type')).toBe(CosmosDbBrowserComponent);
  });
});
