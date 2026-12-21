import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { ResourceCatalogEntry } from '@app/models/resource-catalog.model';
import { ResourceDetailPanelService } from '@services/azome/resource-detail-panel.service';
import { StorageAccountService } from '@services/azure/storage-account.service';
import { AzureResourceDetail, ResourceGraphService } from '@services/azure/resource-graph.service';
import { AzureDataResource } from '@services/azure/data.model';
import { CosmosDbService } from '@services/azure/cosmosdb.service';
import { DataPerspectiveComponent } from './data-perspective.component';

describe('DataPerspectiveComponent', () => {
  let fixture: ComponentFixture<DataPerspectiveComponent>;
  let component: DataPerspectiveComponent;
  let graph: jasmine.SpyObj<ResourceGraphService>;
  let panels: jasmine.SpyObj<ResourceDetailPanelService>;
  const storage: AzureDataResource = {
    id: 'storage-id', name: 'orders', resourceGroup: 'production', location: '',
    type: 'Microsoft.Storage/storageAccounts', category: 'Storage'
  };
  const cosmos: AzureDataResource = {
    id: 'cosmos-id', name: 'catalog', resourceGroup: 'production', location: 'eastus',
    type: 'Microsoft.DocumentDB/databaseAccounts', category: 'NoSQL'
  };
  const redis: AzureDataResource = {
    id: 'redis-id', name: 'cache', resourceGroup: 'production',
    type: 'Microsoft.Cache/redis', category: 'Cache'
  };
  const detail: AzureResourceDetail = { ...storage, properties: {} };

  beforeEach(async () => {
    graph = jasmine.createSpyObj<ResourceGraphService>(
      'ResourceGraphService', ['executeObjectQuery', 'getResourceDetails']
    );
    graph.executeObjectQuery.and.returnValue(of([storage, cosmos, redis]));
    graph.getResourceDetails.and.returnValue(of(detail));
    panels = jasmine.createSpyObj<ResourceDetailPanelService>(
      'ResourceDetailPanelService', ['openPanel', 'closePanel', 'togglePin'], { panels$: of([]) }
    );
    const configService = jasmine.createSpyObj<PerspectiveConfigService>(
      'PerspectiveConfigService', ['getPerspective']
    );
    configService.getPerspective.and.returnValue(of({
      id: 'data', title: 'Data services', description: 'Data description',
      tabs: [{
        id: 'data', label: 'Data services', kind: 'resource-list', query: { kql: 'data query' },
        grouping: { levels: [
          { by: 'resource-field', field: 'category', kindLabel: 'Data category' },
          { by: 'resource-field', field: 'type', sortBy: 'label' }
        ] },
        card: { actions: ['browseData', 'details'], metadata: ['resourceGroup', 'location'] },
        emptyStates: { noData: 'No data resources', noMatches: 'No matching data resources' }
      }]
    }));
    const catalog = jasmine.createSpyObj<ResourceCatalogService>(
      'ResourceCatalogService', ['getDisplayName', 'getEntry']
    );
    catalog.getEntry.and.callFake((type) => of<ResourceCatalogEntry>({
      icon: 'circle-question-mark',
      category: 'Data',
      capabilities: {
        metrics: false,
        logs: false,
        browseData: Boolean(type?.toLowerCase().includes('storage')
          || type?.toLowerCase().includes('documentdb'))
      }
    }));
    catalog.getDisplayName.and.callFake((type: string) => of(type.toLowerCase().includes('storage')
      ? 'Storage accounts'
      : 'Cosmos DB accounts'));
    await TestBed.configureTestingModule({
      imports: [DataPerspectiveComponent],
      providers: [
        { provide: ResourceGraphService, useValue: graph },
        { provide: CosmosDbService, useValue: { listDatabases: () => of([]) } },
        { provide: StorageAccountService, useValue: { listContainers: () => of([]) } },
        { provide: ResourceDetailPanelService, useValue: panels },
        { provide: PerspectiveConfigService, useValue: configService },
        { provide: ResourceCatalogService, useValue: catalog }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(DataPerspectiveComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('loads the configured query and groups categories using catalog labels', () => {
    expect(graph.executeObjectQuery).toHaveBeenCalledWith('data query');
    expect(component.categoryGroups.map((group) => group.label)).toEqual(['Cache', 'NoSQL', 'Storage']);
    expect(component.categoryGroups[2].children[0].label).toBe('Storage accounts');
    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('Data services');
  });

  it('filters by resource group, name and type', () => {
    component.filterQuery = 'catalog';
    expect(component.filteredResources).toEqual([cosmos]);
    expect(component.categoryGroups.map((group) => group.label)).toEqual(['NoSQL']);
    component.filterQuery = 'redis';
    expect(component.filteredResources).toEqual([redis]);
  });

  it('keeps Browse limited to supported types and opens the existing browse pane', () => {
    expect(component.isBrowsable(storage)).toBeTrue();
    expect(component.isBrowsable(cosmos)).toBeTrue();
    expect(component.isBrowsable(redis)).toBeFalse();
    const event = new Event('click');
    spyOn(event, 'preventDefault');
    spyOn(event, 'stopPropagation');
    component.openBrowse(storage, event);
    expect(graph.getResourceDetails).toHaveBeenCalledWith(storage.id);
    expect(component.browseResource).toEqual(detail);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-data-browse-pane dialog').open).toBeTrue();
    expect(fixture.nativeElement.querySelector('app-storage-account-browser')).not.toBeNull();
    expect(event.preventDefault).toHaveBeenCalled();
    component.closeBrowse();
    expect(component.browseResource).toBeNull();
  });

  it('opens the Cosmos DB browser from its card in the existing modal', () => {
    graph.getResourceDetails.and.returnValue(of({ ...cosmos, properties: {} }));

    const browseButtons = fixture.nativeElement.querySelectorAll('app-resource-browse-action button');
    expect(browseButtons.length).toBe(2);
    const cosmosButton = Array.from(browseButtons as NodeListOf<HTMLButtonElement>)
      .find((button) => button.getAttribute('aria-label')?.includes('catalog'));
    expect(cosmosButton).toBeDefined();
    cosmosButton?.click();
    fixture.detectChanges();

    expect(graph.getResourceDetails).toHaveBeenCalledWith(cosmos.id);
    expect(graph.getResourceDetails).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('app-data-browse-pane dialog').open).toBeTrue();
    expect(fixture.nativeElement.querySelector('app-cosmos-db-browser')).not.toBeNull();
  });

  it('opens resource details panels and ignores stale responses', () => {
    const firstResponse = new Subject<AzureResourceDetail | null>();
    graph.getResourceDetails.and.returnValue(firstResponse);
    component.openResourceDetails(storage.id);
    graph.getResourceDetails.and.returnValue(of({ ...cosmos, properties: {} }));
    component.openResourceDetails(cosmos.id);
    expect(panels.openPanel).toHaveBeenCalledTimes(1);
    firstResponse.next(detail);
    firstResponse.complete();
    expect(panels.openPanel).toHaveBeenCalledTimes(1);
    expect(component.loadingDetails).toBeFalse();
  });

  it('cancels a previous resource query when refreshing and reports errors', () => {
    let cancelled = 0;
    graph.executeObjectQuery.and.returnValue(new Observable(() => () => cancelled++));
    component.loadResources();
    const beforeRefresh = cancelled;
    graph.executeObjectQuery.and.returnValue(new Observable(() => () => cancelled++));
    component.loadResources();
    expect(cancelled).toBeGreaterThan(beforeRefresh);
    spyOn(console, 'error');
    graph.executeObjectQuery.and.returnValue(throwError(() => new Error('boom')));
    component.loadResources();
    expect(component.error).toContain('Data resources could not be loaded');
    expect(component.loading).toBeFalse();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.error-message')).not.toBeNull();
  });
});
