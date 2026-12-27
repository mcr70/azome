import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { AzureResourceDetail, NetworkTopology } from '@services/azure/resource-graph.service';
import { VnetGraphComponent } from './vnet-graph.component';

describe('VnetGraphComponent', () => {
  let fixture: ComponentFixture<VnetGraphComponent>;
  let component: VnetGraphComponent;

  const topology: NetworkTopology = {
    id: '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/virtualNetworks/hub',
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

  it('shows every supported kind and the intentionally omitted resource notice', () => {
    const element = fixture.nativeElement as HTMLElement;

    expect(component.legend.length).toBe(14);
    expect(element.querySelectorAll('.legend li').length).toBe(14);
    expect(element.querySelector<HTMLDetailsElement>('.legend')?.open).toBeFalse();
    expect(element.textContent).toContain('Other network resource types are intentionally omitted');
    expect(element.textContent).toContain('no subnets or supported associations');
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
    const select = firstPeering.querySelector<HTMLButtonElement>('.graph-node-select')!;

    select.click();
    fixture.detectChanges();

    expect(firstPeering.classList).toContain('is-highlighted');
    expect(nodes.find((node) => node.classList.contains('vnet-node'))?.classList)
      .toContain('is-highlighted');
    expect(nodes.find((node) => node.getAttribute('aria-label')?.includes('to-hub'))?.classList)
      .toContain('is-dimmed');
    expect(component.highlightedEdgeIds.size).toBe(1);
  });

  it('highlights the shared NAT Gateway and all three directly connected subnets', () => {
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

    cy.resize();
    const canvas = element.querySelector<HTMLCanvasElement>('.edge-canvas canvas')!;
    const bounds = canvas.getBoundingClientRect();
    const mouseEvent = { bubbles: true, clientX: bounds.left + 5, clientY: bounds.top + 5 };
    const mouseDown = new MouseEvent('mousedown', mouseEvent);
    const mouseUp = new MouseEvent('mouseup', mouseEvent);
    Object.defineProperty(mouseDown, 'which', { value: 1 });
    Object.defineProperty(mouseUp, 'which', { value: 1 });
    canvas.dispatchEvent(mouseDown);
    window.dispatchEvent(mouseUp);
    fixture.detectChanges();

    expect(component.highlightedNodeIds.size).toBe(0);
    expect(component.highlightedEdgeIds.size).toBe(0);
    expect(element.querySelector('.graph-node.is-highlighted, .graph-node.is-dimmed')).toBeNull();
    expect(cy.edges('.is-highlighted, .is-dimmed').length).toBe(0);
  });

  it('keeps a relationship selected when its graph edge is activated', () => {
    fixture.componentRef.setInput('topology', topologyWithTwoPeerings(topology));
    fixture.detectChanges();
    const cy = component['renderer']['cy']!;
    const edge = cy.edges()[0];

    edge.emit('tap');
    fixture.detectChanges();

    expect(component.highlightedEdgeIds.has(edge.id())).toBeTrue();
    expect(component.highlightedNodeIds.size).toBe(2);
    expect(edge.hasClass('is-highlighted')).toBeTrue();
  });

  it('lets a bus branch select only its VNet-to-subnet relationship and endpoints', () => {
    fixture.componentRef.setInput('topology', topologyWithSharedNat(topology));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const branches = [...element.querySelectorAll<HTMLButtonElement>('.subnet-bus-branch')];

    branches[0].click();
    fixture.detectChanges();

    expect(component.highlightedEdgeIds.size).toBe(1);
    expect(component.highlightedNodeIds.size).toBe(2);
    expect(element.querySelectorAll('.subnet-node.is-highlighted').length).toBe(1);
    expect(element.querySelectorAll('.subnet-bus-branch.is-dimmed').length).toBe(2);

    component['renderer']['cy']!.emit('tap');
    fixture.detectChanges();

    expect(element.querySelector('.subnet-bus-branch.is-highlighted, .subnet-bus-branch.is-dimmed')).toBeNull();
  });

  it('collapses multiple private endpoints into a toggleable group by default', () => {
    const data = topologyWithPrivateEndpoints(topology, 3);
    fixture.componentRef.setInput('topology', data.topology);
    fixture.componentRef.setInput('inventory', data.inventory);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const group = element.querySelector<HTMLButtonElement>('.private-endpoint-group')!;

    expect(group.textContent).toContain('Private endpoints (3)');
    expect(group.getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelectorAll('.private-endpoint-node').length).toBe(0);

    group.click();
    fixture.detectChanges();

    expect(group.getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelectorAll('.private-endpoint-node').length).toBe(3);

    group.click();
    fixture.detectChanges();

    expect(group.getAttribute('aria-expanded')).toBe('false');
    expect(element.querySelectorAll('.private-endpoint-node').length).toBe(0);
  });

  it('keeps a single private endpoint as a normal resource card', () => {
    const data = topologyWithPrivateEndpoints(topology, 1);
    fixture.componentRef.setInput('topology', data.topology);
    fixture.componentRef.setInput('inventory', data.inventory);
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.private-endpoint-group')).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelectorAll('.private-endpoint-node').length).toBe(1);
  });

  it('opens a collapsed endpoint group when a Graph relationships row selects its edge', () => {
    const data = topologyWithPrivateEndpoints(topology, 3);
    fixture.componentRef.setInput('topology', data.topology);
    fixture.componentRef.setInput('inventory', data.inventory);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const relationshipList = element.querySelector<HTMLDetailsElement>('.keyboard-relationships')!;

    expect(relationshipList.open).toBeFalse();
    relationshipList.querySelector('summary')!.click();
    fixture.detectChanges();
    const endpointRelation = [...relationshipList.querySelectorAll<HTMLButtonElement>('button')]
      .find((button) => button.textContent?.includes('app is associated with endpoint-2'))!;
    endpointRelation.click();
    fixture.detectChanges();

    expect(element.querySelector('.private-endpoint-group')?.getAttribute('aria-expanded')).toBe('true');
    expect(element.querySelector('.private-endpoint-node[aria-label*="endpoint-2"]')?.classList)
      .toContain('is-highlighted');
    expect(element.querySelectorAll('.private-endpoint-node').length).toBe(3);
  });

  it('keeps the private endpoint group at the same screen position while opening it', async () => {
    const data = topologyWithPrivateEndpoints(topology, 12);
    fixture.componentRef.setInput('topology', data.topology);
    fixture.componentRef.setInput('inventory', data.inventory);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const viewport = element.querySelector<HTMLElement>('.graph-viewport')!;
    const maxScroll = viewport.scrollHeight - viewport.clientHeight;
    expect(maxScroll).toBeGreaterThan(0);

    viewport.scrollTop = Math.max(0, maxScroll - 24);
    viewport.dispatchEvent(new Event('scroll'));
    const scrollTopBeforeExpand = viewport.scrollTop;
    const group = element.querySelector<HTMLButtonElement>('.private-endpoint-group')!;
    const groupScreenTopBeforeExpand = group.getBoundingClientRect().top;
    const busYBeforeExpand = component.layout.busY;
    group.click();
    fixture.detectChanges();
    const busYAfterExpand = component.layout.busY;

    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    fixture.detectChanges();

    expect(viewport.scrollTop).toBe(scrollTopBeforeExpand + busYAfterExpand - busYBeforeExpand);
    expect(group.getBoundingClientRect().top).toBeCloseTo(groupScreenTopBeforeExpand, 0);
    expect(component['renderer']['cy']!.pan().y).toBe(-viewport.scrollTop);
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
      expect(Number.parseFloat(stage.style.width)).toBeGreaterThan(viewport.clientWidth * 5);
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

  it('focuses the close control and emits close on Escape', () => {
    const close = jasmine.createSpy('close');
    component.close.subscribe(close);
    const closeButton = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.close-button')!;
    const dialog = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[role="dialog"]')!;

    expect(document.activeElement).toBe(closeButton);
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(close).toHaveBeenCalled();
  });

  it('wraps keyboard focus from the final graph resource to the dialog close control', () => {
    const element = fixture.nativeElement as HTMLElement;
    const buttons = [...element.querySelectorAll<HTMLButtonElement>('button')];
    const closeButton = buttons[0];
    const lastButton = buttons.at(-1)!;
    lastButton.focus();
    const event = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });

    element.querySelector<HTMLElement>('[role="dialog"]')!.dispatchEvent(event);

    expect(event.defaultPrevented).toBeTrue();
    expect(document.activeElement).toBe(closeButton);
  });

  it('exposes relationship edges through keyboard controls that highlight the graph edge', () => {
    fixture.componentRef.setInput('topology', topologyWithTwoPeerings(topology));
    fixture.detectChanges();
    const activate = spyOn(component, 'activateRelationship').and.callThrough();
    const summary = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.keyboard-relationships summary'
    )!;
    summary.click();
    fixture.detectChanges();
    const relationship = (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.keyboard-relationships button')!;

    expect(relationship.textContent).toContain('hub contains to-hub');
    relationship.click();
    fixture.detectChanges();

    expect(activate).toHaveBeenCalledWith(component.graph.edges[0].id);
    expect(component.highlightedEdgeIds.size).toBe(1);
    expect(component.highlightedNodeIds.size).toBe(2);
    expect((fixture.nativeElement as HTMLElement)
      .querySelector('.graph-node[aria-label*="to-spoke"]')?.classList).toContain('is-dimmed');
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

  it('shows an explicit address fallback when a subnet only has delegations', () => {
    const node = {
      id: 'resource:subnet',
      resourceId: `${topology.id}/subnets/delegated`,
      label: 'delegated',
      kind: 'subnet' as const,
      resourceType: 'Microsoft.Network/virtualNetworks/subnets',
      summary: 'Delegations: Microsoft.Web/serverFarms\nService endpoints: Microsoft.Storage',
      unresolved: false
    };

    expect(component.visibleSummary(node)).toBe('Address range not configured');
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
