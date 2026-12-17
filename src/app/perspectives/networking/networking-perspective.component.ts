// src/app/perspectives/networking/networking-perspective.component.ts

import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subject } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import {
  NetworkTopology,
  ResourceGraphService
} from '@services/azure/resource-graph.service';
import { NetworkGraphComponent } from './network-graph.component';
import { ResourceDetailPaneComponent } from '@components/resources/resource-detail-pane.component';
import { ResourceDetailPanelService, ResourcePanelConfig } from '@services/azome/resource-detail-panel.service';
import { ResourceTypeIconComponent } from '@components/resource-card/resource-type-icon.component';
import { ResourceCardComponent } from '@components/resource-card/resource-card.component';
import { ResourceGridSelectionComponent } from '@components/resource-grid-selection/resource-grid-selection.component';
import { TextFilterComponent } from '@components/text-filter/text-filter.component';
import { ResourceSelectionBarComponent } from '@components/resource-selection-bar.component';
import { matchesTextFilter } from '@app/utils/text-filter';
import { SelectedAzureResource } from '@services/azome/resource-selection.service';
import {
  selectFloatingPanel,
  selectPinnedPanels,
  shortResourceTypeName
} from '../perspective-utils';

import { ResourceNsgActionComponent } from '@app/components/resource-card/actions/resource-nsg-action.component';
import { ResourceSubnetActionComponent } from '@app/components/resource-card/actions/resource-subnet-action.component';
import { ResourceRouteTableActionComponent } from '@app/components/resource-card/actions/resource-route-table-action.component';
import { ResourceDetailsActionComponent } from '@app/components/resource-card/actions/resource-details-action.component';
import { PerspectiveConfig, PerspectiveTabConfig } from '@app/models/perspective-config.model';
import { AzureResource } from '@services/azure/resource-graph.service';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { PerspectiveGroup, groupResourcesByLevels } from '../perspective-grouping.util';
import { PerspectiveCategoryComponent } from '../perspective-category.component';
import { PerspectiveTypeComponent } from '../perspective-type.component';

type NetworkingResource = AzureResource & { category?: string };

/**
 * Networking perspective.
 *
 * Shows the virtual network topologies of the subscription either as a card
 * list or as an interactive graph, including subnets, peerings, and the
 * attached network security groups and route tables.
 */
@Component({
  selector: 'app-networking-perspective',
  standalone: true,
  imports: [
    NetworkGraphComponent,
    ResourceDetailPaneComponent,
    ResourceTypeIconComponent,
    ResourceCardComponent,
    ResourceGridSelectionComponent,
    TextFilterComponent,
    ResourceSelectionBarComponent,
    ResourceNsgActionComponent,
    ResourceRouteTableActionComponent,
    ResourceDetailsActionComponent,
    PerspectiveCategoryComponent,
    PerspectiveTypeComponent
  ],
  templateUrl: './networking-perspective.component.html',
  styleUrls: ['../perspective-shared.scss', './networking-perspective.component.scss']
})
export class NetworkingPerspectiveComponent implements OnInit, OnDestroy {
  public config: PerspectiveConfig | null = null;
  public resources: NetworkingResource[] = [];
  public topologies: NetworkTopology[] = [];
  public filteredTopologies: NetworkTopology[] = [];
  public loading = false;
  public error: string | null = null;
  public activeTab = 'categories';
  public filterQuery = '';
  public loadingDetails = false;
  public panels: ResourcePanelConfig[] = [];

  private readonly destroy$ = new Subject<void>();
  private readonly typeLabels = new Map<string, string>();

  constructor(
    private readonly resourceGraph: ResourceGraphService,
    private readonly panelService: ResourceDetailPanelService,
    private readonly configService: PerspectiveConfigService,
    private readonly catalog: ResourceCatalogService
  ) {}

  /** 
   * Loads the network topologies and mirrors the shared panel state. 
   */
  public ngOnInit(): void {
    this.configService.getPerspective('networking')
      .pipe(takeUntil(this.destroy$))
      .subscribe((config) => {
        this.config = config;
        this.activeTab = config?.defaultTab ?? 'categories';
        this.loadResources();
      });
    this.loadTopologies();
    this.panelService.panels$
      .pipe(takeUntil(this.destroy$))
      .subscribe((panels) => this.panels = panels);
  }

  public get activeConfig(): PerspectiveTabConfig | undefined {
    return this.config?.tabs?.find((tab) => tab.id === this.activeTab);
  }

  public get filteredResources(): NetworkingResource[] {
    return this.resources.filter((resource) => matchesTextFilter(
      this.filterQuery, resource.category, this.typeLabel(resource.type), resource.resourceGroup, resource.name
    ));
  }

  public get filteredGroups(): PerspectiveGroup<NetworkingResource>[] {
    return groupResourcesByLevels(this.filteredResources, this.activeConfig?.grouping?.levels ?? [],
      (type) => this.typeLabels.get(type) ?? type);
  }

  public selectTab(id: string): void {
    if (id === this.activeTab) {
      return;
    }
    this.activeTab = id;
    if (id === 'categories') {
      this.loadResources();
    }
  }

  public loadResources(): void {
    const query = this.activeConfig?.query?.kql;
    if (!query) {
      return;
    }
    this.loading = true;
    this.error = null;
    this.resourceGraph.executeObjectQuery<NetworkingResource>(query, true)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (resources) => {
          this.resources = resources;
          this.cacheTypeLabels(resources);
          this.loading = false;
        },
        error: (error: unknown) => {
          console.error('Failed to load networking resources:', error);
          this.error = 'Networking resources could not be loaded. Check your subscription access and try again.';
          this.loading = false;
        }
      });
  }

  public refresh(): void {
    this.loadResources();
    this.loadTopologies();
  }

  private cacheTypeLabels(resources: NetworkingResource[]): void {
    for (const resource of resources) {
      if (this.typeLabels.has(resource.type)) {
        continue;
      }
      this.catalog.getDisplayName(resource.type)
        .pipe(takeUntil(this.destroy$))
        .subscribe((label) => this.typeLabels.set(resource.type, label));
    }
  }

  private typeLabel(type: string): string {
    return this.typeLabels.get(type) ?? type;
  }

  /** 
   * Cleans up subscriptions when the component is destroyed. 
   */
  public ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /** Panels pinned into the side-by-side slots. */
  public get pinnedPanels(): ResourcePanelConfig[] {
    return selectPinnedPanels(this.panels);
  }

  /** The floating resource details panel, if one is open. */
  public get floatingPanel(): ResourcePanelConfig | null {
    return selectFloatingPanel(this.panels);
  }

  /**
   * Opens resource details for a node selected in the network graph.
   * 
   * @param resourceId ARM resource ID of the selected graph node.
   */
  public onGraphResourceSelect(resourceId: string): void {
    this.openResourceDetails(resourceId);
  }

  /**
   * Opens the resource details panel for an ARM top-level resource such as a
   * network security group or a route table. The full resource JSON is
   * fetched via the Azure Resource Graph API.
   * 
   * @param resourceId ARM resource ID; ignored when empty (unassigned NSG/route table).
   * @param event Optional click event; prevented to keep the card selection.
   */
  public openResourceDetails(resourceId: string | null | undefined, event?: Event): void {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }

    if (!resourceId) {
      return;
    }

    this.loadingDetails = true;
    this.resourceGraph.getResourceDetails(resourceId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (details) => {
          if (details) {
            this.panelService.openPanel(details);
          }
          this.loadingDetails = false;
        },
        error: (err) => {
          console.error('Failed to fetch resource details:', err);
          this.loadingDetails = false;
        }
      });
  }

  /**
   * Applies a new text filter to the topology list.
   * 
   * @param query Filter text entered by the user.
   */
  public onFilterChange(query: string): void {
    this.filterQuery = query;
    this.updateFilteredTopologies();
  }

  /**
   * Returns the short display name of a full resource type.
   * 
   * @param fullType Full Azure resource type.
   * @returns The last type segment, or "Resource" when the type is empty.
   */
  public getShortType(fullType: string): string {
    return shortResourceTypeName(fullType);
  }

  /**
   * Builds the ARM resource ID of a subnet.
   * 
   * @param topologyId Virtual network resource ID.
   * @param subnetName Subnet name inside the virtual network.
   * @returns The subnet resource ID.
   */
  public subnetResourceId(topologyId: string, subnetName: string): string {
    return `${topologyId}/subnets/${subnetName}`;
  }

  /**
   * Maps the subnets of a virtual network into selectable resources for the
   * subnet grid selection.
   * 
   * @param topology Virtual network topology.
   * @returns Selection entries for every subnet of the network.
   */
  public subnetSelectionResources(topology: NetworkTopology): SelectedAzureResource[] {
    return topology.subnets.map((subnet) => ({
      id: this.subnetResourceId(topology.id, subnet.name),
      type: 'Microsoft.Network/virtualNetworks/subnets',
      name: subnet.name,
      resourceGroup: topology.resourceGroup
    }));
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

  /** Loads the virtual network topologies of the configured subscription. */
  public loadTopologies(): void {
    this.loading = true;
    this.error = null;

    this.resourceGraph.getNetworkTopologies()
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (topologies) => {
          this.topologies = topologies;
          this.updateFilteredTopologies();
          this.loading = false;
        },
        error: (error) => {
          console.error('Failed to load network topology:', error);
          this.error = error.message || 'Azure Resource Graph did not return the network topology.';
          this.loading = false;
        }
      });
  }

  /**
   * Recomputes the filtered topology list. A network stays visible when the
   * network itself matches or when at least one of its subnets matches; only
   * the matching subnets of a network are shown.
   */
  private updateFilteredTopologies(): void {
    if (!this.filterQuery.trim()) {
      this.filteredTopologies = this.topologies;
      return;
    }

    this.filteredTopologies = this.topologies
      .map((topology) => ({
        ...topology,
        subnets: topology.subnets.filter((subnet) =>
          matchesTextFilter(
            this.filterQuery,
            topology.resourceGroup,
            topology.name,
            subnet.name,
            subnet.networkSecurityGroupName,
            subnet.routeTableName
          )
        )
      }))
      .filter((topology) =>
        matchesTextFilter(this.filterQuery, topology.resourceGroup, topology.name)
        || topology.subnets.length > 0
      );
  }
}
