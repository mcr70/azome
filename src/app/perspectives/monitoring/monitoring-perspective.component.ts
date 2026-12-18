import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { LucideDynamicIcon, LucideSearch, LucideX } from '@lucide/angular';
import { ActivatedRoute } from '@angular/router';
import { KqlComponent } from '@components/kql/kql.component';
import { Subject, Subscription } from 'rxjs';
import { switchMap, takeUntil } from 'rxjs/operators';
import {
  ActivityLogEvent,
  MonitoringResource,
  MonitoringService
} from '@services/azure/monitoring.service';
import { ResourceSelectionBarComponent } from '@components/resource-selection-bar.component';
import { ResourceCardComponent } from '@components/resource-card/resource-card.component';
import { ResourceGridSelectionComponent } from '@components/resource-grid-selection/resource-grid-selection.component';
import { ResourceDetailPaneComponent } from '@components/resources/resource-detail-pane.component';
import { TextFilterComponent } from '@components/text-filter/text-filter.component';
import { SelectedAzureResource, ResourceSelectionService } from '@services/azome/resource-selection.service';
import {
  AzureResourceDetail,
  ResourceGraphService
} from '@services/azure/resource-graph.service';
import {
  ResourceDetailPanelService,
  ResourcePanelConfig
} from '@services/azome/resource-detail-panel.service';
import { matchesTextFilter } from '@app/utils/text-filter';
import { PerspectiveCardAction, PerspectiveConfig, PerspectiveTabConfig } from '@app/models/perspective-config.model';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { groupResourcesByLevels, PerspectiveGroup } from '../perspective-grouping.util';
import { selectFloatingPanel, selectPinnedPanels } from '../perspective-utils';
import { ActivityLogComponent } from './activity-log/activity-log.component';
import { LinkedMetricResourceService } from './linked-metric-resource.service';
import { MetricsComponent } from './metrics/metrics.component';
import {
  DiagnosticSettingsScanScope,
  DiagnosticSettingsService
} from '@services/azure/diagnostic-settings.service';
import { DiagnosticSetting, DiagnosticSettingsResult } from '@services/azure/diagnostic-settings.model';
import { ResourceGroup, ResourceGroupService } from '@services/azure/resource-group.service';
import { ResourceDetailsActionComponent } from '@app/components/resource-card/actions/resource-details-action.component';
import { ResourceMetricsActionComponent } from '@app/components/resource-card/actions/resource-metrics-action.component';
import { PerspectiveCategoryComponent } from '../perspective-category.component';
import { PerspectiveTypeComponent } from '../perspective-type.component';
import { DeclarativeResourceViewComponent } from '../declarative-resource-view.component';

type MonitoringTab = 'overview' | 'metrics' | 'activity' | 'logs';

/**
 * Shell of the Monitoring perspective.
 *
 * Orchestrates the overview, metrics, and activity log tabs, loads the
 * monitoring resource inventory and diagnostic settings, and resolves
 * deep links into the Metrics view via {@link LinkedMetricResourceService}.
 */
@Component({
  selector: 'app-monitoring-perspective',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    LucideDynamicIcon,
    KqlComponent,
    ActivityLogComponent,
    MetricsComponent,
    ResourceCardComponent,
    ResourceGridSelectionComponent,
    ResourceDetailPaneComponent,
    ResourceSelectionBarComponent,
    TextFilterComponent,
    ResourceDetailsActionComponent,
    ResourceMetricsActionComponent,
    PerspectiveCategoryComponent,
    PerspectiveTypeComponent,
    DeclarativeResourceViewComponent
  ],
  templateUrl: './monitoring-perspective.component.html',
  styleUrls: ['../perspective-shared.scss', './monitoring-perspective.component.scss']
})
export class MonitoringPerspectiveComponent implements OnInit, OnDestroy {
  @ViewChild('diagnosticScanDialog') private diagnosticScanDialog?: ElementRef<HTMLDialogElement>;
  public readonly searchIcon = LucideSearch.icon;
  public readonly closeIcon = LucideX.icon;
  public config: PerspectiveConfig | null = null;
  public kqlWorkspace: { id: string; name: string } | null = null;
  public kqlTargetResource: SelectedAzureResource | null = null;
  public activeTab: MonitoringTab = 'overview';
  public resources: MonitoringResource[] = [];
  public activityEvents: ActivityLogEvent[] = [];
  public loadingActivity = false;
  public activityError: string | null = null;
  public loading = false;
  public error: string | null = null;
  public filterQuery = '';
  public panels: ResourcePanelConfig[] = [];
  public selectedResources: SelectedAzureResource[] = [];
  public diagnosticSettings: DiagnosticSetting[] = [];
  public diagnosticFailures: DiagnosticSettingsResult['failures'] = [];
  public loadingDiagnostics = false;
  public diagnosticError: string | null = null;
  public diagnosticScanScope: 'subscription' | 'resourceGroup' = 'subscription';
  public diagnosticResourceGroups: ResourceGroup[] = [];
  public selectedDiagnosticResourceGroup = '';
  public linkedMetricResource: SelectedAzureResource | null = null;
  public linkedMetricResourceLoading = false;
  public linkedMetricResourceError: string | null = null;

  private readonly destroy$ = new Subject<void>();
  private detailRequestId = 0;
  private diagnosticRequest?: Subscription;
  private activityRequest?: Subscription;
  private resourceRequest?: Subscription;
  private readonly labels = new Map<string, string>();

  constructor(
    private readonly monitoring: MonitoringService,
    private readonly resourceSelection: ResourceSelectionService,
    private readonly panelService: ResourceDetailPanelService,
    private readonly resourceGraph: ResourceGraphService,
    private readonly diagnostics: DiagnosticSettingsService,
    private readonly resourceGroups: ResourceGroupService,
    private readonly linkedResource: LinkedMetricResourceService,
    private readonly route: ActivatedRoute,
    private readonly configService: PerspectiveConfigService,
    private readonly catalog: ResourceCatalogService
  ) {}

  /**
   * Subscribes to shared selection and panel state, watches the `resourceId`
   * query parameter for metric deep links, and loads the monitoring data.
   */
  public ngOnInit(): void {
    if (this.route.routeConfig?.path === 'monitoring/metrics') {
      this.activeTab = 'metrics';
    }

    this.resourceSelection.selectedResources$
      .pipe(takeUntil(this.destroy$))
      .subscribe((resources) => this.selectedResources = resources);
    this.panelService.panels$
      .pipe(takeUntil(this.destroy$))
      .subscribe((panels) => this.panels = panels);
    this.watchLinkedMetricResource();
    this.loadCachedDiagnosticSettings();
    this.configService.getPerspective('monitoring')
      .pipe(takeUntil(this.destroy$))
      .subscribe((config) => {
        this.config = config;
        if (this.activeTab === 'overview') {
          this.activeTab = (config?.defaultTab as MonitoringTab) ?? 'overview';
        }
        this.loadMonitoringData();
      });
  }

  public ngOnDestroy(): void {
    this.resourceRequest?.unsubscribe();
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** Configuration for the currently selected Monitoring tab. */
  public get activeConfig(): PerspectiveTabConfig | undefined {
    return this.config?.tabs?.find((tab) => tab.id === this.activeTab);
  }

  /** Monitoring resources matching the current text filter. */
  public get filteredResources(): MonitoringResource[] {
    return this.resources.filter((resource) =>
      matchesTextFilter(this.filterQuery, resource.resourceGroup, resource.name, resource.type)
    );
  }

  /** Monitoring inventory shown by the declarative list, excluding its custom diagnostics section. */
  public get overviewResources(): MonitoringResource[] {
    return this.resources.filter((resource) => resource.category !== 'Data Collection & Diagnostics');
  }

  /** Diagnostic settings matching the current text filter. */
  public get filteredDiagnosticSettings(): DiagnosticSetting[] {
    return this.diagnosticSettings.filter((setting) =>
      matchesTextFilter(
        this.filterQuery,
        setting.name,
        setting.type,
        setting.source.id,
        setting.source.name,
        ...setting.destinations.map((destination) => `${destination.id} ${destination.eventHubName ?? ''}`)
      )
    );
  }

  /**
   * Data collection rules and endpoints belonging to the Diagnostic settings category.
   *
   * @returns Type groups for diagnostic configuration resources.
   */
  public get diagnosticResourceTypes(): PerspectiveGroup<MonitoringResource>[] {
    const diagnosticResources = this.filteredResources.filter(
      (resource) => resource.category === 'Data Collection & Diagnostics'
    );
    const categoryGroup = groupResourcesByLevels(
      diagnosticResources,
      this.activeConfig?.grouping?.levels ?? [],
      (type) => this.resourceTypeLabel(type)
    );

    return categoryGroup[0]?.children ?? [];
  }

  /**
   * Total number of resource types in the Diagnostic settings category.
   *
   * @returns Total count of resource types.
   */
  public get diagnosticCategoryTypeCount(): number {
    return this.diagnosticResourceTypes.length + 1;
  }

  /** Total resources and diagnostic settings in the shared Overview group. */
  public get diagnosticCategoryResourceCount(): number {
    return this.diagnosticResourceTypes.reduce((count, group) => count + group.resources.length, 0)
      + this.filteredDiagnosticSettings.length;
  }

  /** Panels pinned into the side-by-side slots. */
  public get pinnedPanels(): ResourcePanelConfig[] {
    return selectPinnedPanels(this.panels);
  }

  /** The floating resource details panel, if one is open. */
  public get floatingPanel(): ResourcePanelConfig | null {
    return selectFloatingPanel(this.panels);
  }

  /** Loads configured Overview resources and activity log independently. */
  public loadMonitoringData(): void {
    this.loadingActivity = true;
    this.activityError = null;
    this.loadOverviewResources();

    this.activityRequest?.unsubscribe();
    this.activityRequest = this.monitoring.getActivityLog()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (activity) => {
          this.activityEvents = activity.sort((a, b) =>
            new Date(b.eventTimestamp).getTime() - new Date(a.eventTimestamp).getTime()
          );
          this.loadingActivity = false;
        },
        error: (error: unknown) => {
          console.error('Failed to load activity log:', error);
          this.activityError = 'Activity log could not be loaded. '
            + 'Check that your account has Reader access to this subscription.';
          this.loadingActivity = false;
        }
      });
  }

  /** Loads the configured Overview query and replaces any request still in flight. */
  private loadOverviewResources(): void {
    const query = this.config?.tabs?.find((tab) => tab.id === 'overview')?.query?.kql;
    this.resourceRequest?.unsubscribe();
    if (!query) {
      this.loading = false;
      return;
    }

    this.loading = true;
    this.error = null;
    this.resourceRequest = this.resourceGraph.executeObjectQuery<MonitoringResource>(query)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (resources) => {
          this.resources = resources;
          this.loading = false;
          this.cacheTypeLabels(resources);
        },
        error: (error: unknown) => {
          console.error('Failed to load monitoring resources:', error);
          this.error = 'Monitoring resources could not be loaded. '
            + 'Check that your account has Reader access to this subscription.';
          this.loading = false;
        }
      });
  }

  /** Runs the selected diagnostic settings scan, replacing any scan still in flight. */
  public loadDiagnosticSettings(): void {
    const scope: DiagnosticSettingsScanScope = this.diagnosticScanScope === 'resourceGroup'
      ? { resourceGroup: this.selectedDiagnosticResourceGroup }
      : {};
    if (this.diagnosticScanScope === 'resourceGroup' && !scope.resourceGroup) {
      return;
    }

    this.diagnosticRequest?.unsubscribe();
    this.loadingDiagnostics = true;
    this.diagnosticError = null;
    this.diagnosticRequest = this.diagnostics.scanDiagnosticSettings(scope)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (result) => {
          this.diagnosticSettings = result.settings;
          this.diagnosticFailures = result.failures;
          this.loadingDiagnostics = false;
          this.diagnosticScanDialog?.nativeElement.close();
        },
        error: (error: unknown) => {
          console.error('Failed to discover diagnostic settings:', error);
          this.diagnosticError = 'Diagnostic settings could not be discovered. Check your subscription access.';
          this.loadingDiagnostics = false;
        }
      });
  }

  /** Opens the dialog for choosing diagnostic settings scan scope. */
  public openDiagnosticScanDialog(): void {
    if (this.diagnosticResourceGroups.length === 0) {
      this.resourceGroups.getResourceGroups()
        .pipe(takeUntil(this.destroy$))
        .subscribe({
          next: (groups) => {
            this.diagnosticResourceGroups = groups;
            this.diagnosticScanDialog?.nativeElement.showModal();
          },
          error: () => this.diagnosticError = 'Resource groups could not be loaded.'
        });
      return;
    }
    this.diagnosticScanDialog?.nativeElement.showModal();
  }

  /** Closes the diagnostic settings scan dialog. */
  public closeDiagnosticScanDialog(): void {
    this.diagnosticScanDialog?.nativeElement.close();
  }

  /** Stores the resource group selected in the scan dialog. */
  public selectDiagnosticResourceGroup(event: Event): void {
    this.selectedDiagnosticResourceGroup = (event.target as HTMLSelectElement).value;
  }

  /** Loads cached diagnostic settings without contacting Azure. */
  private loadCachedDiagnosticSettings(): void {
    const cached = this.diagnostics.getCachedDiagnosticSettings();
    this.diagnosticSettings = cached.settings;
    this.diagnosticFailures = cached.failures;
  }

  /**
   * Activates a monitoring tab.
   *
   * @param tab Tab to activate.
   */
  public selectTab(tab: string): void {
    this.activeTab = tab as MonitoringTab;
    if (tab === 'overview') {
      if (!this.resourceRequest || this.resourceRequest.closed) {
        this.loadOverviewResources();
      }
      return;
    }

    this.resourceRequest?.unsubscribe();
    this.loading = false;
  }

  /** Moves focus and selection through configured Monitoring tabs.
   *
   * @param event Keyboard event from a tab button.
   * @param tabId Identifier of the tab that received the event.
   */
  public onTabKeydown(event: KeyboardEvent, tabId: string): void {
    const tabs = this.config?.tabs ?? [];
    const currentIndex = tabs.findIndex((tab) => tab.id === tabId);
    if (currentIndex < 0 || tabs.length === 0) {
      return;
    }

    let targetIndex = currentIndex;
    if (event.key === 'ArrowRight') {
      targetIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === 'ArrowLeft') {
      targetIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === 'Home') {
      targetIndex = 0;
    } else if (event.key === 'End') {
      targetIndex = tabs.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const target = tabs[targetIndex];
    this.selectTab(target.id);
    document.getElementById(`${target.id}-tab`)?.focus();
  }

  /**
   * Opens the KQL dialog for a Log Analytics workspace card.
   *
   * @param resource Workspace resource whose card action was clicked.
   * @param event Click event; prevented so the card selection does not change.
   */
  public openWorkspaceQuery(resource: MonitoringResource, event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    const workspaceId = resource.properties?.customerId;
    if (workspaceId) {
      this.kqlWorkspace = { id: workspaceId, name: resource.name };
      this.kqlTargetResource = this.activeTab === 'logs' ? this.linkedMetricResource : null;
    }
  }

  /** Routes declarative monitoring card actions to the host perspective. */
  public handleOverviewResourceAction(
    action: PerspectiveCardAction,
    resourceId: string,
    event?: Event
  ): void {
    if (action === 'details') {
      this.openResourceDetails(resourceId, event);
    }
  }

  /**
   * Opens the resource details panel for a monitoring resource. Diagnostic
   * settings already hold their full payload and open without a Graph query;
   * stale responses are ignored when the user clicks another card meanwhile.
   *
   * @param resourceId ARM resource ID of the clicked resource.
   * @param event Optional click event; prevented to keep the card selection.
   */
  public openResourceDetails(resourceId: string, event?: Event): void {
    event?.preventDefault();
    event?.stopPropagation();

    const requestId = ++this.detailRequestId;
    const diagnostic = this.diagnosticSettings.find((setting) => setting.id === resourceId);
    if (diagnostic) {
      this.panelService.openPanel(diagnostic);
      return;
    }
    this.resourceGraph.getResourceDetails(resourceId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (details: AzureResourceDetail | null) => {
          if (requestId !== this.detailRequestId) {
            return;
          }

          if (details) {
            this.panelService.openPanel(details);
          }
        },
        error: (error: unknown) => {
          if (requestId !== this.detailRequestId) {
            return;
          }

          console.error('Failed to fetch monitoring resource details:', error);
        }
      });
  }

  /**
   * Returns the display label for a monitoring resource type.
   *
   * @param type Full Azure resource type.
   * @returns A friendly label, falling back to the last type segment.
   */
  public resourceTypeLabel(type: string): string {
    return this.labels.get(type.toLowerCase()) ?? type.split('/').pop() ?? type;
  }

  /** Caches catalog display names for resource types returned by the Overview query.
   *
   * @param resources Resources returned by the configured Overview query.
   */
  private cacheTypeLabels(resources: MonitoringResource[]): void {
    for (const resource of resources) {
      const type = resource.type.toLowerCase();
      if (this.labels.has(type)) { continue; }
      this.catalog.getDisplayName(type).pipe(takeUntil(this.destroy$)).subscribe((label) => {
        this.labels.set(type, label);
      });
    }
  }

  /**
   * Closes a resource details panel.
   *
   * @param panelId Identifier of the panel to close.
   */
  public closePanel(panelId: string): void {
    this.panelService.closePanel(panelId);
  }

  /**
   * Changes the pinned state of a resource details panel.
   *
   * @param panelId Identifier of the panel to pin or unpin.
   */
  public togglePanelPin(panelId: string): void {
    this.panelService.togglePin(panelId);
  }

  /**
   * Mirrors the `resourceId` query parameter into the linked metric resource
   * state and switches to the Metrics tab whenever a deep link arrives.
   */
  private watchLinkedMetricResource(): void {
    this.route.queryParamMap
      .pipe(
        switchMap((params) => {
          const resourceId = params.get('resourceId');
          const requestedView = params.get('view');

          if (requestedView === 'logs') {
            this.activeTab = 'logs';
          } else if (resourceId) {
            this.activeTab = 'metrics';
          }

          return this.linkedResource.resolve(resourceId);
        }),
        takeUntil(this.destroy$)
      )
      .subscribe((state) => {
        this.linkedMetricResource = state.resource;
        this.linkedMetricResourceError = state.error;
        this.linkedMetricResourceLoading = state.loading;
        if (!state.loading && state.resource && this.activeTab === 'logs') {
          this.kqlTargetResource = state.resource;
        }
      });
  }
}
