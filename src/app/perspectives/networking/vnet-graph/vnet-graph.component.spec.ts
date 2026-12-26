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
    expect(element.textContent).toContain('Other network resource types are intentionally omitted');
    expect(element.textContent).toContain('no subnets or supported associations');
  });

  it('opens the shared resource details action through the keyboard resource list', () => {
    const selected = jasmine.createSpy('resourceSelected');
    component.resourceSelected.subscribe(selected);
    const button = (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('.resource-list button')!;

    expect(button.getAttribute('aria-label')).toBe('Show details for hub');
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
        networkSecurityGroupId: null,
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

    expect(relationship.textContent).toContain('hub contains app');
    relationship.click();

    expect(activate).toHaveBeenCalledWith(component.graph.edges[0].id);
  });
});
