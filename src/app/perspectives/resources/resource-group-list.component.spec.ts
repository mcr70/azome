import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, BehaviorSubject } from 'rxjs';
import { ResourceGroupListComponent } from './resource-group-list.component';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceGraphService } from '@services/azure/resource-graph.service';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { ResourceDetailPanelService } from '@services/azome/resource-detail-panel.service';
import { ResourceSelectionService } from '@services/azome/resource-selection.service';
import { LogAnalyticsService } from '@services/azure/log-analytics.service';
import { KqlTableDefaultsService } from '@services/azome/kql-table-defaults.service';

describe('ResourceGroupListComponent', () => {
  let component: ResourceGroupListComponent;
  let fixture: ComponentFixture<ResourceGroupListComponent>;
  let graph: jasmine.SpyObj<ResourceGraphService>;
  const resource = {
    id: '/subscriptions/test/resourceGroups/apps/providers/Microsoft.Web/sites/orders',
    name: 'orders',
    type: 'Microsoft.Web/sites',
    resourceGroup: 'apps',
    location: 'westeurope'
  };

  beforeEach(async () => {
    graph = jasmine.createSpyObj<ResourceGraphService>(
      'ResourceGraphService', ['executeObjectQuery', 'getResourceDetails']
    );
    graph.executeObjectQuery.and.returnValue(of([resource]));
    graph.getResourceDetails.and.returnValue(of({ ...resource }));
    const configService = jasmine.createSpyObj<PerspectiveConfigService>(
      'PerspectiveConfigService', ['getPerspective']
    );
    configService.getPerspective.and.returnValue(of({
      id: 'resources',
      title: 'Resources',
      description: 'All subscription resources',
      tabs: [{
        id: 'resources',
        label: 'Resources',
        kind: 'resource-list',
        query: { kql: 'Resources | project id, name, type, resourceGroup, location' },
        grouping: { levels: [
          {
            by: 'resource-field',
            field: 'resourceGroup',
            kindLabel: 'Resource group',
            collapsible: true,
            defaultCollapsed: true
          },
          { by: 'resource-field', field: 'type' }
        ] },
        card: { actions: ['metrics', 'details'], metadata: ['resourceGroup', 'location', 'type'] },
        emptyStates: { noData: 'No resources', noMatches: 'No matches' }
      }]
    }));
    const catalog = jasmine.createSpyObj<ResourceCatalogService>(
      'ResourceCatalogService', ['getDisplayName', 'getEntry']
    );
    catalog.getDisplayName.and.returnValue(of('App Service'));
    catalog.getEntry.and.returnValue(of({
      displayName: 'App Service',
      shortName: 'App Service',
      icon: 'globe',
      category: 'Compute',
      capabilities: { metrics: true, logs: true },
      cardActions: ['metrics', 'details']
    }));
    const panelService = jasmine.createSpyObj<ResourceDetailPanelService>(
      'ResourceDetailPanelService', ['openPanel', 'closePanel', 'togglePin'],
      { panels$: new BehaviorSubject([]) }
    );
    const logs = jasmine.createSpyObj<LogAnalyticsService>(
      'LogAnalyticsService', ['getTables', 'getActiveTableNames']
    );
    logs.getTables.and.returnValue(of([]));
    logs.getActiveTableNames.and.returnValue(of([]));
    const tableDefaults = jasmine.createSpyObj<KqlTableDefaultsService>(
      'KqlTableDefaultsService', ['preload', 'getDefaultQueryForTable']
    );
    tableDefaults.preload.and.returnValue(of(void 0));
    tableDefaults.getDefaultQueryForTable.and.returnValue(of(''));

    await TestBed.configureTestingModule({
      imports: [ResourceGroupListComponent],
      providers: [
        provideRouter([]),
        { provide: ResourceGraphService, useValue: graph },
        { provide: PerspectiveConfigService, useValue: configService },
        { provide: ResourceCatalogService, useValue: catalog },
        { provide: ResourceDetailPanelService, useValue: panelService },
        { provide: LogAnalyticsService, useValue: logs },
        { provide: KqlTableDefaultsService, useValue: tableDefaults }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ResourceGroupListComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('loads the configured query and groups resources by resource group and catalog type label', () => {
    expect(graph.executeObjectQuery).toHaveBeenCalledWith(
      'Resources | project id, name, type, resourceGroup, location', true
    );
    expect(component.filteredGroups[0].label).toBe('apps');
    expect(component.filteredGroups[0].children[0].label).toBe('App Service');
  });

  it('filters resources by text and keeps card selection available', () => {
    component.filterQuery = 'orders';
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('app-resource-card').length).toBe(1);

    component.filterQuery = 'missing';
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No matches');
    expect(fixture.nativeElement.querySelectorAll('app-resource-card').length).toBe(0);
  });

  it('starts resource groups collapsed and expands matching results while filtering', () => {
    const groupToggle = fixture.nativeElement.querySelector(
      '.category-section .group-toggle'
    ) as HTMLButtonElement;
    const resourceGrid = fixture.nativeElement.querySelector('.category-section [id]') as HTMLElement;

    expect(groupToggle.getAttribute('aria-expanded')).toBe('false');
    expect(groupToggle.textContent).toContain('1 resources');
    expect(resourceGrid.hidden).toBeTrue();

    component.filterQuery = 'orders';
    fixture.detectChanges();
    expect(groupToggle.getAttribute('aria-expanded')).toBe('true');
    expect(resourceGrid.hidden).toBeFalse();

    component.filterQuery = '';
    fixture.detectChanges();
    expect(groupToggle.getAttribute('aria-expanded')).toBe('false');

    groupToggle.click();
    fixture.detectChanges();
    expect(groupToggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('renders configured metrics and details actions and opens details in the panel service', () => {
    expect(fixture.nativeElement.querySelector('app-resource-metrics-action')).not.toBeNull();
    const details = fixture.nativeElement.querySelector('app-resource-details-action button') as HTMLButtonElement;
    details.click();
    expect(graph.getResourceDetails).toHaveBeenCalledWith(resource.id);
    expect(TestBed.inject(ResourceDetailPanelService).openPanel).toHaveBeenCalled();

    const selection = TestBed.inject(ResourceSelectionService);
    const card = fixture.nativeElement.querySelector('.resource-card') as HTMLElement;
    card.click();
    expect(selection.isSelected(resource.id)).toBeTrue();
  });

  it('opens the workspace KQL dialog from a Resources card action', () => {
    const workspace = {
      ...resource,
      id: '/subscriptions/test/resourceGroups/logs/providers/Microsoft.OperationalInsights/workspaces/law',
      name: 'law',
      type: 'Microsoft.OperationalInsights/workspaces'
    };
    graph.executeObjectQuery.and.returnValue(of([workspace]));
    graph.getResourceDetails.and.returnValue(of({
      ...workspace,
      properties: { customerId: 'workspace-customer-id' }
    }));
    component.loadResources();
    fixture.detectChanges();

    const queryButton = fixture.nativeElement.querySelector(
      'app-resource-workspace-query-action button'
    ) as HTMLButtonElement;
    queryButton.click();
    fixture.detectChanges();

    expect(graph.getResourceDetails).toHaveBeenCalledWith(workspace.id);
    expect(fixture.nativeElement.querySelector('dialog')?.open).toBeTrue();
    expect(fixture.nativeElement.querySelector('app-kql')?.textContent).toContain('law');
  });
});
