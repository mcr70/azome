import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { NetworkTopology } from '@services/azure/resource-graph.service';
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

  it('opens the shared resource details action through the keyboard resource list', () => {
    const selected = jasmine.createSpy('resourceSelected');
    component.resourceSelected.subscribe(selected);
    const button = (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.graph-node')!;

    expect(button.getAttribute('aria-label')).toContain('hub. Microsoft.Network/virtualNetworks.');
    button.click();

    expect(selected).toHaveBeenCalledWith(topology.id);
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
    fixture.componentRef.setInput('topology', {
      ...topology,
      subnets: [{
        name: 'app',
        resource: {
          id: `${topology.id}/subnets/app`,
          name: 'app',
          type: 'Microsoft.Network/virtualNetworks/subnets'
        },
        addressPrefixes: ['10.0.1.0/24'],
        networkSecurityGroupId: '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/networkSecurityGroups/app',
        networkSecurityGroupName: 'app-nsg',
        routeTableId: null,
        natGateway: null,
        delegations: [],
        serviceEndpoints: [],
        privateEndpoints: [],
        networkInterfaces: [],
        loadBalancers: [],
        gateways: []
      }]
    });
    fixture.detectChanges();
    const activate = spyOn(component, 'activateRelationship').and.callThrough();
    const summary = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.keyboard-relationships summary'
    )!;
    summary.click();
    fixture.detectChanges();
    const relationship = (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.keyboard-relationships button')!;

    expect(relationship.textContent).toContain('app is associated with app-nsg');
    relationship.click();

    expect(activate).toHaveBeenCalledWith(component.graph.edges[0].id);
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
