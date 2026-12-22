import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import {
  NetworkTopology,
  ResourceGraphService
} from '@services/azure/resource-graph.service';
import { ResourceDetailPanelService } from '@services/azome/resource-detail-panel.service';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { NetworkingPerspectiveComponent } from './networking-perspective.component';

describe('NetworkingPerspectiveComponent', () => {
  let fixture: ComponentFixture<NetworkingPerspectiveComponent>;
  let component: NetworkingPerspectiveComponent;
  let graph: jasmine.SpyObj<ResourceGraphService>;
  let panels: jasmine.SpyObj<ResourceDetailPanelService>;
  const hubVnet: NetworkTopology = {
    id: '/subscriptions/test/resourceGroups/network/providers/Microsoft.Network/virtualNetworks/hub',
    name: 'hub',
    resourceGroup: 'network',
    location: 'westeurope',
    addressPrefixes: ['10.0.0.0/16'],
    subnets: [
      {
        name: 'frontend',
        addressPrefixes: ['10.0.1.0/24'],
        networkSecurityGroupId: '/nsg/frontend',
        networkSecurityGroupName: 'frontend-nsg',
        routeTableId: null,
        routeTableName: null,
        natGateway: { id: '/nat/frontend', name: 'frontend-nat' },
        delegations: ['Microsoft.Web/serverFarms'],
        serviceEndpoints: ['Microsoft.Storage'],
        privateEndpoints: [{ id: '/pe/storage', name: 'storage-pe' }],
        networkInterfaces: [{
          id: '/nic/app',
          name: 'app-nic',
          virtualMachine: { id: '/vm/web', name: 'web-vm' }
        }]
      },
      {
        name: 'backend',
        addressPrefixes: ['10.0.2.0/24'],
        networkSecurityGroupId: null,
        networkSecurityGroupName: null,
        routeTableId: null,
        routeTableName: null,
        natGateway: null,
        delegations: [],
        serviceEndpoints: [],
        privateEndpoints: [],
        networkInterfaces: []
      }
    ],
    peerings: []
  };
  const spokeVnet: NetworkTopology = {
    ...hubVnet,
    id: '/subscriptions/test/resourceGroups/apps/providers/Microsoft.Network/virtualNetworks/spoke',
    name: 'spoke',
    resourceGroup: 'apps',
    subnets: []
  };
  const networkResource = {
    id: '/subscriptions/test/resourceGroups/network/providers/Microsoft.Network/virtualNetworks/hub',
    name: 'hub',
    type: 'Microsoft.Network/virtualNetworks',
    resourceGroup: 'network',
    location: 'westeurope',
    category: 'Virtual networks & connectivity'
  };

  beforeEach(async () => {
    graph = jasmine.createSpyObj<ResourceGraphService>(
      'ResourceGraphService',
      ['getNetworkTopologies', 'getResourceDetails', 'executeObjectQuery']
    );
    graph.getNetworkTopologies.and.returnValue(of([hubVnet, spokeVnet]));
    graph.executeObjectQuery.and.returnValue(of([networkResource]));
    graph.getResourceDetails.and.returnValue(of({
      id: '/nsg/frontend',
      name: 'frontend-nsg',
      type: 'Microsoft.Network/networkSecurityGroups'
    }));
    panels = jasmine.createSpyObj<ResourceDetailPanelService>(
      'ResourceDetailPanelService',
      ['openPanel', 'closePanel', 'togglePin'],
      { panels$: of([]) }
    );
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
    catalog.getEntry.and.returnValue(of({ icon: 'network' } as any));

    await TestBed.configureTestingModule({
      imports: [NetworkingPerspectiveComponent],
      providers: [
        provideRouter([]),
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

  it('loads the topologies and activates the configured categories tab by default', () => {
    expect(component.activeTab).toBe('categories');
    expect(component.filteredTopologies).toEqual([hubVnet, spokeVnet]);
    expect(graph.executeObjectQuery).toHaveBeenCalledWith('network query', true);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Virtual networks');
  });

  it('keeps a network visible when only one of its subnets matches the filter', () => {
    component.onFilterChange('frontend');

    expect(component.filteredTopologies.length).toBe(1);
    expect(component.filteredTopologies[0].name).toBe('hub');
    expect(component.filteredTopologies[0].subnets.map((subnet) => subnet.name))
      .toEqual(['frontend']);

    component.onFilterChange('');
    expect(component.filteredTopologies).toEqual([hubVnet, spokeVnet]);
  });

  it('opens resource details only for assigned resources', () => {
    component.openResourceDetails(null);
    component.openResourceDetails(undefined);
    expect(graph.getResourceDetails).not.toHaveBeenCalled();

    component.openResourceDetails('/nsg/frontend');
    expect(graph.getResourceDetails).toHaveBeenCalledWith('/nsg/frontend');
    expect(panels.openPanel).toHaveBeenCalled();
    expect(component.loadingDetails).toBeFalse();
  });

  it('finds attached resources and settings without losing their subnet context', () => {
    for (const query of ['storage-pe', 'frontend-nat', 'web-vm', 'Microsoft.Web/serverFarms']) {
      component.onFilterChange(query);
      expect(component.filteredTopologies.length).withContext(query).toBe(1);
      expect(component.filteredTopologies[0].subnets.map((subnet) => subnet.name))
        .withContext(query).toEqual(['frontend']);
    }
  });

  it('shows subnet relationships and opens an attached resource', () => {
    component.selectTab('topology');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('frontend-nat');
    expect(element.textContent).toContain('Microsoft.Web/serverFarms');
    expect(element.textContent).toContain('Microsoft.Storage');
    expect(element.textContent).toContain('Private endpoints (1)');
    expect(element.textContent).toContain('Network interfaces (1)');
    const endpointButton = Array.from(element.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === 'storage-pe');
    expect(endpointButton).toBeDefined();
    endpointButton?.click();
    expect(graph.getResourceDetails).toHaveBeenCalledWith('/pe/storage');
  });

  it('reports an unavailable referenced resource', () => {
    graph.getResourceDetails.and.returnValue(of(null));
    component.openResourceDetails('/vm/external');
    fixture.detectChanges();

    expect(component.detailsError).toContain('unavailable');
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent)
      .toContain('unavailable');
  });

  it('maps subnets into selectable subnet resources', () => {
    expect(component.subnetSelectionResources(hubVnet)).toEqual([
      {
        id: `${hubVnet.id}/subnets/frontend`,
        type: 'Microsoft.Network/virtualNetworks/subnets',
        name: 'frontend',
        resourceGroup: 'network'
      },
      {
        id: `${hubVnet.id}/subnets/backend`,
        type: 'Microsoft.Network/virtualNetworks/subnets',
        name: 'backend',
        resourceGroup: 'network'
      }
    ]);
  });

  it('shows an error when the topology query fails', () => {
    spyOn(console, 'error');
    graph.getNetworkTopologies.and.returnValue(throwError(() => new Error('denied')));
    component.loadTopologies();

    expect(component.error).toBe('denied');
    expect(component.loading).toBeFalse();
  });
});
