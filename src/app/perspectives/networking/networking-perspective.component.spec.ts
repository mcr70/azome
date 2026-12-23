import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { NetworkingInventoryResource, ResourceGraphService } from '@services/azure/resource-graph.service';
import { ResourceGraphApiService } from '@services/azure/resource-graph-api.service';
import { ResourceDetailPanelService, ResourcePanelConfig } from '@services/azome/resource-detail-panel.service';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { ResourceSelectionService } from '@services/azome/resource-selection.service';
import { NetworkingPerspectiveComponent } from './networking-perspective.component';

describe('NetworkingPerspectiveComponent', () => {
  let fixture: ComponentFixture<NetworkingPerspectiveComponent>;
  let component: NetworkingPerspectiveComponent;
  let graph: jasmine.SpyObj<ResourceGraphService>;
  let panels: jasmine.SpyObj<ResourceDetailPanelService>;
  const vnetId = '/subscriptions/test/resourceGroups/network/providers/Microsoft.Network/virtualNetworks/hub';
  const subnetId = `${vnetId}/subnets/frontend`;
  const inventory: NetworkingInventoryResource[] = [
    {
      id: vnetId,
      name: 'hub',
      type: 'Microsoft.Network/virtualNetworks',
      resourceGroup: 'network',
      location: 'westeurope',
      category: 'Virtual networks',
      topologyRole: 'vnet',
      properties: {
        subnets: [{
          id: subnetId,
          name: 'frontend',
          properties: {
            addressPrefix: '10.0.1.0/24',
            networkSecurityGroup: { id: '/nsg/frontend' },
            natGateway: { id: '/nat/frontend' },
            delegations: [{ properties: { serviceName: 'Microsoft.Web/serverFarms' } }],
            serviceEndpoints: [{ service: 'Microsoft.Storage' }]
          }
        }]
      }
    },
    {
      id: '/pe/storage',
      name: 'storage-pe',
      type: 'Microsoft.Network/privateEndpoints',
      resourceGroup: 'private',
      location: 'westeurope',
      category: 'Private endpoints',
      topologyRole: 'privateEndpoint',
      properties: { subnet: { id: subnetId } }
    },
    {
      id: '/nic/app',
      name: 'app-nic',
      type: 'Microsoft.Network/networkInterfaces',
      resourceGroup: 'compute',
      location: 'westeurope',
      category: '',
      topologyRole: 'networkInterface',
      properties: {
        ipConfigurations: [{ properties: { subnet: { id: subnetId } } }],
        virtualMachine: { id: '/vm/web' }
      }
    }
  ];

  beforeEach(async () => {
    const topologyBuilder = new ResourceGraphService(
      jasmine.createSpyObj<ResourceGraphApiService>('ResourceGraphApiService', ['query'])
    );
    graph = jasmine.createSpyObj<ResourceGraphService>(
      'ResourceGraphService',
      ['buildNetworkTopologies', 'getResourceDetails', 'executeObjectQuery']
    );
    graph.buildNetworkTopologies.and.callFake((resources) => topologyBuilder.buildNetworkTopologies(resources));
    graph.executeObjectQuery.and.returnValue(of(inventory));
    graph.getResourceDetails.and.returnValue(of(null));
    const panelState = new BehaviorSubject<ResourcePanelConfig[]>([]);
    panels = jasmine.createSpyObj<ResourceDetailPanelService>(
      'ResourceDetailPanelService',
      ['openPanel', 'closePanel', 'togglePin'],
      { panels$: panelState.asObservable() }
    );
    panels.openPanel.and.returnValue('resource-panel');
    const configService = jasmine.createSpyObj<PerspectiveConfigService>(
      'PerspectiveConfigService', ['getPerspective']
    );
    configService.getPerspective.and.returnValue(of({
      id: 'networking',
      title: 'Networking',
      description: 'Network resources',
      defaultTab: 'categories',
      tabs: [
        {
          id: 'categories',
          label: 'Categories',
          kind: 'resource-list',
          query: { kql: 'network query' },
          grouping: { levels: [
            { by: 'resource-field', field: 'category', kindLabel: 'Network layer' },
            { by: 'resource-field', field: 'type' }
          ] },
          card: { actions: ['details'], metadata: ['resourceGroup', 'location'] },
          emptyStates: { noData: 'No network resources', noMatches: 'No matches' }
        },
        { id: 'topology', label: 'Topology', kind: 'custom', component: 'topology' },
        { id: 'graph', label: 'Graph', kind: 'custom', component: 'graph' }
      ]
    }));
    const catalog = jasmine.createSpyObj<ResourceCatalogService>(
      'ResourceCatalogService', ['getDisplayName', 'getEntry']
    );
    catalog.getDisplayName.and.returnValue(of('Virtual networks'));
    catalog.getEntry.and.returnValue(of({
      icon: 'network',
      category: 'Networking',
      capabilities: { metrics: false, logs: false }
    }));

    await TestBed.configureTestingModule({
      imports: [NetworkingPerspectiveComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ResourceGraphService, useValue: graph },
        { provide: ResourceDetailPanelService, useValue: panels },
        { provide: PerspectiveConfigService, useValue: configService },
        { provide: ResourceCatalogService, useValue: catalog }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(NetworkingPerspectiveComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('uses one paginated inventory for both views without adding NICs to categories', () => {
    expect(graph.executeObjectQuery).toHaveBeenCalledOnceWith('network query', true);
    expect(component.resources.map((resource) => resource.name)).toEqual(['hub', 'storage-pe']);
    expect(component.topologies[0].subnets[0].networkInterfaces[0].name).toBe('app-nic');
    component.selectTab('topology');
    component.selectTab('categories');
    expect(graph.executeObjectQuery).toHaveBeenCalledTimes(1);
  });

  it('expands subnet groups without opening a dialog or changing selection', () => {
    component.selectTab('topology');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const toggle = element.querySelector<HTMLButtonElement>('.subnet-toggle')!;
    const content = element.querySelector<HTMLElement>('.subnet-content')!;
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(content.hidden).toBeTrue();
    expect(element.textContent).toContain('Private endpoints (1)');
    toggle.click();
    fixture.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(content.hidden).toBeFalse();
    expect(element.querySelector('dialog')).toBeNull();
    expect(TestBed.inject(ResourceSelectionService).selectedResources).toEqual([]);
    const groupToggle = content.querySelector<HTMLButtonElement>('.group-toggle')!;
    groupToggle.click();
    fixture.detectChanges();
    expect(content.querySelector('.resource-grid')?.hasAttribute('hidden')).toBeFalse();
    expect(content.textContent).toContain('storage-pe');
  });

  it('uses cached subnet and attached-resource data for the existing details pane', () => {
    component.selectTab('topology');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('[aria-label="Show details for frontend"]')!.click();
    expect(panels.openPanel).toHaveBeenCalledWith(jasmine.objectContaining({
      id: subnetId,
      type: 'Microsoft.Network/virtualNetworks/subnets',
      properties: jasmine.objectContaining({ addressPrefix: '10.0.1.0/24' })
    }));
    component.openResourceDetails('/PE/STORAGE');
    expect(panels.openPanel).toHaveBeenCalledWith(jasmine.objectContaining({
      id: inventory[1].id,
      properties: inventory[1].properties
    }));
    expect(graph.getResourceDetails).not.toHaveBeenCalled();
    expect(element.querySelector('.subnet-toggle')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('selects attached resources using their own resource group', () => {
    component.selectTab('topology');
    component.onFilterChange('app-nic');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('[aria-label="Select app-nic"]')!.click();
    expect(TestBed.inject(ResourceSelectionService).selectedResources).toEqual([{
      id: '/nic/app',
      name: 'app-nic',
      type: 'Microsoft.Network/networkInterfaces',
      resourceGroup: 'compute'
    }]);
  });

  it('finds attached resources and keeps their VNet and subnet visible', () => {
    component.selectTab('topology');
    component.onFilterChange('app-nic');
    fixture.detectChanges();
    expect(component.filteredTopologies[0].name).toBe('hub');
    expect(component.filteredTopologies[0].subnets[0].name).toBe('frontend');
    expect((fixture.nativeElement as HTMLElement).querySelector('.subnet-toggle')
      ?.getAttribute('aria-expanded')).toBe('true');
  });

  it('reports failures instead of presenting incomplete topology as empty', () => {
    spyOn(console, 'error');
    graph.executeObjectQuery.and.returnValue(throwError(() => new Error('denied')));
    component.refresh();
    expect(component.error).toBe('denied');
    expect(component.resourceError).toContain('could not be loaded');
    expect(component.loading).toBeFalse();
  });

  it('reports unavailable referenced resources not present in the inventory', () => {
    component.openResourceDetails('/vm/external');
    expect(graph.getResourceDetails).toHaveBeenCalledWith('/vm/external');
    expect(component.detailsError).toContain('unavailable');
  });
});
