import { Component, OnDestroy, OnInit } from '@angular/core';
import { TextFilterComponent } from '@components/text-filter/text-filter.component';
import { ResourceSelectionBarComponent } from '@components/resource-selection-bar.component';
import { ResourceDetailPaneComponent } from '@components/resources/resource-detail-pane.component';
import { ResourceCardComponent } from '@components/resource-card/resource-card.component';
import { DataBrowsePaneComponent } from './data-browse-pane.component';
import { AzureDataResource } from '@services/azure/data.model';
import { AzureResourceDetail, ResourceGraphService } from '@services/azure/resource-graph.service';
import { ResourceDetailPanelService, ResourcePanelConfig } from '@services/azome/resource-detail-panel.service';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { PerspectiveConfig, PerspectiveTabConfig } from '@app/models/perspective-config.model';
import { matchesTextFilter } from '@app/utils/text-filter';
import { groupResourcesByLevels, PerspectiveGroup } from '../perspective-grouping.util';
import { selectFloatingPanel, selectPinnedPanels } from '../perspective-utils';
import { Subject, Subscription, takeUntil } from 'rxjs';
import { ResourceDetailsActionComponent } from '@app/components/resource-card/actions/resource-details-action.component';
import { PerspectiveCategoryComponent } from '../perspective-category.component';
import { PerspectiveTypeComponent } from '../perspective-type.component';

@Component({
  selector: 'app-data-perspective',
  standalone: true,
  imports: [ResourceDetailPaneComponent, ResourceCardComponent, DataBrowsePaneComponent,
    TextFilterComponent, ResourceSelectionBarComponent, ResourceDetailsActionComponent,
    PerspectiveCategoryComponent, PerspectiveTypeComponent],
  templateUrl: './data-perspective.component.html',
  styleUrls: ['../perspective-shared.scss', './data-perspective.component.scss']
})
export class DataPerspectiveComponent implements OnInit, OnDestroy {
  public config: PerspectiveConfig | null = null;
  public resources: AzureDataResource[] = [];
  public loading = false;
  public loadingDetails = false;
  public error: string | null = null;
  public panels: ResourcePanelConfig[] = [];
  public browseResource: AzureResourceDetail | null = null;
  public filterQuery = '';
  private readonly destroy$ = new Subject<void>();
  private resourceRequest?: Subscription;
  private detailRequestId = 0;
  private readonly labels = new Map<string, string>();

  constructor(
    private readonly resourceGraph: ResourceGraphService,
    private readonly panelService: ResourceDetailPanelService,
    private readonly configService: PerspectiveConfigService,
    private readonly catalog: ResourceCatalogService
  ) {}

  public ngOnInit(): void {
    this.configService.getPerspective('data').pipe(takeUntil(this.destroy$)).subscribe((config) => {
      this.config = config;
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
    return this.config?.tabs?.[0];
  }

  public get filteredResources(): AzureDataResource[] {
    return this.resources.filter((resource) => matchesTextFilter(
      this.filterQuery, resource.resourceGroup, resource.name, resource.type, resource.category
    ));
  }

  public get categoryGroups(): PerspectiveGroup<AzureDataResource>[] {
    return groupResourcesByLevels(this.filteredResources, this.activeConfig?.grouping?.levels ?? [],
      (type) => this.typeLabel(type));
  }

  public typeLabel(type: string): string {
    return this.labels.get(type.toLowerCase()) ?? type.split('/').pop() ?? type;
  }

  public get pinnedPanels(): ResourcePanelConfig[] { return selectPinnedPanels(this.panels); }
  public get floatingPanel(): ResourcePanelConfig | null { return selectFloatingPanel(this.panels); }

  /** Loads the configured data query and cancels any request still in flight. */
  public loadResources(): void {
    const query = this.activeConfig?.query?.kql;
    if (!query) { return; }
    this.resourceRequest?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.resourceRequest = this.resourceGraph.executeObjectQuery<AzureDataResource>(query).subscribe({
      next: (resources) => {
        this.resources = resources;
        this.loading = false;
        this.cacheTypeLabels(resources);
      },
      error: (error: unknown) => {
        console.error('Failed to load data resources:', error);
        this.error = 'Data resources could not be loaded. Check your subscription access and try again.';
        this.loading = false;
      }
    });
  }

  /** Opens the resource details panel for a card action. */
  public openResourceDetails(resourceId: string, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    const requestId = ++this.detailRequestId;
    this.loadingDetails = true;
    this.resourceGraph.getResourceDetails(resourceId).pipe(takeUntil(this.destroy$)).subscribe({
      next: (details) => {
        if (requestId !== this.detailRequestId) { return; }
        if (details) { this.panelService.openPanel(details); }
        this.loadingDetails = false;
      },
      error: (error: unknown) => {
        if (requestId !== this.detailRequestId) { return; }
        console.error('Failed to fetch resource details:', error);
        this.loadingDetails = false;
      }
    });
  }

  /** Checks whether the resource type has a supported data browser. */
  public isBrowsable(resource: AzureDataResource): boolean {
    const type = resource.type.toLowerCase();
    return type === 'microsoft.storage/storageaccounts'
      || type === 'microsoft.documentdb/databaseaccounts';
  }

  /** Loads resource details and opens the existing data Browse pane. */
  public openBrowse(resource: AzureDataResource, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.resourceGraph.getResourceDetails(resource.id).pipe(takeUntil(this.destroy$)).subscribe({
      next: (details) => { if (details) { this.browseResource = details; } },
      error: (error: unknown) => console.error('Failed to open data browser:', error)
    });
  }

  public closePanel(panelId: string): void { this.panelService.closePanel(panelId); }
  public closeBrowse(): void { this.browseResource = null; }
  public togglePanelPin(panelId: string): void { this.panelService.togglePin(panelId); }

  private cacheTypeLabels(resources: AzureDataResource[]): void {
    for (const resource of resources) {
      const type = resource.type.toLowerCase();
      if (this.labels.has(type)) { continue; }
      this.catalog.getDisplayName(type).pipe(takeUntil(this.destroy$)).subscribe((label) => {
        this.labels.set(type, label);
      });
    }
  }
}
