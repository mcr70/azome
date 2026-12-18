import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { TextFilterComponent } from '@components/text-filter/text-filter.component';
import { ResourceSelectionBarComponent } from '@components/resource-selection-bar.component';
import { ResourceDetailPaneComponent } from '@components/resources/resource-detail-pane.component';
import { DataBrowsePaneComponent } from './data-browse-pane.component';
import { AzureDataResource } from '@services/azure/data.model';
import { AzureResource, AzureResourceDetail, ResourceGraphService } from '@services/azure/resource-graph.service';
import { ResourceDetailPanelService, ResourcePanelConfig } from '@services/azome/resource-detail-panel.service';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceDataBrowserRegistryService } from '@services/azome/resource-data-browser.registry';
import { PerspectiveCardAction, PerspectiveConfig, PerspectiveTabConfig } from '@app/models/perspective-config.model';
import { selectFloatingPanel, selectPinnedPanels } from '../perspective-utils';
import { Subject, Subscription, takeUntil } from 'rxjs';
import { DeclarativeResourceViewComponent } from '../declarative-resource-view.component';

@Component({
  selector: 'app-data-perspective',
  standalone: true,
  imports: [
    ResourceDetailPaneComponent,
    DataBrowsePaneComponent,
    TextFilterComponent,
    ResourceSelectionBarComponent,
    DeclarativeResourceViewComponent
  ],
  templateUrl: './data-perspective.component.html',
  styleUrls: ['../perspective-shared.scss']
})
export class DataPerspectiveComponent implements OnInit, OnDestroy {
  @ViewChild(DeclarativeResourceViewComponent)
  private declarativeView?: DeclarativeResourceViewComponent;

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

  constructor(
    private readonly resourceGraph: ResourceGraphService,
    private readonly panelService: ResourceDetailPanelService,
    private readonly configService: PerspectiveConfigService,
    private readonly dataBrowsers: ResourceDataBrowserRegistryService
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

  public get filteredResources(): DeclarativeResourceViewComponent['filteredResources'] {
    return this.declarativeView?.filteredResources ?? [];
  }

  public get categoryGroups(): DeclarativeResourceViewComponent['groups'] {
    return this.declarativeView?.groups ?? [];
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
  public isBrowsable(resource: AzureResource): boolean {
    return this.dataBrowsers.getComponent(resource.type) !== null;
  }

  /** Loads resource details and opens the existing data Browse pane. */
  public openBrowse(resource: AzureResource, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.resourceGraph.getResourceDetails(resource.id).pipe(takeUntil(this.destroy$)).subscribe({
      next: (details) => { if (details) { this.browseResource = details; } },
      error: (error: unknown) => console.error('Failed to open data browser:', error)
    });
  }

  /** Routes configured card actions to the Data perspective's browse and details flows. */
  public handleResourceAction(
    action: PerspectiveCardAction,
    resource: AzureResource,
    event?: Event
  ): void {
    if (action === 'browse' && this.isBrowsable(resource)) {
      this.openBrowse(resource, event);
    } else if (action === 'details') {
      this.openResourceDetails(resource.id, event);
    }
  }

  /** Allows only card actions supported by the Data perspective and selected resource. */
  public readonly canUseCardAction = (
    action: PerspectiveCardAction,
    resource: AzureResource
  ): boolean => action !== 'browse' || this.isBrowsable(resource);

  public closePanel(panelId: string): void { this.panelService.closePanel(panelId); }
  public closeBrowse(): void { this.browseResource = null; }
  public togglePanelPin(panelId: string): void { this.panelService.togglePin(panelId); }

}
