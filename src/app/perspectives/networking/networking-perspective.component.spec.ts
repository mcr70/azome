import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, of, throwError } from 'rxjs';
import {
  NetworkingInventoryResource,
  ResourceGraphService
} from '@services/azure/resource-graph.service';
import { ResourceGraphApiService } from '@services/azure/resource-graph-api.service';
import { ResourceDetailPanelService, ResourcePanelConfig } from '@services/azome/resource-detail-panel.service';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { ResourceSelectionService } from '@services/azome/resource-selection.service';
import perspectives from '../../../../public/config/perspectives.json';
import { DnsGraphResource, DnsRecordSet, DnsResource } from './dns-view.service';
import { NetworkingPerspectiveComponent } from './networking-perspective.component';

describe('NetworkingPerspectiveComponent', () => {
  it('lists DNS zones and resolver without adding DNS child resources to topology', () => {
    const config = perspectives as {
      networking: { tabs: Array<{ id: string; query?: { kql: string } }> };
    };
    const categories = config.networking.tabs.find((tab) => tab.id === 'categories');
    const kql = categories?.query?.kql ?? '';
    const topologyRole = kql.split('topologyRole = case(')[1] ?? '';

    expect(kql).toContain("'microsoft.network/dnszones'");
    expect(kql).toContain("'microsoft.network/privatednszones'");
    expect(kql).toContain("'microsoft.network/dnsresolvers'");
    expect(kql).not.toContain('dnsforwardingrulesets');
    expect(kql).not.toContain('dnsresolvers/inboundendpoints');
    expect(kql).not.toContain('dnszones/A');
    expect(topologyRole).not.toMatch(/dns/i);
  });

  let fixture: ComponentFixture<NetworkingPerspectiveComponent>;
  let component: NetworkingPerspectiveComponent;
  let graph: jasmine.SpyObj<ResourceGraphService>;
  let panels: jasmine.SpyObj<ResourceDetailPanelService>;
  let panelState: BehaviorSubject<ResourcePanelConfig[]>;
  const vnetId = '/subscriptions/test/resourceGroups/network/providers/Microsoft.Network/virtualNetworks/hub';
  const subnetId = `${vnetId}/subnets/frontend`;
  const peeringId = `${vnetId}/virtualNetworkPeerings/to-spoke`;
  const remoteVnetId = '/subscriptions/test/resourceGroups/remote/providers/Microsoft.Network/virtualNetworks/spoke';
  const nsgId = '/subscriptions/test/resourceGroups/security/providers/Microsoft.Network/networkSecurityGroups/frontend-nsg';
  const routeId = '/subscriptions/test/resourceGroups/routes/providers/Microsoft.Network/routeTables/frontend-rt';
  const natId = '/subscriptions/test/resourceGroups/edge/providers/Microsoft.Network/natGateways/frontend-nat';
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
        addressSpace: { addressPrefixes: ['10.0.0.0/16'] },
        virtualNetworkPeerings: [{
          name: 'to-spoke',
          properties: {
            peeringState: 'Connected',
            remoteVirtualNetwork: { id: remoteVnetId }
          }
        }],
        subnets: [{
          id: subnetId,
          name: 'frontend',
          properties: {
            addressPrefix: '10.0.1.0/24',
            networkSecurityGroup: { id: nsgId },
            routeTable: { id: routeId },
            natGateway: { id: natId },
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
    panelState = new BehaviorSubject<ResourcePanelConfig[]>([]);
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
          card: { actions: ['vnetGraph', 'details'], metadata: ['resourceGroup', 'location'] },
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
    catalog.getEntry.and.callFake((type) => of({
      icon: 'network',
      category: 'Networking',
      actions: type?.toLowerCase() === 'microsoft.network/virtualnetworks' ? ['vnetGraph'] : undefined,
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
    expect(graph.executeObjectQuery).toHaveBeenCalledWith('network query', true);
    expect(graph.executeObjectQuery.calls.count()).toBe(2);
    expect(graph.executeObjectQuery.calls.argsFor(1)[0]).toContain('microsoft.network/dnszones');
    expect(component.resources.map((resource) => resource.name)).toEqual(['hub', 'storage-pe']);
    expect(component.topologies[0].subnets[0].networkInterfaces[0].name).toBe('app-nic');
    component.selectTab('topology');
    component.selectTab('categories');
    expect(graph.executeObjectQuery).toHaveBeenCalledTimes(2);
  });

  it('loads resolver relationships and opens the original Resource Graph resource object', () => {
    const resolverId = [
      '/subscriptions/test/resourceGroups/dns/providers/Microsoft.Network',
      'dnsResolvers/resolver'
    ].join('/');
    const resolver: DnsGraphResource = {
      id: resolverId,
      name: 'resolver',
      type: 'Microsoft.Network/dnsResolvers',
      resourceGroup: 'dns',
      subscriptionId: 'test',
      properties: {
        dnsResolverState: 'Connected',
        originalResolverSetting: { preserveThisValue: true }
      }
    };
    const inbound: DnsGraphResource = {
      id: `${resolverId}/inboundEndpoints/inbound`,
      name: 'inbound',
      type: 'Microsoft.Network/dnsResolvers/inboundEndpoints',
      resourceGroup: 'dns',
      subscriptionId: 'test',
      properties: {
        ipConfigurations: [{ privateIpAddress: '10.0.0.4' }],
        originalEndpointSetting: { preserveThisValue: true }
      }
    };
    const outbound: DnsGraphResource = {
      id: `${resolverId}/outboundEndpoints/outbound`,
      name: 'outbound',
      type: 'Microsoft.Network/dnsResolvers/outboundEndpoints',
      resourceGroup: 'dns',
      subscriptionId: 'test',
      properties: { subnet: { id: '/subnets/dns-outbound' } }
    };
    const ruleset: DnsGraphResource = {
      id: '/subscriptions/test/resourceGroups/dns/providers/Microsoft.Network/dnsForwardingRulesets/corp',
      name: 'corp',
      type: 'Microsoft.Network/dnsForwardingRulesets',
      resourceGroup: 'dns',
      subscriptionId: 'test',
      properties: { dnsResolverOutboundEndpoints: [{ id: outbound.id }] }
    };
    const rule: DnsGraphResource = {
      id: `${ruleset.id}/forwardingRules/corp`,
      name: 'corp',
      type: 'Microsoft.Network/dnsForwardingRulesets/forwardingRules',
      resourceGroup: 'dns',
      subscriptionId: 'test',
      properties: { domainName: 'corp.example.com.' }
    };
    const link: DnsGraphResource = {
      id: `${ruleset.id}/virtualNetworkLinks/spoke`,
      name: 'spoke',
      type: 'Microsoft.Network/dnsForwardingRulesets/virtualNetworkLinks',
      resourceGroup: 'dns',
      subscriptionId: 'test',
      properties: { virtualNetwork: { id: '/virtualNetworks/spoke' } }
    };
    graph.executeObjectQuery.and.returnValue(of([
      resolver,
      inbound,
      outbound,
      ruleset,
      rule,
      link
    ]));

    component.loadDnsResources();

    const query = graph.executeObjectQuery.calls.mostRecent().args[0] as string;
    expect(query).toContain('microsoft.network/dnsresolvers/inboundendpoints');
    expect(query).toContain('microsoft.network/dnsresolvers/outboundendpoints');
    expect(query).toContain('microsoft.network/dnsforwardingrulesets/forwardingrules');
    expect(query).toContain('microsoft.network/dnsforwardingrulesets/virtualnetworklinks');
    expect(query).not.toContain('| project');
    expect(component.dnsResources.map((resource) => resource.dnsGroup))
      .toEqual(['DNS resolvers']);
    expect(component.dnsResolverRelatedResources.map((resource) => resource.id))
      .toEqual([inbound.id, outbound.id, ruleset.id, rule.id, link.id]);

    component.openResourceDetails(inbound.id);

    const openedResource = panels.openPanel.calls.mostRecent().args[0];
    expect(openedResource).toBe(inbound);
    expect(openedResource.properties).toBe(inbound.properties);
    expect(openedResource.properties.originalEndpointSetting.preserveThisValue).toBeTrue();
    expect(graph.getResourceDetails).not.toHaveBeenCalled();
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
    const endpointGroup = content.querySelector<HTMLElement>('[aria-label="Private endpoints"]')!;
    expect(endpointGroup.querySelector('.group-toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(endpointGroup.querySelector('.resource-grid')?.hasAttribute('hidden')).toBeFalse();
    expect(endpointGroup.textContent).toContain('storage-pe');
  });

  it('replaces quick links with control cards when a subnet is expanded', () => {
    component.selectTab('topology');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const header = element.querySelector<HTMLElement>('.subnet-controls')!;
    const counts = element.querySelector<HTMLElement>('.subnet-header .subnet-counts')!;
    expect(counts.textContent).toContain('Delegations (1)');
    expect(counts.textContent).toContain('Service endpoints (1)');
    expect(header.textContent).not.toContain('Delegations (1)');
    expect(header.textContent).not.toContain('Service endpoints (1)');

    header.querySelector<HTMLButtonElement>('[aria-label="Show details for NSG frontend-nsg"]')!.click();
    header.querySelector<HTMLButtonElement>('[aria-label="Show details for Route Table frontend-rt"]')!.click();
    header.querySelector<HTMLButtonElement>('[aria-label="Show details for NAT gateway frontend-nat"]')!.click();
    expect(graph.getResourceDetails).toHaveBeenCalledWith(nsgId);
    expect(graph.getResourceDetails).toHaveBeenCalledWith(routeId);
    expect(graph.getResourceDetails).toHaveBeenCalledWith(natId);
    expect(element.querySelector('.subnet-toggle')?.getAttribute('aria-expanded')).toBe('false');

    element.querySelector<HTMLButtonElement>('.subnet-toggle')!.click();
    fixture.detectChanges();
    const controls = element.querySelector<HTMLElement>('[aria-label="Network controls"]')!;
    expect(controls.querySelectorAll('app-resource-card').length).toBe(3);
    expect(controls.querySelector('.group-toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelector('.subnet-controls')).toBeNull();
    expect(element.querySelector('.subnet-settings')).toBeNull();
    expect(counts.textContent).toContain('Service endpoints (1)');
    controls.querySelector<HTMLButtonElement>('[aria-label="Show details for frontend-rt"]')!.click();
    expect(graph.getResourceDetails).toHaveBeenCalledWith(routeId);
    controls.querySelector<HTMLButtonElement>('[aria-label="Select frontend-nsg"]')!.click();
    expect(TestBed.inject(ResourceSelectionService).selectedResources).toEqual([{
      id: nsgId,
      name: 'frontend-nsg',
      type: 'Microsoft.Network/networkSecurityGroups',
      resourceGroup: 'security'
    }]);

    element.querySelector<HTMLButtonElement>('.subnet-toggle')!.click();
    fixture.detectChanges();
    expect(element.querySelector('.subnet-controls')).not.toBeNull();
  });

  it('shows an empty resource state and retains settings counts when no resources are attached', () => {
    const subnet = component.topologies[0].subnets[0];
    subnet.networkSecurityGroupId = null;
    subnet.networkSecurityGroupName = null;
    subnet.routeTableId = null;
    subnet.routeTableName = null;
    subnet.natGateway = null;
    subnet.privateEndpoints = [];
    subnet.networkInterfaces = [];
    component.selectTab('topology');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.subnet-toggle')!.click();
    fixture.detectChanges();

    expect(element.querySelector('.subnet-header .subnet-counts')?.textContent)
      .toContain('Service endpoints (1)');
    expect(element.querySelector('.subnet-settings')).toBeNull();
    expect(element.querySelector('.empty-message')?.textContent)
      .toContain('No supported associated resources found');
  });

  it('opens groups of ten resources but initially closes groups of eleven', () => {
    const subnet = component.topologies[0].subnets[0];
    subnet.privateEndpoints = Array.from({ length: 10 }, (_, index) => ({
      id: `/pe/${index}`,
      name: `pe-${index}`,
      resourceGroup: 'private',
      networkInterfaces: []
    }));
    subnet.networkInterfaces = Array.from({ length: 11 }, (_, index) => ({
      id: `/nic/${index}`,
      name: `nic-${index}`,
      resourceGroup: 'compute',
      virtualMachine: null,
      privateIpAddresses: []
    }));
    component.selectTab('topology');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.subnet-toggle')?.getAttribute('aria-expanded')).toBe('false');
    element.querySelector<HTMLButtonElement>('.subnet-toggle')!.click();
    fixture.detectChanges();
    expect(element.querySelector('[aria-label="Private endpoints"] .group-toggle')
      ?.getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelector('[aria-label="Network interfaces"] .group-toggle')
      ?.getAttribute('aria-expanded')).toBe('false');

    component.onFilterChange('nic-1');
    fixture.detectChanges();
    expect(element.querySelector('[aria-label="Network interfaces"] .group-toggle')
      ?.getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelector('.subnet-controls')).toBeNull();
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

  it('opens DNS record details from the loaded ARM record set', () => {
    const zoneId = [
      '/subscriptions/test/resourceGroups/dns/providers/Microsoft.Network',
      'privateDnsZones/internal.test'
    ].join('/');
    const zone: DnsResource = {
      id: zoneId,
      name: 'internal.test',
      type: 'Microsoft.Network/privateDnsZones',
      dnsGroup: 'Private DNS zones',
      resourceGroup: 'dns',
      subscriptionId: 'test',
      location: 'global',
      properties: {}
    };
    const record: DnsRecordSet = {
      id: `${zone.id}/A/api`,
      name: 'api',
      type: 'Microsoft.Network/privateDnsZones/A',
      properties: {
        ttl: 300,
        aRecords: [{ ipv4Address: '10.0.0.4' }]
      }
    };

    component.openDnsRecordDetails({ zone, record });

    expect(panels.openPanel).toHaveBeenCalledWith(jasmine.objectContaining({
      id: record.id,
      name: 'api.internal.test',
      type: record.type,
      location: zone.location,
      resourceGroup: zone.resourceGroup,
      properties: record.properties
    }));
    expect(graph.getResourceDetails).not.toHaveBeenCalled();
  });

  it('opens the VNet and directional peering overviews from the cached inventory', () => {
    component.selectTab('topology');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    element.querySelector<HTMLButtonElement>('[aria-label="Show details for hub"]')!.click();
    expect(panels.openPanel).toHaveBeenCalledWith(jasmine.objectContaining({
      id: vnetId,
      type: 'Microsoft.Network/virtualNetworks'
    }));

    element.querySelector<HTMLButtonElement>('[aria-label="Show details for peering to-spoke"]')!.click();
    expect(panels.openPanel).toHaveBeenCalledWith(jasmine.objectContaining({
      id: peeringId,
      name: 'to-spoke',
      type: 'Microsoft.Network/virtualNetworks/virtualNetworkPeerings',
      resourceGroup: 'network',
      properties: jasmine.objectContaining({
        remoteVirtualNetwork: { id: remoteVnetId },
        peeringState: 'Connected'
      })
    }));
    expect(graph.getResourceDetails).not.toHaveBeenCalled();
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

  it('shows a linked NIC under its private endpoint with selectable NIC details and addresses', () => {
    const endpoint = inventory[1];
    const nic = inventory[2];
    graph.executeObjectQuery.and.returnValue(of([
      inventory[0],
      { ...endpoint, properties: { ...endpoint.properties, networkInterfaces: [{ id: '/NIC/APP' }] } },
      {
        ...nic,
        properties: {
          ...nic.properties,
          ipConfigurations: [{ properties: { subnet: { id: subnetId }, privateIPAddress: '10.0.1.4' } }]
        }
      }
    ]));
    component.refresh();
    component.selectTab('topology');
    component.onFilterChange('app-nic');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const endpointCard = element.querySelector<HTMLElement>('[data-resource-id="/pe/storage"]')!;

    expect(endpointCard.textContent).toContain('NIC: app-nic');
    expect(endpointCard.textContent).toContain('10.0.1.4');
    expect(endpointCard.textContent).toContain('VM: web');
    expect(element.querySelector('[aria-label="Network interfaces"]')).toBeNull();
    expect(element.querySelector('[aria-label="Other network interfaces"]')).toBeNull();
    endpointCard.querySelector<HTMLButtonElement>('[aria-label="Show details for network interface app-nic"]')!.click();
    expect(panels.openPanel).toHaveBeenCalledWith(jasmine.objectContaining({ id: '/nic/app' }));
    endpointCard.querySelector<HTMLInputElement>('[aria-label="Select network interface app-nic"]')!.click();
    expect(TestBed.inject(ResourceSelectionService).selectedResources).toEqual([{
      id: '/nic/app',
      name: 'app-nic',
      type: 'Microsoft.Network/networkInterfaces',
      resourceGroup: 'compute'
    }]);
  });

  it('shows load balancers and gateways at their explicit subnet or VNet backend relationship', () => {
    const internal: NetworkingInventoryResource = {
      id: '/lb/internal',
      name: 'internal-lb',
      type: 'Microsoft.Network/loadBalancers',
      resourceGroup: 'edge',
      location: 'westeurope',
      category: 'Load balancing',
      topologyRole: 'loadBalancer',
      properties: {
        frontendIPConfigurations: [{
          name: 'private-front',
          properties: { subnet: { id: subnetId }, privateIPAddress: '10.0.1.10' }
        }]
      }
    };
    const gateway: NetworkingInventoryResource = {
      id: '/gateway/app',
      name: 'app-gateway',
      type: 'Microsoft.Network/applicationGateways',
      resourceGroup: 'edge',
      location: 'westeurope',
      category: 'Load balancing',
      topologyRole: 'gateway',
      properties: { gatewayIPConfigurations: [{ properties: { subnet: { id: subnetId } } }] }
    };
    const publicLb: NetworkingInventoryResource = {
      id: '/lb/public',
      name: 'public-lb',
      type: 'Microsoft.Network/loadBalancers',
      resourceGroup: 'edge',
      location: 'westeurope',
      category: 'Load balancing',
      topologyRole: 'loadBalancer',
      properties: {
        backendAddressPools: [{
          properties: { loadBalancerBackendAddresses: [{ properties: { virtualNetwork: { id: vnetId } } }] }
        }]
      }
    };
    graph.executeObjectQuery.and.returnValue(of([...inventory, internal, gateway, publicLb]));
    component.refresh();
    component.selectTab('topology');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[aria-label="Load balancers (backend associations)"]')?.textContent)
      .toContain('public-lb');

    element.querySelector<HTMLButtonElement>('.subnet-toggle')!.click();
    fixture.detectChanges();
    const loadBalancers = element.querySelector<HTMLElement>('[aria-label="Load balancers"]')!;
    const gateways = element.querySelector<HTMLElement>('[aria-label="Gateways and firewalls"]')!;
    expect(loadBalancers.textContent).toContain('10.0.1.10');
    expect(gateways.textContent).toContain('app-gateway');
    gateways.querySelector<HTMLButtonElement>('[aria-label="Show details for app-gateway"]')!.click();
    expect(panels.openPanel).toHaveBeenCalledWith(jasmine.objectContaining({ id: '/gateway/app' }));

    component.onFilterChange('private-front');
    expect(component.filteredTopologies[0]?.subnets[0].name).toBe('frontend');
    component.onFilterChange('app-gateway');
    expect(component.filteredTopologies[0]?.subnets[0].name).toBe('frontend');
    component.onFilterChange('application gateway');
    expect(component.filteredTopologies[0]?.subnets[0].name).toBe('frontend');
  });

  it('finds attached resources and keeps their VNet and subnet visible', () => {
    component.selectTab('topology');
    component.onFilterChange('app-nic');
    fixture.detectChanges();
    expect(component.filteredTopologies[0].name).toBe('hub');
    expect(component.filteredTopologies[0].subnets[0].name).toBe('frontend');
    expect((fixture.nativeElement as HTMLElement).querySelector('.subnet-toggle')
      ?.getAttribute('aria-expanded')).toBe('true');
    expect((fixture.nativeElement as HTMLElement).querySelector('.subnet-controls')).toBeNull();
  });

  it('searches VNet, subnet, peering and attachment fields while preserving context', () => {
    const topology = component.topologies[0];
    const frontend = topology.subnets[0];
    topology.subnets.push({
      ...frontend,
      name: 'backend',
      resource: { ...frontend.resource, id: `${vnetId}/subnets/backend`, name: 'backend' },
      addressPrefixes: ['10.0.2.0/24'],
      networkSecurityGroupId: null,
      networkSecurityGroupName: null,
      routeTableId: null,
      routeTableName: null,
      natGateway: null,
      privateEndpoints: [],
      networkInterfaces: []
    });

    for (const query of ['westeurope', '10.0.0.0/16', 'spoke', 'to-spoke', 'virtual network']) {
      component.onFilterChange(query);
      expect(component.filteredTopologies[0]?.subnets.length).withContext(query).toBe(2);
    }

    for (const query of [
      '10.0.1.0/24',
      'compute app-nic',
      'networkinterfaces',
      'private endpoint',
      'security frontend-nsg',
      'edge frontend-nat'
    ]) {
      component.onFilterChange(query);
      expect(component.filteredTopologies[0]?.subnets.map((subnet) => subnet.name))
        .withContext(query).toEqual(['frontend']);
    }

    component.onFilterChange('westeurope !storage-pe');
    expect(component.filteredTopologies[0]?.subnets.map((subnet) => subnet.name)).toEqual(['backend']);
    component.onFilterChange('nonexistent');
    expect(component.filteredTopologies).toEqual([]);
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

  it('opens the full-page graph from a VNet category card and returns to categories', async () => {
    const element = fixture.nativeElement as HTMLElement;
    const graphButton = element.querySelector<HTMLButtonElement>('.vnet-graph-action')!;

    expect(graphButton.getAttribute('aria-label')).toBe('Open graph for hub');
    graphButton.click();
    fixture.detectChanges();

    expect(component.activeTab).toBe('graph');
    expect(element.querySelector('app-vnet-graph')).not.toBeNull();
    expect(element.querySelector('#vnet-graph-title')?.textContent).toContain('Single VNet: hub');
    expect(element.querySelector('.graph-viewport')?.getAttribute('aria-label'))
      .toBe('Scrollable VNet association graph');

    const resourceButton = element.querySelector<HTMLButtonElement>(
      '.graph-node[aria-label*="hub. Microsoft.Network/virtualNetworks."] .graph-node-details button'
    )!;
    resourceButton.click();
    expect(panels.openPanel).toHaveBeenCalledWith(jasmine.objectContaining({
      id: vnetId,
      type: 'Microsoft.Network/virtualNetworks'
    }));

    element.querySelector<HTMLButtonElement>('.back-button')!.click();
    fixture.detectChanges();
    await Promise.resolve();

    expect(component.activeTab).toBe('categories');
    expect(element.querySelector('app-vnet-graph')).toBeNull();
  });

  it('derives graph scope from mixed selections, supports explicit all-VNet scope, and keeps empty selection empty', () => {
    const selection = TestBed.inject(ResourceSelectionService);
    selection.clear();
    component.selectTab('graph');
    fixture.detectChanges();

    expect(component.graphTopologies.length).toBe(0);
    expect(component.graphScopeLabel).toBe('No VNets selected');

    selection.select({
      id: vnetId,
      type: 'Microsoft.Network/virtualNetworks',
      name: 'hub',
      resourceGroup: 'network'
    });
    selection.select({
      id: '/pe/storage',
      type: 'Microsoft.Network/privateEndpoints',
      name: 'storage-pe',
      resourceGroup: 'private'
    });
    fixture.detectChanges();

    expect(component.graphTopologies.map((item) => item.id)).toEqual([vnetId]);
    expect(component.graphScopeLabel).toBe('1 selected VNet');
    expect(component.graphScopeNote).toContain('Ignoring 1 selected non-VNet resource');

    component.showAllVnetsInGraph();
    fixture.detectChanges();
    expect(component.graphScopeMode).toBe('all');
    expect(component.graphScopeLabel).toBe('All VNets (1)');
    selection.clear();
  });

  it('opens the graph from the topology VNet header and returns to topology', () => {
    component.selectTab('topology');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const headerAction = element.querySelector<HTMLButtonElement>('.network-header .vnet-graph-action')!;

    headerAction.click();
    fixture.detectChanges();

    expect(component.activeTab).toBe('graph');
    expect(element.querySelector('.back-button')?.textContent).toContain('Back to Topology');

    element.querySelector<HTMLButtonElement>('.back-button')!.click();
    fixture.detectChanges();
    expect(component.activeTab).toBe('topology');
  });

  it('resets return view after returning so reopening the graph tab targets the latest tab', () => {
    component.selectTab('graph');
    fixture.detectChanges();
    expect(component.graphBackLabel).toBe('Back to Categories');

    component.returnFromVnetGraph();
    fixture.detectChanges();
    expect(component.activeTab).toBe('categories');

    component.selectTab('topology');
    component.selectTab('graph');
    fixture.detectChanges();
    expect(component.graphBackLabel).toBe('Back to Topology');

    component.returnFromVnetGraph();
    fixture.detectChanges();
    expect(component.activeTab).toBe('topology');
  });

  it('keeps the full-page graph and pinned resource panels present together', () => {
    panelState.next([{
      id: 'pinned-panel',
      resource: { id: vnetId, name: 'hub', type: 'Microsoft.Network/virtualNetworks' },
      pinned: true,
      createdAt: 1
    }]);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('.vnet-graph-action')!.click();
    fixture.detectChanges();

    expect(element.querySelector('app-vnet-graph')).not.toBeNull();
    expect(element.querySelector('.pinned-panel-slots app-resource-detail-pane')).not.toBeNull();
  });
});
