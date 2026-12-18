import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { ResourceSelectionBarComponent } from '@components/resource-selection-bar.component';
import { ResourceDetailPaneComponent } from '@components/resources/resource-detail-pane.component';
import { TextFilterComponent } from '@components/text-filter/text-filter.component';
import { Subject, Subscription, takeUntil } from 'rxjs';
import { PerspectiveConfig, PerspectiveTabConfig } from '@app/models/perspective-config.model';
import { AzureResource, ResourceGraphService } from '@services/azure/resource-graph.service';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceDetailPanelService, ResourcePanelConfig } from '@services/azome/resource-detail-panel.service';
import { selectFloatingPanel, selectPinnedPanels } from '../perspective-utils';
import { DeclarativeResourceViewComponent } from '../declarative-resource-view.component';

type AppPerspectiveResource = AzureResource & {
  kind?: string;
  tags?: Record<string, string>;
};

@Component({
  selector: 'app-app-perspective',
  standalone: true,
  imports: [ResourceDetailPaneComponent, TextFilterComponent, ResourceSelectionBarComponent,
    DeclarativeResourceViewComponent],
  templateUrl: './app-perspective.component.html',
  styleUrls: ['../perspective-shared.scss', './app-perspective.component.scss']
})
export class AppPerspectiveComponent implements OnInit, OnDestroy {
  @ViewChild(DeclarativeResourceViewComponent)
  private declarativeView?: DeclarativeResourceViewComponent;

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

  constructor(
    private readonly graph: ResourceGraphService,
    private readonly configService: PerspectiveConfigService,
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

  public get pinnedPanels(): ResourcePanelConfig[] { return selectPinnedPanels(this.panels); }
  public get floatingPanel(): ResourcePanelConfig | null { return selectFloatingPanel(this.panels); }

  public get filteredResources(): AzureResource[] {
    return this.declarativeView?.filteredResources ?? [];
  }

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

  /** Opens the details pane for the resource action emitted by the declarative view. */
  public handleResourceAction(action: string, resourceId: string): void {
    if (action === 'details') {
      this.selectResourceById(resourceId);
    }
  }

  public closePanel(panelId: string): void { this.panelService.closePanel(panelId); }
  public togglePanelPin(panelId: string): void { this.panelService.togglePin(panelId); }

}
