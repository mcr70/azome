// src/app/perspectives/networking/networking-perspective.component.ts

import { Component, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { LucideChartNetwork, LucideDynamicIcon } from '@lucide/angular';
import { map, Subject, Subscription } from 'rxjs';
import { takeUntil } from 'rxjs/operators';
import {
  AzureResourceDetail,
  NetworkingInventoryResource,
  NetworkSubnet,
  NetworkTopology,
  ResourceGraphService
} from '@services/azure/resource-graph.service';
import { NetworkGraphComponent } from './network-graph.component';
import { ResourceDetailPaneComponent } from '@components/resources/resource-detail-pane.component';
import { ResourceDetailPanelService, ResourcePanelConfig } from '@services/azome/resource-detail-panel.service';
import { ResourceTypeIconComponent } from '@components/resource-card/resource-type-icon.component';
import { ResourceCardComponent } from '@components/resource-card/resource-card.component';
import { ResourceDetailsActionComponent } from '@components/resource-card/actions';
import { ResourceGridSelectionComponent } from '@components/resource-grid-selection/resource-grid-selection.component';
import { TextFilterComponent } from '@components/text-filter/text-filter.component';
import { ResourceSelectionBarComponent } from '@components/resource-selection-bar.component';
import { matchesTextFilter } from '@app/utils/text-filter';
import { SelectedAzureResource } from '@services/azome/resource-selection.service';
import {
  selectFloatingPanel,
  selectPinnedPanels,
  resourceGroupFromId,
  shortResourceTypeName
} from '../perspective-utils';

import {
  PerspectiveCardAction,
  PerspectiveConfig,
  PerspectiveTabConfig
} from '@app/models/perspective-config.model';
import { PerspectiveConfigService } from '@services/azome/perspective-config.service';
import { DeclarativeResourceViewComponent } from '../declarative-resource-view.component';
import { SubnetGroupComponent } from './subnet-group.component';
import { PerspectiveTypeComponent } from '../perspective-type.component';
import { DnsViewComponent } from './dns-view.component';
import { VnetGraphComponent } from './vnet-graph/vnet-graph.component';
import {
  DnsGraphResource,
  DnsGroup,
  DnsRecordSelection,
  DnsResolverRelatedResource,
  DnsResource
} from './dns-view.service';

const GATEWAY_TYPE_NAMES: Record<string, string> = {
  'microsoft.network/applicationgateways': 'application gateway',
  'microsoft.network/virtualnetworkgateways': 'virtual network gateway vpn gateway',
  'microsoft.network/azurefirewalls': 'azure firewall',
  'microsoft.network/bastionhosts': 'bastion'
};

const DNS_RESOLVER_RELATED_TYPES = new Set([
  'microsoft.network/dnsresolvers/inboundendpoints',
  'microsoft.network/dnsresolvers/outboundendpoints',
  'microsoft.network/dnsforwardingrulesets',
  'microsoft.network/dnsforwardingrulesets/forwardingrules',
  'microsoft.network/dnsforwardingrulesets/virtualnetworklinks'
]);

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
    ResourceDetailsActionComponent,
    ResourceGridSelectionComponent,
    TextFilterComponent,
    ResourceSelectionBarComponent,
    DeclarativeResourceViewComponent,
    SubnetGroupComponent,
    PerspectiveTypeComponent,
    DnsViewComponent,
    VnetGraphComponent,
    LucideDynamicIcon
  ],
  templateUrl: './networking-perspective.component.html',
  styleUrls: ['../perspective-shared.scss', './networking-perspective.component.scss']
})
export class NetworkingPerspectiveComponent implements OnInit, OnDestroy {
  public readonly vnetGraphIcon = LucideChartNetwork.icon;
  public config: PerspectiveConfig | null = null;
  public resources: NetworkingInventoryResource[] = [];
  public resourceLoading = false;
  public resourceError: string | null = null;
  public topologies: NetworkTopology[] = [];
  public filteredTopologies: NetworkTopology[] = [];
  public loading = false;
  public error: string | null = null;
  public activeTab = 'categories';
  public filterQuery = '';
  public loadingDetails = false;
  public detailsError: string | null = null;
  public panels: ResourcePanelConfig[] = [];
  public dnsResources: DnsResource[] = [];
  public dnsResolverRelatedResources: DnsResolverRelatedResource[] = [];
  public dnsLoading = false;
  public dnsError: string | null = null;
  public selectedVnetGraph: NetworkTopology | null = null;
  public vnetGraphInventory: AzureResourceDetail[] = [];

  @ViewChild(VnetGraphComponent) private vnetGraphDialog?: VnetGraphComponent;
  private vnetGraphTrigger: HTMLElement | null = null;

  private readonly destroy$ = new Subject<void>();
  private readonly inventoryById = new Map<string, AzureResourceDetail>();
  private readonly dnsInventoryById = new Map<string, AzureResourceDetail>();
  private resourceRequest?: Subscription;
  private resourceDetailsRequest?: Subscription;

  constructor(
    private readonly resourceGraph: ResourceGraphService,
    private readonly panelService: ResourceDetailPanelService,
    private readonly configService: PerspectiveConfigService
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
        this.loadDnsResources();
      });
    this.panelService.panels$
      .pipe(takeUntil(this.destroy$))
      .subscribe((panels) => {
        const hadPanels = this.panels.length > 0;
        this.panels = panels;
        if (hadPanels && panels.length === 0 && this.selectedVnetGraph) {
          queueMicrotask(() => this.vnetGraphDialog?.focusDialog());
        }
      });
  }

  public get activeConfig(): PerspectiveTabConfig | undefined {
    return this.config?.tabs?.find((tab) => tab.id === this.activeTab);
  }

  public get privateEndpointIps(): string[] {
    return [...new Set(this.topologies.flatMap((topology) => topology.subnets.flatMap((subnet) =>
      subnet.privateEndpoints.flatMap((endpoint) => endpoint.networkInterfaces.flatMap((nic) => nic.privateIpAddresses))
    )))];
  }

  public selectTab(id: string): void {
    if (id === this.activeTab) {
      return;
    }
    this.activeTab = id;
  }

  /**
   * Opens the graph view for one virtual network from its category card.
   *
   * @param resourceId ARM resource ID of the virtual network.
   */
  public openVnetGraph(resourceId: string, event?: Event): void {
    this.selectedVnetGraph = this.topologies.find(
      (topology) => topology.id.toLowerCase() === resourceId.toLowerCase()
    ) ?? null;
    this.vnetGraphTrigger = event?.currentTarget instanceof HTMLElement
      ? event.currentTarget
      : null;
  }

  /** Closes the selected virtual network graph view and restores its opener focus. */
  public closeVnetGraph(): void {
    this.selectedVnetGraph = null;
    const trigger = this.vnetGraphTrigger;
    this.vnetGraphTrigger = null;
    trigger?.focus();
  }

  /**
   * Closes the modal graph when its backdrop is activated.
   *
   * @param event Click event from the graph backdrop.
   */
  public onVnetGraphBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget && !this.floatingPanel && this.pinnedPanels.length === 0) {
      this.closeVnetGraph();
    }
  }

  /** Loads one paginated inventory for both categories and network topology. */
  public loadResources(): void {
    const query = this.config?.tabs?.find((tab) => tab.id === 'categories')?.query?.kql;
    if (!query) {
      this.resourceError = 'The networking inventory query is not configured.';
      this.error = this.resourceError;
      return;
    }
    this.resourceRequest?.unsubscribe();
    this.resourceLoading = true;
    this.loading = true;
    this.resourceError = null;
    this.error = null;
    this.resourceRequest = this.resourceGraph.executeObjectQuery<NetworkingInventoryResource>(query, true)
      .pipe(
        map((resources) => ({
          resources,
          topologies: this.resourceGraph.buildNetworkTopologies(resources)
        })),
        takeUntil(this.destroy$)
      )
      .subscribe({
        next: ({ resources, topologies }) => {
          this.inventoryById.clear();
          for (const resource of resources) {
            const { category, topologyRole, ...details } = resource;
            this.inventoryById.set(resource.id.toLowerCase(), details);
          }
          for (const topology of topologies) {
            for (const subnet of topology.subnets) {
              this.inventoryById.set(subnet.resource.id.toLowerCase(), subnet.resource);
            }
            for (const peering of topology.peerings) {
              this.inventoryById.set(peering.resource.id.toLowerCase(), peering.resource);
            }
          }
          this.vnetGraphInventory = [...this.inventoryById.values()];
          this.resources = resources.filter((resource) => !!resource.category);
          this.topologies = topologies;
          if (this.selectedVnetGraph) {
            this.selectedVnetGraph = topologies.find(
              (topology) => topology.id.toLowerCase() === this.selectedVnetGraph?.id.toLowerCase()
            ) ?? null;
          }
          this.updateFilteredTopologies();
          this.resourceLoading = false;
          this.loading = false;
        },
        error: (error: unknown) => {
          console.error('Failed to load networking resources:', error);
          this.inventoryById.clear();
          this.resourceError = 'Networking resources could not be loaded. '
            + 'Check your subscription access and try again.';
          this.error = error instanceof Error ? error.message : this.resourceError;
          this.resourceLoading = false;
          this.loading = false;
        }
      });
  }

  public refresh(): void {
    this.loadResources();
    this.loadDnsResources();
  }

  /** Loads all DNS resource types in one Resource Graph request. */
  public loadDnsResources(): void {
    this.dnsLoading = true;
    this.dnsError = null;
    this.dnsResources = [];
    this.dnsResolverRelatedResources = [];
    this.dnsInventoryById.clear();
    const query = [
      'Resources',
      '| where type in~ (',
      "    'microsoft.network/privatednszones',",
      "    'microsoft.network/dnszones',",
      "    'microsoft.network/dnsresolvers',",
      "    'microsoft.network/dnsresolvers/inboundendpoints',",
      "    'microsoft.network/dnsresolvers/outboundendpoints',",
      "    'microsoft.network/dnsforwardingrulesets',",
      "    'microsoft.network/dnsforwardingrulesets/forwardingrules',",
      "    'microsoft.network/dnsforwardingrulesets/virtualnetworklinks'",
      ')',
      '| order by type asc, name asc'
    ].join('\n');
    this.resourceGraph.executeObjectQuery<DnsGraphResource>(query, true)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (resources) => {
          this.dnsResources = resources.flatMap((resource) => {
            const dnsGroup = this.dnsGroupForType(resource.type);
            return dnsGroup ? [{ ...resource, dnsGroup }] : [];
          });
          this.dnsResolverRelatedResources = resources.filter((resource) =>
            DNS_RESOLVER_RELATED_TYPES.has(resource.type.toLowerCase())
          );
          for (const resource of resources) {
            this.dnsInventoryById.set(resource.id.toLowerCase(), resource);
          }
          this.dnsLoading = false;
        },
        error: () => {
          this.dnsError = 'DNS resources could not be loaded. Check subscription access and try again.';
          this.dnsLoading = false;
        }
      });
  }

  /**
   * Assigns a display group to a public zone, private zone, or resolver resource.
   *
   * @param type ARM resource type.
   * @returns The DNS inventory group, or null for a resolver-related resource.
   */
  private dnsGroupForType(type: string): DnsGroup | null {
    switch (type.toLowerCase()) {
      case 'microsoft.network/dnszones':
        return 'Public DNS zones';
      case 'microsoft.network/privatednszones':
        return 'Private DNS zones';
      case 'microsoft.network/dnsresolvers':
        return 'DNS resolvers';
      default:
        return null;
    }
  }

  /** 
   * Cleans up subscriptions when the component is destroyed. 
   */
  public ngOnDestroy(): void {
    this.resourceRequest?.unsubscribe();
    this.resourceDetailsRequest?.unsubscribe();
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
   * Opens resource details from the inventory, querying Resource Graph only
   * for referenced resources not included in the networking query.
   * 
   * @param resourceId ARM resource ID; ignored when empty (unassigned NSG/route table).
   * @param event Optional click event; prevented to keep the card selection.
   */
  public openResourceDetails(
    resourceId: string | null | undefined,
    event?: Event
  ): void {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }

    if (!resourceId) {
      return;
    }

    this.resourceDetailsRequest?.unsubscribe();
    this.detailsError = null;
    const key = resourceId.toLowerCase();
    const cached = this.dnsInventoryById.get(key) ?? this.inventoryById.get(key);
    if (cached) {
      this.loadingDetails = false;
      this.panelService.openPanel(cached);
      return;
    }

    this.loadingDetails = true;
    this.resourceDetailsRequest = this.resourceGraph.getResourceDetails(resourceId)
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (details) => {
          if (details) {
            this.panelService.openPanel(details);
          } else {
            this.detailsError = 'Resource details are unavailable in the configured subscription or with your access.';
          }
          this.loadingDetails = false;
        },
        error: (err) => {
          console.error('Failed to fetch resource details:', err);
          this.detailsError = 'Resource details could not be loaded. Check your access and try again.';
          this.loadingDetails = false;
        }
      });
  }

  /**
   * Opens DNS record set details using the ARM response already loaded for its zone.
   *
   * @param selection Zone and record set to show in the resource pane.
   */
  public openDnsRecordDetails(selection: DnsRecordSelection): void {
    const { zone, record } = selection;
    const typeSegments = record.type.split('/').filter(Boolean);
    const recordType = typeSegments.at(-1) ?? record.type;
    const resourceType = record.type.includes('/')
      ? record.type
      : `${zone.type}/${recordType}`;
    const name = record.name === '@' ? zone.name : `${record.name}.${zone.name}`;
    const resource: AzureResourceDetail = {
      id: record.id ?? `${zone.id}/${recordType}/${record.name}`,
      name,
      type: resourceType,
      location: zone.location,
      resourceGroup: zone.resourceGroup,
      properties: record.properties
    };

    this.panelService.openPanel(resource);
  }

  /** Opens a resource details pane for an action emitted by the declarative list. */
  public handleResourceAction(action: PerspectiveCardAction, resourceId: string): void {
    if (action === 'details') {
      this.openResourceDetails(resourceId);
    }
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
   * Maps the subnets of a virtual network into selectable resources for the
   * subnet grid selection.
   * 
   * @param topology Virtual network topology.
   * @returns Selection entries for every subnet of the network.
   */
  public subnetSelectionResources(topology: NetworkTopology): SelectedAzureResource[] {
    return topology.subnets.map((subnet) => ({
      id: subnet.resource.id,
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

    this.filteredTopologies = this.topologies.flatMap((topology) => {
      const networkFields = [
        topology.name,
        topology.resourceGroup,
        topology.location,
        'virtual network',
        'Microsoft.Network/virtualNetworks',
        ...topology.addressPrefixes,
        ...topology.backendLoadBalancers.flatMap((loadBalancer) => [
          'load balancer loadbalancers',
          loadBalancer.name,
          loadBalancer.resourceGroup
        ]),
        ...topology.peerings.flatMap((peering) => [
          'peering',
          peering.name,
          peering.remoteVirtualNetworkName,
          peering.peeringState
        ])
      ];
      const subnets = topology.subnets.filter((subnet) =>
        matchesTextFilter(this.filterQuery, ...networkFields, ...this.subnetSearchFields(subnet))
      );

      return matchesTextFilter(this.filterQuery, ...networkFields) || subnets.length
        ? [{ ...topology, subnets }]
        : [];
    });
  }

  /**
   * Builds the searchable values for a subnet and its visible associations.
   *
   * @param subnet Subnet whose fields should be searched.
   * @returns Search terms for names, types, addresses, settings, and attached resource groups.
   */
  private subnetSearchFields(subnet: NetworkSubnet): Array<string | null | undefined> {
    return [
      'subnet',
      subnet.resource.type,
      subnet.name,
      ...subnet.addressPrefixes,
      subnet.networkSecurityGroupName,
      resourceGroupFromId(subnet.networkSecurityGroupId),
      subnet.networkSecurityGroupId ? 'network security group networksecuritygroups nsg' : null,
      subnet.routeTableName,
      resourceGroupFromId(subnet.routeTableId),
      subnet.routeTableId ? 'route table routetables' : null,
      subnet.natGateway?.name,
      resourceGroupFromId(subnet.natGateway?.id),
      subnet.natGateway ? 'nat gateway natgateways' : null,
      ...subnet.delegations,
      ...subnet.serviceEndpoints,
      ...subnet.privateEndpoints.flatMap((endpoint) => [
        'private endpoint privateendpoints',
        endpoint.name,
        endpoint.resourceGroup,
        ...endpoint.networkInterfaces.flatMap((nic) => [
          'network interface networkinterfaces nic',
          nic.name,
          nic.resourceGroup,
          nic.virtualMachine?.name,
          ...nic.privateIpAddresses
        ])
      ]),
      ...subnet.loadBalancers.flatMap((loadBalancer) => [
        'load balancer loadbalancers',
        loadBalancer.name,
        loadBalancer.resourceGroup,
        ...loadBalancer.frontends.flatMap((frontend) => [frontend.name, frontend.privateIpAddress])
      ]),
      ...subnet.gateways.flatMap((gateway) => [
        gateway.type,
        GATEWAY_TYPE_NAMES[gateway.type.toLowerCase()],
        gateway.name,
        gateway.resourceGroup
      ]),
      ...subnet.networkInterfaces.flatMap((networkInterface) => [
        'network interface networkinterfaces nic',
        networkInterface.name,
        networkInterface.resourceGroup,
        networkInterface.virtualMachine?.name,
        ...networkInterface.privateIpAddresses
      ])
    ];
  }
}
