import { Component, OnDestroy, OnInit } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ResourceCardComponent } from '@components/resource-card/resource-card.component';
import { TextFilterComponent } from '@components/text-filter/text-filter.component';
import { matchesTextFilter } from '@app/utils/text-filter';
import { AzureResource, ResourceGraphService } from '@services/azure/resource-graph.service';
import { PerspectiveConfig, PerspectiveTabConfig } from '@app/models/perspective-config.model';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { ResourceDetailPanelService } from '@services/azome/resource-detail-panel.service';
import { ResourceDetailsActionComponent } from '@app/components/resource-card/actions/resource-details-action.component';
import { ResourceMetricsActionComponent } from '@app/components/resource-card/actions/resource-metrics-action.component';
import { PerspectiveCategoryComponent } from '../perspective-category.component';
import { PerspectiveTypeComponent } from '../perspective-type.component';
import { groupResourcesByLevels, PerspectiveGroup } from '../perspective-grouping.util';
import { Subject, Subscription, takeUntil } from 'rxjs';

@Component({
  selector: 'app-resource-group-list',
  standalone: true,
  imports: [
    ResourceCardComponent,
    NgTemplateOutlet,
    TextFilterComponent,
    ResourceDetailsActionComponent,
    ResourceMetricsActionComponent,
    PerspectiveCategoryComponent,
    PerspectiveTypeComponent
  ],
  templateUrl: './resource-group-list.component.html',
  styleUrls: ['../perspective-shared.scss', './resource-group-list.component.scss']
})
export class ResourceGroupListComponent implements OnInit, OnDestroy {
  public config: PerspectiveConfig | null = null;
  public resources: AzureResource[] = [];
  public loading = false;
  public loadingDetails = false;
  public error: string | null = null;
  public filterQuery = '';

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
    this.configService.getPerspective('resources').pipe(takeUntil(this.destroy$)).subscribe((config) => {
      this.config = config;
      this.loadResources();
    });
  }

  public ngOnDestroy(): void {
    this.resourceRequest?.unsubscribe();
    this.destroy$.next();
    this.destroy$.complete();
  }

  public get activeConfig(): PerspectiveTabConfig | undefined {
    return this.config?.tabs?.[0];
  }

  public get filteredResources(): AzureResource[] {
    return this.resources.filter((resource) => matchesTextFilter(
      this.filterQuery, resource.resourceGroup, resource.name, resource.type, resource.location
    ));
  }

  public get filteredGroups(): PerspectiveGroup<AzureResource>[] {
    return groupResourcesByLevels(this.filteredResources, this.activeConfig?.grouping?.levels ?? [],
      (type) => this.typeLabel(type));
  }

  /** Loads the configured resource query and cancels any request still in flight. */
  public loadResources(): void {
    const query = this.activeConfig?.query?.kql;
    if (!query) { return; }
    this.resourceRequest?.unsubscribe();
    this.loading = true;
    this.error = null;
    this.resourceRequest = this.graph.executeObjectQuery<AzureResource>(query, true).subscribe({
      next: (resources) => {
        this.resources = resources;
        this.loading = false;
        this.cacheTypeLabels(resources);
      },
      error: (error: unknown) => {
        console.error('Failed to load resources:', error);
        this.error = 'Resources could not be loaded. Check your subscription access and try again.';
        this.loading = false;
      }
    });
  }

  /** Opens the resource details panel for the selected card. */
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

  /** Returns the catalog display label for a resource type when it has loaded. */
  public typeLabel(type: string): string {
    return this.labels.get(type.toLowerCase()) ?? type.split('/').pop() ?? type;
  }

  private cacheTypeLabels(resources: AzureResource[]): void {
    for (const resource of resources) {
      const type = resource.type.toLowerCase();
      if (this.labels.has(type)) { continue; }
      this.catalog.getDisplayName(type).pipe(takeUntil(this.destroy$)).subscribe((label) => {
        this.labels.set(type, label);
      });
    }
  }
}
