import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ResourceCatalogEntry } from '@app/models/resource-catalog.model';
import { PerspectiveCardAction, PerspectiveTabConfig } from '@app/models/perspective-config.model';
import { AzureResource } from '@services/azure/resource-graph.service';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { ResourceSelectionService } from '@services/azome/resource-selection.service';
import { DeclarativeResourceViewComponent } from './declarative-resource-view.component';

describe('DeclarativeResourceViewComponent actions', () => {
  let fixture: ComponentFixture<DeclarativeResourceViewComponent>;
  let catalog: jasmine.SpyObj<ResourceCatalogService>;
  let capabilities: ResourceCatalogEntry['capabilities'];
  const resource: AzureResource & { properties?: Record<string, unknown> } = {
    id: '/subscriptions/test/resourceGroups/apps/providers/Microsoft.Web/sites/orders',
    name: 'orders',
    type: 'Microsoft.Web/sites',
    resourceGroup: 'apps',
    properties: { defaultHostName: 'orders.example.com' }
  };

  beforeEach(async () => {
    capabilities = { metrics: false, logs: false };
    catalog = jasmine.createSpyObj<ResourceCatalogService>(
      'ResourceCatalogService', ['getEntry', 'getDisplayName']
    );
    catalog.getEntry.and.callFake(() => of({
      icon: 'globe',
      category: 'Compute',
      capabilities: { ...capabilities }
    }));
    catalog.getDisplayName.and.returnValue(of('App Service'));

    await TestBed.configureTestingModule({
      imports: [DeclarativeResourceViewComponent],
      providers: [provideRouter([]), { provide: ResourceCatalogService, useValue: catalog }]
    }).compileComponents();
    fixture = TestBed.createComponent(DeclarativeResourceViewComponent);
  });

  /**
   * Renders one resource using the supplied perspective actions.
   *
   * @param actions Actions requested by the perspective.
   * @param currentResource Resource to display.
   * @returns The rendered view.
   */
  function render(
    actions: PerspectiveCardAction[],
    currentResource: AzureResource & { properties?: Record<string, unknown> } = resource
  ): HTMLElement {
    const tab: PerspectiveTabConfig = {
      id: 'test',
      label: 'Test',
      kind: 'resource-list',
      grouping: { levels: [{ by: 'resource-field', field: 'resourceGroup' }] },
      card: { actions, metadata: [] }
    };
    fixture.componentRef.setInput('tab', tab);
    fixture.componentRef.setInput('resources', [currentResource]);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders only requested, supported metrics and logs and preserves their order and log context', () => {
    let element = render(['metrics', 'logs', 'details']);
    expect(element.querySelector('app-resource-metrics-action')).toBeNull();
    expect(element.querySelector('app-resource-logs-action')).toBeNull();
    expect(element.querySelector('app-resource-details-action')).not.toBeNull();

    capabilities = { metrics: true, logs: true };
    fixture.destroy();
    fixture = TestBed.createComponent(DeclarativeResourceViewComponent);
    element = render(['metrics', 'logs', 'details']);

    const actions = element.querySelectorAll('.resource-actions > *');
    expect(Array.from(actions).map((action) => action.tagName.toLowerCase())).toEqual([
      'app-resource-metrics-action', 'app-resource-logs-action', 'app-resource-details-action'
    ]);
    const href = element.querySelector('app-resource-logs-action a')?.getAttribute('href');
    expect(href).toBeTruthy();
    const url = TestBed.inject(Router).parseUrl(href!);
    expect(url.queryParams['view']).toBe('logs');
    expect(url.queryParams['resourceId']).toBe(resource.id);
  });

  it('omits details and other supported actions when the perspective does not request them', () => {
    capabilities = { metrics: true, logs: true, browseData: true };
    const element = render([]);
    expect(element.querySelector('.resource-actions')?.children.length).toBe(0);
  });

  it('does not reload catalog entries when only resource data changes', () => {
    capabilities = { metrics: true, logs: false };
    render(['metrics']);
    const calls = catalog.getEntry.calls.allArgs().filter(([type]) => type === 'microsoft.web/sites').length;
    fixture.componentRef.setInput('resources', [{ ...resource, name: 'updated' }]);
    fixture.detectChanges();
    const updatedCalls = catalog.getEntry.calls.allArgs().filter(([type]) => type === 'microsoft.web/sites').length;
    expect(updatedCalls).toBe(calls);
  });

  it('opens a resolved URL only when requested and offered', () => {
    capabilities = { metrics: false, logs: false, browseUrl: 'properties.defaultHostName' };
    let element = render([]);
    expect(element.querySelector('a[title="Open URL"]')).toBeNull();

    element = render(['browseUrl']);
    const link = element.querySelector('a[title="Open URL"]') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://orders.example.com/');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  it('does not render URL browsing when the catalog does not offer it', () => {
    const element = render(['browseUrl']);
    expect(element.querySelector('a[title="Open URL"]')).toBeNull();
    expect(element.querySelector('.unavailable-action')).toBeNull();
  });

  it('shows a focusable, non-activatable error for a missing or invalid URL', () => {
    capabilities = { metrics: false, logs: false, browseUrl: 'properties.defaultHostName' };
    const element = render(['browseUrl'], { ...resource, properties: { defaultHostName: 'not a URL' } });
    const button = element.querySelector('button.unavailable-action') as HTMLButtonElement;
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('aria-label')).toContain('URL is missing or unavailable');
    expect(button.disabled).toBeFalse();
    button.click();
    expect(TestBed.inject(ResourceSelectionService).isSelected(resource.id)).toBeFalse();
    expect(element.querySelector('a[title="Open URL"]')).toBeNull();
  });

  it('renders data browsing only when offered and reports an unregistered browser', () => {
    let element = render(['browseData']);
    expect(element.querySelector('app-resource-browse-action')).toBeNull();
    expect(element.querySelector('.unavailable-action')).toBeNull();

    capabilities = { metrics: false, logs: false, browseData: true };
    fixture.destroy();
    fixture = TestBed.createComponent(DeclarativeResourceViewComponent);
    element = render(['browseData']);
    const button = element.querySelector('button.unavailable-action') as HTMLButtonElement;
    expect(button.getAttribute('aria-disabled')).toBe('true');
    expect(button.getAttribute('title')).toContain('No data browser is registered');
    expect(getComputedStyle(button).color).toBe('rgb(185, 28, 28)');
    const emit = spyOn(fixture.componentInstance.resourceAction, 'emit');
    button.click();
    expect(emit).not.toHaveBeenCalled();

    fixture.componentRef.setInput('resources', [{
      ...resource,
      type: 'Microsoft.Storage/storageAccounts'
    }]);
    fixture.detectChanges();
    const browse = element.querySelector('app-resource-browse-action button') as HTMLButtonElement;
    browse.click();
    expect(emit).toHaveBeenCalledWith(jasmine.objectContaining({ action: 'browseData' }));
  });

  it('renders the VNet graph action only when requested and declared in catalog actions', () => {
    catalog.getEntry.and.returnValue(of({
      icon: 'network',
      category: 'Networking',
      actions: ['vnetGraph'],
      capabilities: { metrics: false, logs: false }
    }));
    const vnet: AzureResource = {
      id: '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/virtualNetworks/hub',
      name: 'hub',
      type: 'Microsoft.Network/virtualNetworks',
      resourceGroup: 'net'
    };

    let element = render(['details'], vnet);
    expect(element.querySelector('app-resource-vnet-graph-action')).toBeNull();

    element = render(['vnetGraph', 'details'], vnet);
    const button = element.querySelector<HTMLButtonElement>('app-resource-vnet-graph-action button')!;
    expect(button).not.toBeNull();
    const emit = spyOn(fixture.componentInstance.resourceAction, 'emit');
    button.click();
    expect(emit).toHaveBeenCalledWith(jasmine.objectContaining({ action: 'vnetGraph', resource: vnet }));
  });

  it('reports catalog loading errors instead of showing unsupported actions', () => {
    spyOn(console, 'error');
    catalog.getEntry.and.callFake((type) => type === 'microsoft.web/sites'
      ? throwError(() => new Error('catalog unavailable'))
      : of({ icon: 'globe', category: 'Compute', capabilities }));
    const element = render(['metrics', 'details']);
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Resource actions could not be loaded');
    expect(element.querySelector('app-resource-metrics-action')).toBeNull();
    expect(element.querySelector('app-resource-details-action')).not.toBeNull();
  });
});
