import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { AzureResourceDetail, NetworkTopology } from '@services/azure/resource-graph.service';
import { VnetGraphComponent } from './vnet-graph.component';

describe('VnetGraphComponent', () => {
  let fixture: ComponentFixture<VnetGraphComponent>;
  let component: VnetGraphComponent;

  const hubId = '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/virtualNetworks/hub';
  const spokeId = '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/virtualNetworks/spoke';
  const sharedNsgId = '/subscriptions/test/resourceGroups/sec/providers/Microsoft.Network/networkSecurityGroups/shared-nsg';

  const topology: NetworkTopology = {
    id: hubId,
    name: 'hub',
    resourceGroup: 'net',
    location: 'westeurope',
    addressPrefixes: ['10.0.0.0/16'],
    subnets: [],
    peerings: [],
    backendLoadBalancers: []
  };

  beforeEach(async () => {
    const catalog = jasmine.createSpyObj<ResourceCatalogService>('ResourceCatalogService', ['getEntry']);
    catalog.getEntry.and.returnValue(of({
      icon: 'network',
      category: 'Networking',
      capabilities: { metrics: false, logs: false }
    }));

    await TestBed.configureTestingModule({
      imports: [VnetGraphComponent],
      providers: [{ provide: ResourceCatalogService, useValue: catalog }]
    }).compileComponents();
    fixture = TestBed.createComponent(VnetGraphComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('topology', topology);
    fixture.detectChanges();
  });

  it('shows only resource kinds present in the current scope and keeps relationship key separate', () => {
    const element = fixture.nativeElement as HTMLElement;

    expect(component.legend.map((entry) => entry.kind)).toEqual(['vnet']);
    expect(element.querySelectorAll('.kind-legend-list .kind-toggle').length).toBe(1);
    expect(element.querySelector<HTMLDetailsElement>('.legend')?.open).toBeFalse();
    expect(element.querySelector('.relationship-key')?.textContent).toContain('contains');
    expect(element.textContent).toContain('no subnets or supported associations');
  });

  it('toggles legend filters without mutating graph data and restores visibility on relationship select', () => {
    const data = topologyWithSharedNat(topology);
    const natId = '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/natGateways/shared-nat';
    fixture.componentRef.setInput('topology', data);
    fixture.componentRef.setInput('inventory', [{
      id: natId,
      name: 'shared-nat',
      type: 'Microsoft.Network/natGateways',
      resourceGroup: 'net'
    }]);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const nodeCountBefore = component.graph.nodes.length;

    const natToggle = [...element.querySelectorAll<HTMLButtonElement>('.kind-toggle')]
      .find((button) => button.textContent?.includes('NAT Gateway'))!;
    natToggle.click();
    fixture.detectChanges();

    expect(natToggle.classList).toContain('is-inactive');
    expect(natToggle.getAttribute('aria-pressed')).toBe('false');
    expect(element.querySelector('.graph-node[aria-label*="shared-nat"]')).toBeNull();
    expect(component.graph.nodes.length).toBe(nodeCountBefore);

    const relationshipList = element.querySelector<HTMLDetailsElement>('.keyboard-relationships')!;
    relationshipList.querySelector('summary')!.click();
    fixture.detectChanges();
    const natRelation = [...relationshipList.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes('shared-nat'))!;
    expect(natRelation.textContent).toContain('(hidden)');

    natRelation.click();
    fixture.detectChanges();

    expect(component.isKindHidden('natGateway')).toBeFalse();
    expect(element.querySelector('.graph-node[aria-label*="shared-nat"]')?.classList)
      .toContain('is-highlighted');
  });

  it('opens resource details only from the dedicated info control', () => {
    const selected = jasmine.createSpy('resourceSelected');
    component.resourceSelected.subscribe(selected);
    const info = (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.graph-node-details button')!;

    info.click();

    expect(selected).toHaveBeenCalledWith(topology.id);
  });

  it('highlights all immediate relationships and neighbors when a resource card is selected', () => {
    fixture.componentRef.setInput('topology', topologyWithTwoPeerings(topology));
    fixture.detectChanges();
    const nodes = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.graph-node')];
    const firstPeering = nodes.find((node) => node.getAttribute('aria-label')?.includes('to-spoke'))!;

    firstPeering.querySelector<HTMLButtonElement>('.graph-node-select')!.click();
    fixture.detectChanges();

    expect(firstPeering.classList).toContain('is-highlighted');
    expect(nodes.find((node) => node.classList.contains('vnet-node'))?.classList)
      .toContain('is-highlighted');
    expect(nodes.find((node) => node.getAttribute('aria-label')?.includes('to-hub'))?.classList)
      .toContain('is-dimmed');
    expect(component.highlightedEdgeIds.size).toBe(1);
  });

  it('highlights the shared NAT Gateway and all three directly connected subnets within one VNet', () => {
    fixture.componentRef.setInput('topology', topologyWithSharedNat(topology));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const natCard = element.querySelector<HTMLElement>('.graph-node[aria-label*="shared-nat"]')!;

    natCard.querySelector<HTMLButtonElement>('.graph-node-select')!.click();
    fixture.detectChanges();

    expect(element.querySelectorAll('.subnet-node.is-highlighted').length).toBe(3);
    expect(natCard.classList).toContain('is-highlighted');
    expect(component.highlightedEdgeIds.size).toBe(3);
  });

  it('marks peer occurrences of a shared resource across VNet clusters and highlights one cluster from relationship list', () => {
    const spokeTopology: NetworkTopology = {
      id: spokeId,
      name: 'spoke',
      resourceGroup: 'net',
      location: 'westeurope',
      addressPrefixes: ['10.1.0.0/16'],
      peerings: [],
      backendLoadBalancers: [],
      subnets: [{
        name: 'worker',
        resource: {
          id: `${spokeId}/subnets/worker`,
          name: 'worker',
          type: 'Microsoft.Network/virtualNetworks/subnets'
        },
        addressPrefixes: ['10.1.1.0/24'],
        networkSecurityGroupId: sharedNsgId,
        networkSecurityGroupName: 'shared-nsg',
        routeTableId: null,
        natGateway: null,
        delegations: [],
        serviceEndpoints: [],
        privateEndpoints: [],
        networkInterfaces: [],
        loadBalancers: [],
        gateways: []
      }]
    };
    const hubWithNsg: NetworkTopology = {
      ...topology,
      subnets: [{
        name: 'app',
        resource: {
          id: `${hubId}/subnets/app`,
          name: 'app',
          type: 'Microsoft.Network/virtualNetworks/subnets'
        },
        addressPrefixes: ['10.0.1.0/24'],
        networkSecurityGroupId: sharedNsgId,
        networkSecurityGroupName: 'shared-nsg',
        routeTableId: null,
        natGateway: null,
        delegations: [],
        serviceEndpoints: [],
        privateEndpoints: [],
        networkInterfaces: [],
        loadBalancers: [],
        gateways: []
      }]
    };
    const inventory: AzureResourceDetail[] = [{
      id: sharedNsgId,
      name: 'shared-nsg',
      type: 'Microsoft.Network/networkSecurityGroups',
      resourceGroup: 'sec'
    }];

    fixture.componentRef.setInput('topologies', [hubWithNsg, spokeTopology]);
    fixture.componentRef.setInput('inventory', inventory);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const sharedCards = [...element.querySelectorAll<HTMLElement>('.graph-node[aria-label*="shared-nsg"]')];
    expect(sharedCards.length).toBe(2);
    expect(element.textContent).toContain('Shared · used in 2 VNets');
    expect(element.querySelector('.graph-summary')?.textContent).toContain('5 unique resources across 2 VNets');

    const selected = jasmine.createSpy('resourceSelected');
    component.resourceSelected.subscribe(selected);
    sharedCards[0].querySelector<HTMLButtonElement>('.graph-node-details button')!.click();
    sharedCards[1].querySelector<HTMLButtonElement>('.graph-node-details button')!.click();
    expect(selected.calls.allArgs()).toEqual([[sharedNsgId], [sharedNsgId]]);

    sharedCards[0].querySelector<HTMLButtonElement>('.graph-node-select')!.click();
    fixture.detectChanges();
    expect(sharedCards[0].classList).toContain('is-highlighted');
    expect(sharedCards[1].classList).toContain('is-shared-peer');

    const relationshipList = element.querySelector<HTMLDetailsElement>('.keyboard-relationships')!;
    relationshipList.querySelector('summary')!.click();
    fixture.detectChanges();
    const spokeRelation = [...relationshipList.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes('[spoke] worker is associated with shared-nsg'))!;
    spokeRelation.click();
    fixture.detectChanges();

    const highlightedNsg = element.querySelectorAll('.graph-node.is-highlighted[aria-label*="shared-nsg"]');
    expect(highlightedNsg.length).toBe(1);
    expect(element.querySelector('.graph-node.is-shared-peer')).toBeNull();
  });

  it('clears card and edge highlights when the graph background is clicked', () => {
    fixture.componentRef.setInput('topology', topologyWithTwoPeerings(topology));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const card = element.querySelector<HTMLButtonElement>('.graph-node-select')!;
    const cy = component['renderer']['cy']!;

    card.click();
    fixture.detectChanges();
    expect(element.querySelector('.graph-node.is-highlighted')).not.toBeNull();
    expect(cy.edges('.is-highlighted').length).toBeGreaterThan(0);

    cy.emit('tap');
    fixture.detectChanges();

    expect(component.highlightedNodeIds.size).toBe(0);
    expect(component.highlightedEdgeIds.size).toBe(0);
    expect(element.querySelector('.graph-node.is-highlighted, .graph-node.is-dimmed')).toBeNull();
    expect(cy.edges('.is-highlighted, .is-dimmed').length).toBe(0);
  });

  it('renders multiple private endpoints inside one compact group card without moving other clusters', () => {
    const data = topologyWithPrivateEndpoints(topology, 3);
    const spoke: NetworkTopology = {
      id: spokeId,
      name: 'spoke',
      resourceGroup: 'net',
      location: 'westeurope',
      addressPrefixes: ['10.1.0.0/16'],
      subnets: [],
      peerings: [],
      backendLoadBalancers: []
    };
    fixture.componentRef.setInput('topologies', [data.topology, spoke]);
    fixture.componentRef.setInput('inventory', data.inventory);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const groupToggle = element.querySelector<HTMLButtonElement>('.private-endpoint-group-toggle')!;
    const spokeBox = [...element.querySelectorAll<HTMLElement>('.vnet-cluster-box')]
      .find((box) => box.textContent?.includes('spoke'))!;
    const spokeTopBefore = spokeBox.style.top;
    const layoutHeightBefore = component.layout.height;

    expect(groupToggle.textContent).toContain('Private endpoints (3)');
    expect(groupToggle.getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelectorAll('.private-endpoint-node').length).toBe(0);
    expect(element.querySelectorAll('.private-endpoint-row').length).toBe(0);

    groupToggle.click();
    fixture.detectChanges();

    expect(groupToggle.getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelectorAll('.private-endpoint-node').length).toBe(0);
    expect(element.querySelectorAll('.private-endpoint-row').length).toBe(3);
    expect(spokeBox.style.top).toBe(spokeTopBefore);
    expect(component.layout.height).toBe(layoutHeightBefore);

    const selected = jasmine.createSpy('resourceSelected');
    component.resourceSelected.subscribe(selected);
    const secondRow = element.querySelectorAll<HTMLElement>('.private-endpoint-row')[1];
    secondRow.querySelector<HTMLButtonElement>('.endpoint-row-select')!.click();
    fixture.detectChanges();
    expect(secondRow.classList).toContain('is-highlighted');
    secondRow.querySelector<HTMLButtonElement>('.endpoint-row-details button')!.click();
    expect(selected).toHaveBeenCalledWith(data.inventory[1].id);
  });

  it('keeps a single private endpoint as a normal resource card', () => {
    const data = topologyWithPrivateEndpoints(topology, 1);
    fixture.componentRef.setInput('topology', data.topology);
    fixture.componentRef.setInput('inventory', data.inventory);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.private-endpoint-group-card')).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.private-endpoint-node').length).toBe(1);
  });

  it('selects subnet and endpoint group when the group connector edge is tapped', () => {
    const data = topologyWithPrivateEndpoints(topology, 3);
    fixture.componentRef.setInput('topology', data.topology);
    fixture.componentRef.setInput('inventory', data.inventory);
    fixture.detectChanges();

    const cy = component['renderer']['cy']!;
    const groupEdge = cy.edges('[?isGroupConnector]')[0];
    groupEdge.emit('tap');
    fixture.detectChanges();

    expect(component.highlightedGroupIds.size).toBe(1);
    expect(component.highlightedEndpointNodeId).toBeNull();
    expect(component.highlightedEdgeIds.has(groupEdge.id())).toBeTrue();
    expect((fixture.nativeElement as HTMLElement).querySelector('.private-endpoint-group-card')?.classList)
      .toContain('is-highlighted');
  });

  it('opens a collapsed endpoint group and scrolls the matching row when selected from relationships', async () => {
    const data = topologyWithPrivateEndpoints(topology, 12);
    fixture.componentRef.setInput('topology', data.topology);
    fixture.componentRef.setInput('inventory', data.inventory);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const relationshipList = element.querySelector<HTMLDetailsElement>('.keyboard-relationships')!;

    expect(relationshipList.open).toBeFalse();
    relationshipList.querySelector('summary')!.click();
    fixture.detectChanges();
    const endpointRelation = [...relationshipList.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes('app is associated with endpoint-10'))!;
    endpointRelation.click();
    fixture.detectChanges();
    await Promise.resolve();

    const row = element.querySelector<HTMLElement>('.private-endpoint-row.is-highlighted')!;
    expect(element.querySelector('.private-endpoint-group-toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(row.textContent).toContain('endpoint-10');
  });

  it('keeps stage scale, scene transform, and Cytoscape zoom aligned across zoom controls', () => {
    fixture.componentRef.setInput('topology', topologyWithTwoPeerings(topology));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const stage = element.querySelector<HTMLElement>('.graph-stage')!;
    const scene = element.querySelector<HTMLElement>('.graph-scene')!;
    const cy = component['renderer']['cy']!;

    const zoomOut = element.querySelector<HTMLButtonElement>('button[aria-label="Zoom out"]')!;
    zoomOut.click();
    fixture.detectChanges();

    expect(component.zoom).toBe(0.85);
    expect(Number.parseFloat(stage.style.width)).toBeCloseTo(component.layout.width * 0.85, 0);
    expect(scene.style.transform).toBe('scale(0.85)');
    expect(cy.zoom()).toBeCloseTo(0.85, 3);

    const fitButton = [...element.querySelectorAll<HTMLButtonElement>('.zoom-action')]
      .find((button) => button.textContent?.includes('Fit to view'))!;
    fitButton.click();
    fixture.detectChanges();
    expect(cy.zoom()).toBeCloseTo(component.zoom, 3);

    const resetButton = [...element.querySelectorAll<HTMLButtonElement>('.zoom-action')]
      .find((button) => button.textContent?.includes('Reset'))!;
    resetButton.click();
    fixture.detectChanges();
    expect(component.zoom).toBe(1);
    expect(cy.zoom()).toBe(1);
  });

  it('keeps the high-DPI canvas viewport-sized and syncs two-axis scroll and resize', () => {
    const originalPixelRatio = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true,
      value: 2
    });

    try {
      fixture.componentRef.setInput('topology', topologyWithLargeGraph(topology, 20, 12));
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;
      const viewport = element.querySelector<HTMLElement>('.graph-viewport')!;
      const stage = element.querySelector<HTMLElement>('.graph-stage')!;
      const cy = component['renderer']['cy']!;
      const canvas = cy.container()!.querySelector('canvas')!;

      expect(Number.parseFloat(cy.container()!.style.width))
        .toBeLessThan(viewport.clientWidth * 2);
      expect(Number.parseFloat(cy.container()!.style.height))
        .toBeLessThan(viewport.clientHeight * 2);
      expect(Number.parseFloat(stage.style.width)).toBeGreaterThan(viewport.clientWidth * 2);
      expect(canvas.width).toBeLessThanOrEqual(viewport.clientWidth * 2 + 2);
      expect(canvas.height).toBeLessThanOrEqual(viewport.clientHeight * 2 + 2);

      viewport.scrollLeft = 260;
      viewport.scrollTop = 320;
      viewport.dispatchEvent(new Event('scroll'));
      fixture.detectChanges();

      expect(cy.pan()).toEqual({ x: -viewport.scrollLeft, y: -viewport.scrollTop });
      const edge = cy.edges()[0];
      edge.emit('tap');
      fixture.detectChanges();
      expect(component.highlightedEdgeIds.has(edge.id())).toBeTrue();
      expect(edge.hasClass('is-highlighted')).toBeTrue();

      viewport.scrollLeft = 0;
      viewport.scrollTop = 0;
      viewport.dispatchEvent(new Event('scroll'));
      viewport.style.width = '360px';
      viewport.style.height = '320px';
      component.onViewportResize();

      expect(cy.pan().x).toBe(0);
      expect(cy.pan().y).toBe(0);
      expect(Number.parseFloat(cy.container()!.style.width)).toBe(viewport.clientWidth);
      expect(Number.parseFloat(cy.container()!.style.height)).toBe(viewport.clientHeight);
    } finally {
      if (originalPixelRatio) {
        Object.defineProperty(window, 'devicePixelRatio', originalPixelRatio);
      }
    }
  });

  it('emits back when the back control is clicked', () => {
    const back = jasmine.createSpy('back');
    component.back.subscribe(back);
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.back-button')!.click();

    expect(back).toHaveBeenCalled();
  });

  it('keeps subnet cards compact while exposing full metadata accessibly', () => {
    fixture.componentRef.setInput('topology', {
      ...topology,
      subnets: [{
        name: 'app',
        resource: {
          id: `${topology.id}/subnets/app`,
          name: 'app',
          type: 'Microsoft.Network/virtualNetworks/subnets'
        },
        addressPrefixes: ['10.0.1.0/24', '10.0.2.0/24'],
        networkSecurityGroupId: null,
        routeTableId: null,
        natGateway: null,
        delegations: ['Microsoft.Web/serverFarms'],
        serviceEndpoints: ['Microsoft.Storage'],
        privateEndpoints: [],
        networkInterfaces: [],
        loadBalancers: [],
        gateways: []
      }]
    });
    fixture.detectChanges();

    const subnetCard = (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.subnet-node')!;
    expect(subnetCard.textContent).toContain('10.0.1.0/24, 10.0.2.0/24');
    expect(subnetCard.textContent).not.toContain('Microsoft.Web/serverFarms');
    expect(subnetCard.getAttribute('aria-label')).toContain('Delegations: Microsoft.Web/serverFarms');
    expect(subnetCard.querySelector('app-resource-type-icon')).not.toBeNull();
  });
});

function topologyWithTwoPeerings(baseTopology: NetworkTopology): NetworkTopology {
  const firstPeeringId = `${baseTopology.id}/virtualNetworkPeerings/to-spoke`;
  const secondPeeringId = `${baseTopology.id}/virtualNetworkPeerings/to-hub`;
  return {
    ...baseTopology,
    peerings: [
      {
        name: 'to-spoke',
        resource: {
          id: firstPeeringId,
          name: 'to-spoke',
          type: 'Microsoft.Network/virtualNetworks/virtualNetworkPeerings'
        },
        remoteVirtualNetworkId: '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/virtualNetworks/spoke',
        remoteVirtualNetworkName: 'spoke',
        peeringState: 'Connected'
      },
      {
        name: 'to-hub',
        resource: {
          id: secondPeeringId,
          name: 'to-hub',
          type: 'Microsoft.Network/virtualNetworks/virtualNetworkPeerings'
        },
        remoteVirtualNetworkId: '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/virtualNetworks/hub2',
        remoteVirtualNetworkName: 'hub2',
        peeringState: 'Connected'
      }
    ]
  };
}

function topologyWithSharedNat(baseTopology: NetworkTopology): NetworkTopology {
  const natGatewayId = '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/natGateways/shared-nat';
  return {
    ...baseTopology,
    subnets: Array.from({ length: 3 }, (_, index) => ({
      name: `nat-subnet-${index + 1}`,
      resource: {
        id: `${baseTopology.id}/subnets/nat-subnet-${index + 1}`,
        name: `nat-subnet-${index + 1}`,
        type: 'Microsoft.Network/virtualNetworks/subnets'
      },
      addressPrefixes: [`10.0.${index + 10}.0/24`],
      networkSecurityGroupId: null,
      routeTableId: null,
      natGateway: { id: natGatewayId, name: 'shared-nat', resourceGroup: 'net' },
      delegations: [],
      serviceEndpoints: [],
      privateEndpoints: [],
      networkInterfaces: [],
      loadBalancers: [],
      gateways: []
    }))
  };
}

function topologyWithPrivateEndpoints(
  baseTopology: NetworkTopology,
  count: number
): { topology: NetworkTopology; inventory: AzureResourceDetail[] } {
  const privateEndpoints = Array.from({ length: count }, (_, index) => {
    const name = `endpoint-${index + 1}`;
    return {
      id: `/subscriptions/test/resourceGroups/private/providers/Microsoft.Network/privateEndpoints/${name}`,
      name,
      resourceGroup: 'private',
      networkInterfaces: []
    };
  });
  const inventory = privateEndpoints.map((endpoint) => ({
    id: endpoint.id,
    name: endpoint.name,
    type: 'Microsoft.Network/privateEndpoints',
    resourceGroup: endpoint.resourceGroup
  }));

  return {
    topology: {
      ...baseTopology,
      subnets: [{
        name: 'app',
        resource: {
          id: `${baseTopology.id}/subnets/app`,
          name: 'app',
          type: 'Microsoft.Network/virtualNetworks/subnets'
        },
        addressPrefixes: ['10.0.1.0/24'],
        networkSecurityGroupId: null,
        routeTableId: null,
        natGateway: null,
        delegations: [],
        serviceEndpoints: [],
        privateEndpoints,
        networkInterfaces: [],
        loadBalancers: [],
        gateways: []
      }]
    },
    inventory
  };
}

function topologyWithLargeGraph(
  baseTopology: NetworkTopology,
  subnetCount: number,
  interfacesPerSubnet: number
): NetworkTopology {
  return {
    ...baseTopology,
    subnets: Array.from({ length: subnetCount }, (_, subnetIndex) => ({
      name: `large-subnet-${subnetIndex}`,
      resource: {
        id: `${baseTopology.id}/subnets/large-subnet-${subnetIndex}`,
        name: `large-subnet-${subnetIndex}`,
        type: 'Microsoft.Network/virtualNetworks/subnets'
      },
      addressPrefixes: [`10.${subnetIndex}.0.0/16`],
      networkSecurityGroupId: null,
      routeTableId: null,
      natGateway: null,
      delegations: [],
      serviceEndpoints: [],
      privateEndpoints: [],
      networkInterfaces: Array.from({ length: interfacesPerSubnet }, (_, interfaceIndex) => ({
        id: `/subscriptions/test/resourceGroups/compute/providers/Microsoft.Network/networkInterfaces/nic-${subnetIndex}-${interfaceIndex}`,
        name: `nic-${subnetIndex}-${interfaceIndex}`,
        resourceGroup: 'compute',
        virtualMachine: null,
        privateIpAddresses: [`10.${subnetIndex}.${interfaceIndex}.4`]
      })),
      loadBalancers: [],
      gateways: []
    }))
  };
}
