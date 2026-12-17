import { Component, OnDestroy, OnInit } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ResourceSelectionBarComponent } from '@components/resource-selection-bar.component';
import { ResourceCardComponent } from '@components/resource-card/resource-card.component';
import { ResourceDetailPaneComponent } from '@components/resources/resource-detail-pane.component';
import { TextFilterComponent } from '@components/text-filter/text-filter.component';
import { Subject, Subscription, takeUntil } from 'rxjs';
import { matchesTextFilter } from '@app/utils/text-filter';
import { PerspectiveConfig, PerspectiveTabConfig } from '@app/models/perspective-config.model';
import { AzureResource, ResourceGraphService } from '@services/azure/resource-graph.service';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { ResourceDetailPanelService, ResourcePanelConfig } from '@services/azome/resource-detail-panel.service';
import { groupResourcesByLevels, PerspectiveGroup } from '../perspective-grouping.util';
import { selectFloatingPanel, selectPinnedPanels } from '../perspective-utils';
import { ResourceDetailsActionComponent } from '@app/components/resource-card/actions/resource-details-action.component';
import { ResourceMetricsActionComponent } from '@app/components/resource-card/actions/resource-metrics-action.component';
import { PerspectiveCategoryComponent } from '../perspective-category.component';
import { PerspectiveTypeComponent } from '../perspective-type.component';

type AppPerspectiveResource = AzureResource & {
  kind?: string;
  tags?: Record<string, string>;
};

@Component({
  selector: 'app-app-perspective',
  standalone: true,
  imports: [NgTemplateOutlet, ResourceDetailPaneComponent, ResourceCardComponent, TextFilterComponent,
    ResourceSelectionBarComponent, ResourceDetailsActionComponent, ResourceMetricsActionComponent,
    PerspectiveCategoryComponent, PerspectiveTypeComponent],
  templateUrl: './app-perspective.component.html',
  styleUrls: ['../perspective-shared.scss', './app-perspective.component.scss']
})
export class AppPerspectiveComponent implements OnInit, OnDestroy {
  public config: PerspectiveConfig | null = null;
  public resources: AppPerspectiveResource[] = [];
  public loading = false;
  public loadingDetails = false;
  public error: string | null = null;
  public panels: ResourcePanelConfig[] = [];
  public filterQuery = '';
  public activeTab = '';
  private readonly destroy$ = new Subject<void>();
  private resourceRequest?: Subscription;
  private readonly labels = new Map<string, string>();

  constructor(
    private readonly graph: ResourceGraphService,
    private readonly configService: PerspectiveConfigService,
    private readonly catalog: ResourceCatalogService,
    private readonly panelService: ResourceDetailPanelService
  ) {}

  public ngOnInit(): void {
    this.configService.getPerspective('app').pipe(takeUntil(this.destroy$)).subscribe((config) => {
      this.config = config;
      this.activeTab = config?.defaultTab ?? config?.tabs?.[0]?.id ?? '';
      this.loadResources();
    });
    this.panelService.panels$.pipe(takeUntil(this.destroy$)).subscribe((panels) => this.panels = panels);
  }

  public ngOnDestroy(): void {
    this.resourceRequest?.unsubscribe();
    this.destroy$.next();
    this.destroy$.complete();
  }

  public get activeConfig(): PerspectiveTabConfig | undefined {
    return this.config?.tabs?.find((tab) => tab.id === this.activeTab);
  }

  public get filteredResources(): AzureResource[] {
    return this.resources.filter((resource) => matchesTextFilter(
      this.filterQuery, ...this.groupLabels(resource), resource.resourceGroup, resource.name, resource.kind
    ));
  }

  public get filteredGroups(): PerspectiveGroup<AzureResource>[] {
    return groupResourcesByLevels(this.filteredResources, this.activeConfig?.grouping?.levels ?? [],
      (type, resource) => this.typeLabel(type, resource));
  }

  public get pinnedPanels(): ResourcePanelConfig[] { return selectPinnedPanels(this.panels); }
  public get floatingPanel(): ResourcePanelConfig | null { return selectFloatingPanel(this.panels); }

  /** Loads the active tab query and cancels any previous request. */
  public loadResources(): void {
    const query = this.activeConfig?.query?.kql;
    if (!query) { return; }
    this.resourceRequest?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.resourceRequest = this.graph.executeObjectQuery<AppPerspectiveResource>(query, true).subscribe({
      next: (resources) => {
        this.resources = resources;
        this.loading = false;
        this.cacheTypeLabels(resources);
      },
      error: (error: unknown) => {
        console.error('Failed to load app resources:', error);
        this.error = 'Application resources could not be loaded. Check your subscription access and try again.';
        this.loading = false;
      }
    });
  }

  /** Activates a configured tab and loads its query. */
  public selectTab(id: string): void {
    if (id === this.activeTab) { return; }
    this.activeTab = id;
    this.resources = [];
    this.loadResources();
  }

  /** Fetches and opens the resource details panel. */
  public selectResourceById(resourceId: string): void {
    this.loadingDetails = true;
    this.graph.getResourceDetails(resourceId).pipe(takeUntil(this.destroy$)).subscribe({
      next: (details) => {
        if (details) { this.panelService.openPanel(details); }
        this.loadingDetails = false;
      },
      error: (error: unknown) => {
        console.error('Failed to fetch resource details:', error);
        this.loadingDetails = false;
      }
    });
  }

  public closePanel(panelId: string): void { this.panelService.closePanel(panelId); }
  public togglePanelPin(panelId: string): void { this.panelService.togglePin(panelId); }

  public groupLabels(resource: AppPerspectiveResource): string[] {
    return (this.activeConfig?.grouping?.levels ?? []).map((level) => level.by === 'tag-list'
      ? resource.tags?.[level.tagKey] ?? ''
      : String((resource as unknown as Record<string, unknown>)[level.field] ?? ''));
  }

  private cacheTypeLabels(resources: AppPerspectiveResource[]): void {
    for (const resource of resources) {
      if (this.labels.has(resource.type)) { continue; }
      this.catalog.getDisplayName(resource.type).pipe(takeUntil(this.destroy$)).subscribe((label) => {
        this.labels.set(resource.type, this.specialTypeLabel(resource, label));
      });
    }
  }

  private typeLabel(type: string, resource: AppPerspectiveResource): string {
    return this.labels.get(type) ?? this.specialTypeLabel(resource, type.split('/').pop() ?? type);
  }

  private specialTypeLabel(resource: AppPerspectiveResource, fallback: string): string {
    if (resource.type.toLowerCase() === 'microsoft.web/sites') {
      return resource.kind?.toLowerCase().includes('functionapp') ? 'Function apps' : 'App services';
    }
    return fallback;
  }
}
