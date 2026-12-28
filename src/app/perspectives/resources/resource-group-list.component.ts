import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { Router } from '@angular/router';
import { TextFilterComponent } from '@components/text-filter/text-filter.component';
import { KqlComponent } from '@components/kql/kql.component';
import { ResourceWorkspaceQueryActionComponent } from '@app/components/resource-card/actions';
import { AzureResource, ResourceGraphService } from '@services/azure/resource-graph.service';
import { PerspectiveConfig, PerspectiveTabConfig } from '@app/models/perspective-config.model';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceDetailPanelService } from '@services/azome/resource-detail-panel.service';
import { DeclarativeResourceViewComponent } from '../declarative-resource-view.component';
import { Subject, Subscription, takeUntil } from 'rxjs';

@Component({
  selector: 'app-resource-group-list',
  standalone: true,
  imports: [
    TextFilterComponent,
    KqlComponent,
    ResourceWorkspaceQueryActionComponent,
    DeclarativeResourceViewComponent
  ],
  templateUrl: './resource-group-list.component.html',
  styleUrls: ['../perspective-shared.scss', './resource-group-list.component.scss']
})
export class ResourceGroupListComponent implements OnInit, OnDestroy {
  @ViewChild(DeclarativeResourceViewComponent)
  private declarativeView?: DeclarativeResourceViewComponent;

  public config: PerspectiveConfig | null = null;
  public resources: AzureResource[] = [];
  public loading = false;
  public loadingDetails = false;
  public error: string | null = null;
  public filterQuery = '';
  public kqlWorkspace: { id: string; name: string } | null = null;

  private readonly destroy$ = new Subject<void>();
  private resourceRequest?: Subscription;

  constructor(
    private readonly graph: ResourceGraphService,
    private readonly configService: PerspectiveConfigService,
    private readonly panelService: ResourceDetailPanelService,
    private readonly router: Router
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

  public get filteredGroups(): DeclarativeResourceViewComponent['groups'] {
    return this.declarativeView?.groups ?? [];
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

  /**
   * Handles card actions emitted by the shared resource list.
   *
   * @param action Action identifier emitted from the card.
   * @param resourceId ARM resource ID of the target resource.
   */
  public handleResourceAction(action: string, resourceId: string): void {
    if (action === 'details') {
      this.selectResourceById(resourceId);
      return;
    }

    if (action === 'vnetGraph') {
      void this.router.navigate(['/networking'], {
        queryParams: {
          tab: 'graph',
          vnet: resourceId,
          returnTo: '/rg'
        }
      });
    }
  }

  /** Loads the Log Analytics workspace ID and opens its KQL dialog. */
  public openWorkspaceQuery(resource: AzureResource, event: Event): void {
    event.preventDefault();
    event.stopPropagation();

    this.graph.getResourceDetails(resource.id).pipe(takeUntil(this.destroy$)).subscribe((details) => {
      const workspaceId = details?.properties?.customerId;
      if (workspaceId) {
        this.kqlWorkspace = { id: workspaceId, name: details.name || resource.name };
      }
    });
  }

  /** Closes the KQL dialog. */
  public closeWorkspaceQuery(): void {
    this.kqlWorkspace = null;
  }
}
