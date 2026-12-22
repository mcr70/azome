import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import {
  AzureResourceDetail,
  NetworkTopology,
  ResourceGraphService
} from '@services/azure/resource-graph.service';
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
  let panelState: BehaviorSubject<ResourcePanelConfig[]>;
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
    panelState = new BehaviorSubject<ResourcePanelConfig[]>([]);
    panels = jasmine.createSpyObj<ResourceDetailPanelService>(
      'ResourceDetailPanelService',
      ['openPanel', 'closePanel', 'togglePin'],
      { panels$: panelState.asObservable() }
    );
    panels.openPanel.and.callFake((resource) => {
      panelState.next([{ id: 'resource-panel', resource, pinned: false, createdAt: 1 }]);
      return 'resource-panel';
    });
    panels.closePanel.and.callFake((panelId) => {
      panelState.next(panelState.value.filter((panel) => panel.id !== panelId));
    });
    panels.togglePin.and.callFake((panelId) => {
      panelState.next(panelState.value.map((panel) =>
        panel.id === panelId ? { ...panel, pinned: !panel.pinned } : panel
      ));
    });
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

  it('shows compact subnet counts and opens a searchable subnet overview', () => {
    component.selectTab('topology');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('frontend-nat');
    expect(element.textContent).not.toContain('storage-pe');
    expect(element.textContent).not.toContain('app-nic');
    expect(element.textContent).toContain('Private endpoints (1)');
    expect(element.textContent).toContain('Network interfaces (1)');
    element.querySelector<HTMLButtonElement>('[aria-label="Open subnet overview for frontend"]')?.click();
    fixture.detectChanges();

    const dialog = element.querySelector<HTMLDialogElement>('dialog');
    expect(dialog?.open).toBeTrue();
    expect(dialog?.textContent).toContain('Microsoft.Web/serverFarms');
    expect(dialog?.textContent).toContain('Microsoft.Storage');
    expect(dialog?.textContent).toContain('storage-pe');
    expect(dialog?.textContent).toContain('app-nic');
    expect(dialog?.textContent).toContain('web-vm');

    const input = dialog?.querySelector<HTMLInputElement>('input');
    expect(input).toBeTruthy();
    input!.value = 'web-vm';
    input!.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(dialog?.textContent).toContain('app-nic');
    expect(dialog?.textContent).not.toContain('storage-pe');
  });

  it('keeps the overview visible behind resource details and preserves its context', async () => {
    component.selectTab('topology');
    component.openSubnetOverview(hubVnet, hubVnet.subnets[0]);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const dialog = element.querySelector<HTMLDialogElement>('dialog')!;
    const input = dialog.querySelector<HTMLInputElement>('input')!;
    input.value = 'storage';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const content = dialog.querySelector<HTMLElement>('.dialog-content')!;
    const endpointButton = Array.from(dialog.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === 'storage-pe')!;
    content.style.maxHeight = '100px';
    endpointButton.focus();
    expect(content.scrollTop).toBeGreaterThan(0);
    const scrollPosition = content.scrollTop;
    endpointButton.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(graph.getResourceDetails).toHaveBeenCalledWith('/pe/storage');
    expect(dialog.open).toBeTrue();
    expect(dialog.querySelector('.dialog-layout')?.hasAttribute('inert')).toBeTrue();
    const backdrop = dialog.querySelector('app-resource-detail-pane .backdrop');
    const dialogBounds = dialog.getBoundingClientRect();
    const panelElement = dialog.querySelector<HTMLElement>('app-resource-detail-pane .panel-container')!;
    panelElement.style.animation = 'none';
    expect(backdrop).not.toBeNull();
    expect(document.elementFromPoint(10, 10)).toBe(backdrop);
    expect(document.elementFromPoint(dialogBounds.left + 20, dialogBounds.top + 20)).toBe(backdrop);
    const panelAtRight = document.elementFromPoint(window.innerWidth - 10, window.innerHeight / 2);
    expect(panelElement.contains(panelAtRight)).toBeTrue();
    expect(panels.openPanel).toHaveBeenCalled();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close panel');

    component.closePanel('resource-panel');
    fixture.detectChanges();
    await fixture.whenStable();
    expect(dialog.open).toBeTrue();
    expect(dialog.querySelector('.dialog-layout')?.hasAttribute('inert')).toBeFalse();
    expect(dialog.querySelector('app-resource-detail-pane')).toBeNull();
    expect(document.activeElement).toBe(endpointButton);
    expect(input.value).toBe('storage');
    expect(content.scrollTop).toBe(scrollPosition);
    expect(dialog.textContent).toContain('storage-pe');
    expect(dialog.textContent).not.toContain('app-nic');
  });

  it('keeps the overview open and reports resource detail failures inside it', () => {
    spyOn(console, 'error');
    graph.getResourceDetails.and.returnValue(throwError(() => new Error('denied')));
    component.selectTab('topology');
    component.openSubnetOverview(hubVnet, hubVnet.subnets[0]);
    fixture.detectChanges();

    const dialog = (fixture.nativeElement as HTMLElement).querySelector<HTMLDialogElement>('dialog')!;
    const endpointButton = Array.from(dialog.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === 'storage-pe');
    endpointButton?.click();
    fixture.detectChanges();

    expect(dialog.open).toBeTrue();
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('could not be loaded');
    expect(panels.openPanel).not.toHaveBeenCalled();
  });

  it('pins the resource panel in the workspace while keeping the subnet overview open', () => {
    component.selectTab('topology');
    component.openSubnetOverview(hubVnet, hubVnet.subnets[0]);
    fixture.detectChanges();

    component.openResourceDetails('/pe/storage', undefined, true);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const dialog = element.querySelector<HTMLDialogElement>('dialog')!;
    dialog.querySelector<HTMLButtonElement>('[aria-label="Pin panel"]')?.click();
    fixture.detectChanges();

    expect(dialog.open).toBeTrue();
    expect(dialog.querySelector('app-resource-detail-pane')).toBeNull();
    expect(panelState.value.length).toBe(1);
    expect(panelState.value[0].pinned).toBeTrue();
    expect(panels.closePanel).not.toHaveBeenCalled();
  });

  it('closes resource details before the subnet overview when Escape is pressed', () => {
    component.selectTab('topology');
    component.openSubnetOverview(hubVnet, hubVnet.subnets[0]);
    component.openResourceDetails('/pe/storage', undefined, true);
    fixture.detectChanges();

    const dialog = (fixture.nativeElement as HTMLElement).querySelector<HTMLDialogElement>('dialog')!;
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    expect(dialog.open).toBeTrue();
    expect(panels.closePanel).toHaveBeenCalledWith('resource-panel');
    expect(dialog.querySelector('app-resource-detail-pane')).toBeNull();

    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    expect(component.selectedSubnet).toBeNull();
  });

  it('cancels a pending resource lookup when the overview is closed', () => {
    const details = new Subject<AzureResourceDetail | null>();
    graph.getResourceDetails.and.returnValue(details);
    component.selectTab('topology');
    component.openSubnetOverview(hubVnet, hubVnet.subnets[0]);
    component.openResourceDetails('/pe/storage', undefined, true);
    component.closeSubnetOverview();

    details.next({ id: '/pe/storage', name: 'storage', type: 'Microsoft.Network/privateEndpoints' });

    expect(component.loadingDetails).toBeFalse();
    expect(panels.openPanel).not.toHaveBeenCalled();
  });

  it('closes the overview on cancel without selecting the subnet', async () => {
    component.selectTab('topology');
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const overviewButton = element.querySelector<HTMLButtonElement>('[aria-label="Open subnet overview for frontend"]')!;
    overviewButton.focus();
    overviewButton.click();
    fixture.detectChanges();

    const dialog = element.querySelector<HTMLDialogElement>('dialog')!;
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.selectedSubnet).toBeNull();
    expect(element.querySelector('dialog')).toBeNull();
    expect(TestBed.inject(ResourceSelectionService).selectedResources).toEqual([]);
    expect(document.activeElement).toBe(overviewButton);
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
