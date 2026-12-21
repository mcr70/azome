import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of, Subject } from 'rxjs';
import { provideRouter } from '@angular/router';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { ResourceCatalogEntry } from '@app/models/resource-catalog.model';
import { ResourceDetailPanelService } from '@services/azome/resource-detail-panel.service';
import { ResourceGraphService } from '@services/azure/resource-graph.service';
import { AppPerspectiveComponent } from './app-perspective.component';

describe('AppPerspectiveComponent', () => {
  let fixture: ComponentFixture<AppPerspectiveComponent>;
  let component: AppPerspectiveComponent;
  let graph: jasmine.SpyObj<ResourceGraphService>;
  const resources = [
    {
      id: 'web-1', name: 'orders-function', resourceGroup: 'production', location: '',
      type: 'microsoft.web/sites', kind: 'functionapp', category: 'Serverless',
      tags: { 'azome-apps': 'Orders, Reporting, Orders' }
    },
    {
      id: 'web-2', name: 'orders-api', resourceGroup: 'production', location: 'eastus',
      type: 'microsoft.web/sites', kind: 'app', category: 'Web', tags: { 'azome-apps': 'Orders' }
    }
  ];

  beforeEach(async () => {
    graph = jasmine.createSpyObj<ResourceGraphService>(
      'ResourceGraphService', ['executeObjectQuery', 'getResourceDetails']
    );
    graph.executeObjectQuery.and.returnValue(of(resources));
    graph.getResourceDetails.and.returnValue(of(null));
    const configService = jasmine.createSpyObj<PerspectiveConfigService>(
      'PerspectiveConfigService', ['getPerspective']
    );
    configService.getPerspective.and.returnValue(of({
      id: 'app', title: 'App', description: 'Application resources.', defaultTab: 'apps',
      tabs: [
        {
          id: 'apps', label: 'Apps', kind: 'resource-list', query: { kql: 'apps query' },
          grouping: { levels: [{ by: 'tag-list', tagKey: 'azome-apps', kindLabel: 'App' }] },
          card: { actions: ['metrics', 'details'], metadata: ['resourceGroup', 'location'] },
          emptyStates: { noData: 'No apps', noMatches: 'No matches' }
        },
        {
          id: 'categories', label: 'Categories', kind: 'resource-list', query: { kql: 'categories query' },
          grouping: { levels: [
            { by: 'resource-field', field: 'category', kindLabel: 'App category' },
            { by: 'resource-field', field: 'type', sortBy: 'label' }
          ] },
          card: { actions: ['metrics', 'details'], metadata: ['resourceGroup', 'location'] },
          emptyStates: { noData: 'No resources', noMatches: 'No matches' }
        }
      ]
    }));
    const panelService = jasmine.createSpyObj<ResourceDetailPanelService>(
      'ResourceDetailPanelService', ['openPanel', 'closePanel', 'togglePin'], { panels$: of([]) }
    );
    const catalog = jasmine.createSpyObj<ResourceCatalogService>(
      'ResourceCatalogService', ['getDisplayName', 'getEntry']
    );
    catalog.getDisplayName.and.returnValue(of('Web apps'));
    catalog.getEntry.and.returnValue(of<ResourceCatalogEntry>({
      icon: 'circle-question-mark',
      category: 'Compute',
      capabilities: { metrics: true, logs: true }
    }));
    await TestBed.configureTestingModule({
      imports: [AppPerspectiveComponent],
      providers: [
        provideRouter([]),
        { provide: ResourceGraphService, useValue: graph },
        { provide: PerspectiveConfigService, useValue: configService },
        { provide: ResourceCatalogService, useValue: catalog },
        { provide: ResourceDetailPanelService, useValue: panelService }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(AppPerspectiveComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('loads the configured default tab and displays its heading and app groups', () => {
    expect(component.activeTab).toBe('apps');
    expect(graph.executeObjectQuery).toHaveBeenCalledWith('apps query', true);
    expect(fixture.nativeElement.querySelector('h1').textContent).toContain('App');
    expect(fixture.nativeElement.querySelectorAll('.category-section').length).toBe(2);
  });

  it('filters group and resource names and selects configured tabs with cancellation', () => {
    let cancelled = 0;
    graph.executeObjectQuery.and.returnValue(new Observable(() => () => cancelled++));
    component.selectTab('categories');
    const beforeTabChange = cancelled;
    component.selectTab('apps');
    expect(cancelled).toBeGreaterThan(beforeTabChange);
    component.resources = resources;
    component.filterQuery = 'orders !function';
    expect(component.filteredResources.map((resource) => resource.id)).toEqual(['web-2']);
  });

  it('renders metrics and details actions from the active tab card config', () => {
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('app-resource-metrics-action').length).toBeGreaterThan(0);
    expect(element.querySelectorAll('.details-action').length).toBeGreaterThan(0);
    expect(element.textContent).toContain('Global');
    expect(element.textContent).toContain('production');
  });

  it('allows category and resource type groups to be collapsed independently', () => {
    component.selectTab('categories');
    fixture.detectChanges();
    const categoryToggle = fixture.nativeElement.querySelector(
      '.category-section .group-toggle'
    ) as HTMLButtonElement;
    const typeToggle = fixture.nativeElement.querySelector(
      '.resource-type-section .group-toggle'
    ) as HTMLButtonElement;

    expect(categoryToggle.getAttribute('aria-expanded')).toBe('true');
    expect(typeToggle.getAttribute('aria-expanded')).toBe('true');

    categoryToggle.click();
    fixture.detectChanges();
    expect(categoryToggle.getAttribute('aria-expanded')).toBe('false');

    categoryToggle.click();
    fixture.detectChanges();
    expect(categoryToggle.getAttribute('aria-expanded')).toBe('true');
    typeToggle.click();
    fixture.detectChanges();
    expect(typeToggle.getAttribute('aria-expanded')).toBe('false');
  });
});
