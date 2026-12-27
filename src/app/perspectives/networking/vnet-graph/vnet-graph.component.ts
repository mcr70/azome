import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild
} from '@angular/core';
import { ResourceTypeIconComponent } from '@components/resource-card/resource-type-icon.component';
import { ResourceDetailsActionComponent } from '@components/resource-card/actions/resource-details-action.component';
import { AzureResourceDetail, NetworkTopology } from '@services/azure/resource-graph.service';
import {
  buildVnetGraph,
  buildVnetGraphLayout,
  VnetGraph,
  VnetGraphLayout,
  VnetGraphPrivateEndpointGroupPosition,
  VnetGraphNode
} from './vnet-graph.model';
import { VnetGraphRenderer } from './vnet-graph-renderer';

interface VnetGraphLegendEntry {
  label: string;
  type: string;
}

interface VnetGraphRelationshipDescription {
  id: string;
  description: string;
}

@Component({
  selector: 'app-vnet-graph',
  standalone: true,
  imports: [ResourceTypeIconComponent, ResourceDetailsActionComponent],
  templateUrl: './vnet-graph.component.html',
  styleUrl: './vnet-graph.component.scss'
})
export class VnetGraphComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input({ required: true }) public topology!: NetworkTopology;
  @Input() public inventory: AzureResourceDetail[] = [];
  @Input() public inventoryError: string | null = null;
  @Input() public modal = true;

  @Output() public resourceSelected = new EventEmitter<string>();
  @Output() public close = new EventEmitter<void>();

  @ViewChild('canvas') private canvasRef?: ElementRef<HTMLDivElement>;
  @ViewChild('canvasViewport') private canvasViewportRef?: ElementRef<HTMLDivElement>;
  @ViewChild('viewport') private viewportRef?: ElementRef<HTMLDivElement>;
  @ViewChild('closeButton') private closeButtonRef?: ElementRef<HTMLButtonElement>;

  public graph: VnetGraph = { rootId: '', nodes: [], edges: [] };
  public layout: VnetGraphLayout = {
    rootId: '',
    nodes: [],
    edges: [],
    width: 900,
    height: 360,
    busY: 180,
    busStartX: 240,
    busEndX: 800,
    lanes: [],
    hiddenNodeIds: [],
    privateEndpointGroups: []
  };
  public relationships: VnetGraphRelationshipDescription[] = [];
  public highlightedNodeIds = new Set<string>();
  public highlightedEdgeIds = new Set<string>();
  public expandedPrivateEndpointSubnetIds = new Set<string>();
  public viewportWidth = 0;
  public viewportHeight = 0;
  public readonly legend: VnetGraphLegendEntry[] = [
    { label: 'VNet', type: 'Microsoft.Network/virtualNetworks' },
    { label: 'Subnet', type: 'Microsoft.Network/virtualNetworks/subnets' },
    { label: 'NSG', type: 'Microsoft.Network/networkSecurityGroups' },
    { label: 'Route table', type: 'Microsoft.Network/routeTables' },
    { label: 'NAT Gateway', type: 'Microsoft.Network/natGateways' },
    { label: 'Private endpoint', type: 'Microsoft.Network/privateEndpoints' },
    { label: 'NIC', type: 'Microsoft.Network/networkInterfaces' },
    { label: 'VM reference', type: 'Microsoft.Compute/virtualMachines' },
    { label: 'Load balancer', type: 'Microsoft.Network/loadBalancers' },
    { label: 'Virtual network gateway', type: 'Microsoft.Network/virtualNetworkGateways' },
    { label: 'Application gateway', type: 'Microsoft.Network/applicationGateways' },
    { label: 'Azure Firewall', type: 'Microsoft.Network/azureFirewalls' },
    { label: 'Bastion', type: 'Microsoft.Network/bastionHosts' },
    { label: 'VNet peering', type: 'Microsoft.Network/virtualNetworks/virtualNetworkPeerings' }
  ];

  private readonly renderer = new VnetGraphRenderer();
  private viewportResizeObserver: ResizeObserver | null = null;
  private viewReady = false;
  private busCentered = false;

  /** Rebuilds the typed graph whenever the selected VNet or inventory changes. */
  public ngOnChanges(changes: SimpleChanges): void {
    if (changes['topology'] || changes['inventory']) {
      this.graph = buildVnetGraph(this.topology, this.inventory);
      this.expandedPrivateEndpointSubnetIds = new Set();
      this.rebuildLayout();
      this.relationships = describeRelationships(this.graph);
      this.clearHighlight();
      if (this.viewReady) {
        this.render();
      }
    }
  }

  /** Focuses the close control and creates the graph after its canvas is attached. */
  public ngAfterViewInit(): void {
    this.viewReady = true;
    this.closeButtonRef?.nativeElement.focus();
    this.observeViewportSize();
    this.render();
  }

  /** Destroys Cytoscape when the dialog is removed. */
  public ngOnDestroy(): void {
    this.viewportResizeObserver?.disconnect();
    this.renderer.destroy();
  }

  /** Synchronizes Cytoscape's pan with viewport scroll offsets. */
  public onViewportScroll(): void {
    const viewport = this.viewportRef?.nativeElement;
    if (viewport) {
      this.renderer.syncScroll(viewport.scrollLeft, viewport.scrollTop);
    }
  }

  /** Resizes the drawing surface after the scroll viewport changes dimensions. */
  public onViewportResize(): void {
    const viewport = this.viewportRef?.nativeElement;
    if (!viewport || !this.viewReady) {
      return;
    }
    this.updateViewportDimensions(viewport.clientWidth, viewport.clientHeight);
    this.renderer.syncViewport(
      this.viewportWidth,
      this.viewportHeight,
      viewport.scrollLeft,
      viewport.scrollTop
    );
  }

  /**
   * Routes Escape and focus traversal within the graph dialog.
   *
   * @param event Keyboard event from the dialog.
   */
  public onDialogKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close.emit();
      return;
    }
    if (!this.modal || event.key !== 'Tab') {
      return;
    }

    const dialog = event.currentTarget as HTMLElement;
    const controls = [...dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), [tabindex="0"], summary'
    )].filter((element) => !element.closest('details:not([open])') || element.matches('summary'));
    const first = controls[0];
    const last = controls.at(-1);
    if (!first || !last) {
      event.preventDefault();
      dialog.focus();
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /**
   * Highlights a resource and its immediate relationships without opening its details pane.
   *
   * @param node Graph resource node.
   */
  public activateNode(node: VnetGraphNode): void {
    this.highlightedNodeIds = new Set([
      node.id,
      ...this.graph.edges.flatMap((edge) => edge.source === node.id
        ? [edge.target]
        : edge.target === node.id ? [edge.source] : [])
    ]);
    this.highlightedEdgeIds = new Set(this.graph.edges
      .filter((edge) => edge.source === node.id || edge.target === node.id)
      .map((edge) => edge.id));
    this.renderer.highlightResource(node.id);
  }

  /**
   * Opens resource details from the dedicated info control on a graph card.
   *
   * @param resourceId ARM resource ID.
   */
  public openNodeDetails(resourceId: string): void {
    this.resourceSelected.emit(resourceId);
  }

  /**
   * Builds concise visible text for a node while retaining its full details in its accessible name.
   *
   * @param node Graph resource node.
   * @returns Brief address text for subnets or the resource summary for other nodes.
   */
  public visibleSummary(node: VnetGraphNode): string {
    if (node.kind !== 'subnet') {
      return node.summary;
    }

    return node.summary.split('\n').find((line) =>
      line && !line.startsWith('Delegations:') && !line.startsWith('Service endpoints:')
    ) ?? 'Address range not configured';
  }

  /**
   * Creates the full accessible name for a resource card.
   *
   * @param node Graph resource node.
   * @returns Resource name, type, and available summary.
   */
  public accessibleNodeName(node: VnetGraphNode): string {
    const state = node.unresolved ? 'Unresolved reference. ' : '';
    const subnetContext = node.kind === 'subnet' ? `Subnet of ${this.topology.name}. ` : '';
    return `${state}${subnetContext}${node.label}. ${node.resourceType}. ${node.summary}`;
  }

  /**
   * Highlights a relationship selected from the keyboard-accessible relationship list.
   *
   * @param edgeId Stable graph edge ID.
   */
  public activateRelationship(edgeId: string): void {
    const edge = this.graph.edges.find((candidate) => candidate.id === edgeId);
    if (!edge) {
      return;
    }
    const changed = this.expandGroupsContaining([edge.source, edge.target]);
    if (changed) {
      const previousBusY = this.layout.busY;
      this.rebuildLayout();
      this.renderPreservingViewport(this.layout.busY - previousBusY);
    }
    this.highlightedEdgeIds = edge ? new Set([edge.id]) : new Set();
    this.highlightedNodeIds = edge ? new Set([edge.source, edge.target]) : new Set();
    this.renderer.highlightRelationship(edgeId);
  }

  /**
   * Expands or collapses a subnet's private endpoint group.
   *
   * @param subnetId Stable graph ID for the subnet that owns the group.
   */
  public togglePrivateEndpointGroup(subnetId: string): void {
    const previousBusY = this.layout.busY;
    if (this.expandedPrivateEndpointSubnetIds.has(subnetId)) {
      this.expandedPrivateEndpointSubnetIds.delete(subnetId);
    } else {
      this.expandedPrivateEndpointSubnetIds.add(subnetId);
    }
    this.clearHighlight();
    this.rebuildLayout();
    this.renderPreservingViewport(this.layout.busY - previousBusY);
  }

  /**
   * Checks whether a collapsed or expanded endpoint group touches the current selection.
   *
   * @param group View-only endpoint group position.
   * @returns True when one group member is highlighted.
   */
  public groupContainsHighlightedNode(group: VnetGraphPrivateEndpointGroupPosition): boolean {
    return group.memberNodeIds.some((nodeId) => this.highlightedNodeIds.has(nodeId));
  }

  /**
   * Checks whether an endpoint group should be dimmed by the current selection.
   *
   * @param group View-only endpoint group position.
   * @returns True when the group and its subnet are outside the selection.
   */
  public groupIsDimmed(group: VnetGraphPrivateEndpointGroupPosition): boolean {
    return this.highlightedNodeIds.size > 0
      && !this.groupContainsHighlightedNode(group)
      && !this.highlightedNodeIds.has(group.subnetId);
  }

  /**
   * Selects the VNet-to-subnet relationship represented by a bus branch.
   *
   * @param subnetId Stable graph ID for the subnet.
   */
  public activateSubnetRelationship(subnetId: string): void {
    const edgeId = this.subnetRelationshipId(subnetId);
    if (edgeId) {
      this.activateRelationship(edgeId);
    }
  }

  /**
   * Finds the contains edge drawn as a subnet bus branch.
   *
   * @param subnetId Stable graph ID for the subnet.
   * @returns Stable relationship ID, or an empty string when no edge exists.
   */
  public subnetRelationshipId(subnetId: string): string {
    return this.graph.edges.find((edge) => edge.source === this.graph.rootId
      && edge.target === subnetId
      && edge.kind === 'contains')?.id ?? '';
  }

  /**
   * Returns a subnet label for the accessible bus branch name.
   *
   * @param subnetId Stable graph ID for the subnet.
   * @returns Subnet name or a generic fallback.
   */
  public subnetLabel(subnetId: string): string {
    return this.graph.nodes.find((node) => node.id === subnetId)?.label ?? 'network';
  }

  /** Returns focus to the graph dialog after a shared details panel closes. */
  public focusDialog(): void {
    this.closeButtonRef?.nativeElement.focus();
  }

  private render(): void {
    const container = this.canvasRef?.nativeElement;
    const viewport = this.viewportRef?.nativeElement;
    if (!container || !viewport) {
      return;
    }
    this.updateViewportDimensions(viewport.clientWidth, viewport.clientHeight);
    container.style.width = `${this.viewportWidth}px`;
    container.style.height = `${this.viewportHeight}px`;
    this.renderer.render(
      container,
      this.layout,
      this.viewportWidth,
      this.viewportHeight,
      viewport.scrollLeft,
      viewport.scrollTop,
      (edgeId) => this.activateRelationship(edgeId),
      () => this.clearHighlight()
    );
    if (!this.busCentered) {
      this.busCentered = true;
      queueMicrotask(() => {
        const viewport = this.viewportRef?.nativeElement;
        if (viewport) {
          viewport.scrollTop = Math.max(0, this.layout.busY - viewport.clientHeight / 2);
          this.renderer.syncScroll(viewport.scrollLeft, viewport.scrollTop);
        }
      });
    }
  }

  /** Rebuilds the Cytoscape layer while restoring the user's current scroll position. */
  private renderPreservingViewport(scrollTopAdjustment: number): void {
    const viewport = this.viewportRef?.nativeElement;
    const scrollLeft = viewport?.scrollLeft ?? 0;
    const scrollTop = viewport?.scrollTop ?? 0;
    this.render();
    if (!viewport) {
      return;
    }
    requestAnimationFrame(() => {
      viewport.scrollLeft = scrollLeft;
      viewport.scrollTop = Math.max(0, scrollTop + scrollTopAdjustment);
      this.renderer.syncScroll(viewport.scrollLeft, viewport.scrollTop);
    });
  }

  /** Rebuilds view positions using the current private endpoint group state. */
  private rebuildLayout(): void {
    const privateEndpointNodeIds = new Set(this.graph.nodes
      .filter((node) => node.resourceType.toLowerCase() === 'microsoft.network/privateendpoints')
      .map((node) => node.id));
    const endpointCountBySubnet = new Map<string, number>();
    for (const edge of this.graph.edges) {
      if (edge.kind === 'associated-with' && privateEndpointNodeIds.has(edge.target)) {
        endpointCountBySubnet.set(edge.source, (endpointCountBySubnet.get(edge.source) ?? 0) + 1);
      }
    }
    const collapsedSubnetIds = new Set([...endpointCountBySubnet]
      .filter(([subnetId, count]) => count > 1
        && !this.expandedPrivateEndpointSubnetIds.has(subnetId))
      .map(([subnetId]) => subnetId));
    this.layout = buildVnetGraphLayout(this.graph, collapsedSubnetIds);
  }

  /** Expands collapsed groups that contain either endpoint of a selected relationship. */
  private expandGroupsContaining(nodeIds: readonly string[]): boolean {
    let changed = false;
    for (const group of this.layout.privateEndpointGroups) {
      if (group.collapsed && nodeIds.some((nodeId) => group.memberNodeIds.includes(nodeId))) {
        this.expandedPrivateEndpointSubnetIds.add(group.subnetId);
        changed = true;
      }
    }
    return changed;
  }

  /** Observes viewport size changes and updates the canvas drawing surface. */
  private observeViewportSize(): void {
    const viewport = this.viewportRef?.nativeElement;
    if (!viewport || typeof ResizeObserver === 'undefined') {
      return;
    }
    this.viewportResizeObserver = new ResizeObserver((entries) => {
      if (entries.length > 0) {
        this.onViewportResize();
      }
    });
    this.viewportResizeObserver.observe(viewport);
  }

  /** Applies bounded viewport dimensions to both the overlay and renderer. */
  private updateViewportDimensions(width: number, height: number): void {
    this.viewportWidth = Math.max(1, Math.floor(width));
    this.viewportHeight = Math.max(1, Math.floor(height));
    const canvasViewport = this.canvasViewportRef?.nativeElement;
    if (canvasViewport) {
      canvasViewport.style.width = `${this.viewportWidth}px`;
      canvasViewport.style.height = `${this.viewportHeight}px`;
      canvasViewport.style.marginBottom = `${-this.viewportHeight}px`;
    }
  }

  /** Clears card and edge highlighting. */
  private clearHighlight(): void {
    this.highlightedNodeIds = new Set();
    this.highlightedEdgeIds = new Set();
    this.renderer.clearHighlight();
  }
}

function relationshipLabel(kind: string): string {
  const labels: Record<string, string> = {
    contains: 'contains',
    'associated-with': 'is associated with',
    'peers-with': 'peers with',
    'backend-association': 'has a backend association with',
    'attached-to': 'references VM'
  };
  return labels[kind] ?? kind;
}

function describeRelationships(graph: VnetGraph): VnetGraphRelationshipDescription[] {
  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  return graph.edges.filter((edge) => !(edge.source === graph.rootId
    && edge.kind === 'contains'
    && nodesById.get(edge.target)?.kind === 'subnet')).map((edge) => {
    const source = nodesById.get(edge.source);
    const target = nodesById.get(edge.target);
    return {
      id: edge.id,
      description: source && target
        ? `${source.label} ${relationshipLabel(edge.kind)} ${target.label}`
        : 'Relationship with unresolved endpoint'
    };
  });
}
