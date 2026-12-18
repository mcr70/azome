import { TestBed } from '@angular/core/testing';
import { AzureResourceDetail } from '@services/azure/resource-graph.service';
import { CosmosDbComponent } from '@components/resources/cosmosdb/details/cosmosdb.component';
import { StorageAccountBrowserComponent } from '@components/resources/storage-account/browser/storage-account-browser.component';
import { ResourceDataBrowserRegistryService } from './resource-data-browser.registry';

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

    expect(registry.getComponent(resource.type)).toBe(CosmosDbComponent);
    expect(registry.getInputs(resource)).toEqual({ resource, view: 'browse' });
  });
});
