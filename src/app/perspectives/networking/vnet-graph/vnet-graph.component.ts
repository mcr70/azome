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
  buildMultiVnetGraph,
  buildVnetGraphLayout,
  normalizeResourceId,
  VnetGraph,
  VnetGraphLayout,
  VnetGraphNode,
  VnetGraphNodeKind,
  VnetGraphPrivateEndpointGroupPosition,
  VnetGraphPrivateEndpointItem,
  vnetGraphKindIconType,
  vnetGraphKindLegendLabel
} from './vnet-graph.model';
import { VnetGraphRenderer } from './vnet-graph-renderer';
import {
  VnetGraphLegendEntry,
  VnetGraphToolbarComponent
} from './vnet-graph-toolbar.component';
import { VnetGraphEndpointGroupComponent } from './vnet-graph-endpoint-group.component';

interface VnetGraphRelationshipDescription {
  id: string;
  description: string;
  hiddenByFilter: boolean;
  clusterName?: string;
}

const ZOOM_STEPS: readonly number[] = [0.4, 0.5, 0.6, 0.75, 0.85, 1, 1.25, 1.5, 2];

@Component({
  selector: 'app-vnet-graph',
  standalone: true,
  imports: [
    ResourceTypeIconComponent,
    ResourceDetailsActionComponent,
    VnetGraphToolbarComponent,
    VnetGraphEndpointGroupComponent
  ],
  templateUrl: './vnet-graph.component.html',
  styleUrl: './vnet-graph.component.scss'
})
export class VnetGraphComponent implements AfterViewInit, OnChanges, OnDestroy {
  @Input() public topologies: NetworkTopology[] = [];
  @Input() public topology?: NetworkTopology;
  @Input() public inventory: AzureResourceDetail[] = [];
  @Input() public inventoryError: string | null = null;
  @Input() public scopeLabel = '';
  @Input() public scopeNote: string | null = null;
  @Input() public backLabel = 'Back';
  @Input() public showBackAction = true;
  @Input() public showUseSelectedAction = false;
  @Input() public selectedVnetCount = 0;
  @Input() public showAllVnetsAction = false;
  @Input() public totalVnetCount = 0;

  @Output() public resourceSelected = new EventEmitter<string>();
  @Output() public back = new EventEmitter<void>();
  @Output() public useSelectedVnets = new EventEmitter<void>();
  @Output() public showAllVnets = new EventEmitter<void>();

  @ViewChild('canvas') private canvasRef?: ElementRef<HTMLDivElement>;
  @ViewChild('canvasViewport') private canvasViewportRef?: ElementRef<HTMLDivElement>;
  @ViewChild('viewport') private viewportRef?: ElementRef<HTMLDivElement>;
  @ViewChild('backButton') private backButtonRef?: ElementRef<HTMLButtonElement>;

  public graph: VnetGraph = {
    rootId: '',
    rootIds: [],
    clusters: [],
    nodes: [],
    edges: [],
    uniqueResourceCount: 0,
    presentKinds: []
  };
  public layout: VnetGraphLayout = {
    rootId: '',
    clusters: [],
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
  public legend: VnetGraphLegendEntry[] = [];
  public relationships: VnetGraphRelationshipDescription[] = [];
  public hiddenKinds = new Set<VnetGraphNodeKind>();
  public highlightedNodeIds = new Set<string>();
  public sharedPeerNodeIds = new Set<string>();
  public highlightedEdgeIds = new Set<string>();
  public highlightedGroupIds = new Set<string>();
  public highlightedEndpointNodeId: string | null = null;
  public expandedPrivateEndpointSubnetIds = new Set<string>();
  public viewportWidth = 0;
  public viewportHeight = 0;
  public zoom = 1;
  public readonly zoomSteps = ZOOM_STEPS;

  private readonly renderer = new VnetGraphRenderer();
  private viewportResizeObserver: ResizeObserver | null = null;
  private viewReady = false;
  private initialScrollApplied = false;
  private groupedMemberIds = new Set<string>();
  private layoutHiddenNodeIds = new Set<string>();
  private nodesById = new Map<string, VnetGraphNode>();

  /** Rebuilds the typed graph whenever the active topologies or inventory change. */
  public ngOnChanges(changes: SimpleChanges): void {
    if (changes['topologies'] || changes['topology'] || changes['inventory']) {
      this.rebuildGraphState();
      if (this.viewReady) {
        this.render();
      }
    }
  }

  /** Initializes viewport tracking and renders the graph once DOM refs are ready. */
  public ngAfterViewInit(): void {
    this.viewReady = true;
    this.observeViewportSize();
    this.render();
  }

  /** Destroys Cytoscape and disconnects resize observers on teardown. */
  public ngOnDestroy(): void {
    this.viewportResizeObserver?.disconnect();
    this.renderer.destroy();
  }

  /** Returns the effective list of topologies supplied via either input. */
  public get effectiveTopologies(): NetworkTopology[] {
    if (this.topologies.length > 0) {
      return this.topologies;
    }
    return this.topology ? [this.topology] : [];
  }

  /** Heading text describing the active graph scope. */
  public get displayTitle(): string {
    if (this.scopeLabel.trim()) {
      return this.scopeLabel;
    }
    const list = this.effectiveTopologies;
    if (list.length === 1) {
      return list[0].name;
    }
    if (list.length > 1) {
      return `${list.length} VNets`;
    }
    return 'VNet graph';
  }

  /** Returns the formatted zoom percentage for display. */
  public get zoomPercent(): number {
    return Math.round(this.zoom * 100);
  }

  /** Whether the user can zoom further out. */
  public get canZoomOut(): boolean {
    return this.zoom > ZOOM_STEPS[0] + 0.001;
  }

  /** Whether the user can zoom further in. */
  public get canZoomIn(): boolean {
    return this.zoom < ZOOM_STEPS[ZOOM_STEPS.length - 1] - 0.001;
  }

  /** Synchronizes Cytoscape's pan with viewport scroll offsets. */
  public onViewportScroll(): void {
    const viewport = this.viewportRef?.nativeElement;
    if (viewport) {
      this.renderer.syncScroll(viewport.scrollLeft, viewport.scrollTop);
    }
  }

  /** Resizes the bounded drawing surface after the viewport changes dimensions. */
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
      viewport.scrollTop,
      this.zoom
    );
  }

  /** Steps to the next smaller zoom level while keeping the viewport center anchored. */
  public zoomOut(): void {
    const next = [...ZOOM_STEPS].reverse().find((step) => step < this.zoom - 0.001);
    if (next !== undefined) {
      this.applyZoom(next);
    }
  }

  /** Steps to the next larger zoom level while keeping the viewport center anchored. */
  public zoomIn(): void {
    const next = ZOOM_STEPS.find((step) => step > this.zoom + 0.001);
    if (next !== undefined) {
      this.applyZoom(next);
    }
  }

  /** Resets zoom to 100% and aligns the top of the first VNet bus in view. */
  public resetZoom(): void {
    this.applyZoom(1);
  }

  /** Fits the entire graph layout inside the visible viewport within zoom bounds. */
  public fitToView(): void {
    const viewport = this.viewportRef?.nativeElement;
    if (!viewport || this.layout.width <= 0 || this.layout.height <= 0) {
      return;
    }
    const widthRatio = viewport.clientWidth / this.layout.width;
    const heightRatio = viewport.clientHeight / this.layout.height;
    const rawScale = Math.min(widthRatio, heightRatio, 1);
    const clamped = Math.max(ZOOM_STEPS[0], Math.min(ZOOM_STEPS[ZOOM_STEPS.length - 1], rawScale));
    const rounded = Math.round(clamped * 100) / 100;
    this.zoom = rounded;
    this.renderer.syncTransform(this.zoom, 0, 0);
    queueMicrotask(() => {
      const currentViewport = this.viewportRef?.nativeElement;
      if (currentViewport) {
        currentViewport.scrollLeft = 0;
        currentViewport.scrollTop = 0;
        this.renderer.syncTransform(this.zoom, 0, 0);
      }
    });
  }

  /**
   * Toggles visibility of one resource kind in the legend without mutating graph data.
   *
   * @param kind Resource kind to toggle.
   */
  public toggleKindFilter(kind: VnetGraphNodeKind): void {
    if (this.hiddenKinds.has(kind)) {
      this.hiddenKinds.delete(kind);
    } else {
      this.hiddenKinds.add(kind);
    }
    this.syncFilterState();
  }

  /**
   * Checks whether a resource kind is currently hidden by the legend toggle.
   *
   * @param kind Resource kind to check.
   * @returns True when the kind is hidden.
   */
  public isKindHidden(kind: VnetGraphNodeKind): boolean {
    return this.hiddenKinds.has(kind);
  }

  /**
   * Checks whether a rendered graph card is hidden by layout grouping or legend filter.
   *
   * @param node Graph resource node.
   * @returns True when the node card should not be rendered.
   */
  public isNodeHidden(node: VnetGraphNode): boolean {
    return this.layoutHiddenNodeIds.has(node.id) || this.hiddenKinds.has(node.kind);
  }

  /**
   * Checks whether a private endpoint group card is hidden because its kind or subnet is hidden.
   *
   * @param group Private endpoint group position.
   * @returns True when the group card should be hidden.
   */
  public isGroupHidden(group: VnetGraphPrivateEndpointGroupPosition): boolean {
    const subnetNode = this.nodesById.get(group.subnetId);
    return this.hiddenKinds.has('privateEndpoint')
      || (subnetNode ? this.hiddenKinds.has(subnetNode.kind) : false);
  }

  /**
   * Checks whether a subnet bus branch should be hidden by the legend filter.
   *
   * @param cluster Cluster containing the subnet.
   * @param subnetId Subnet node ID.
   * @returns True when either the VNet or subnet kind is hidden.
   */
  public isBranchHidden(clusterVnetNodeId: string, subnetId: string): boolean {
    const vnetNode = this.nodesById.get(clusterVnetNodeId);
    const subnetNode = this.nodesById.get(subnetId);
    return (vnetNode ? this.hiddenKinds.has(vnetNode.kind) : false)
      || (subnetNode ? this.hiddenKinds.has(subnetNode.kind) : false);
  }

  /**
   * Highlights a resource, its local neighbors, and peer occurrences of the same shared Azure resource.
   *
   * @param node Graph resource occurrence node.
   */
  public activateNode(node: VnetGraphNode): void {
    const peerNodeIds = this.peerOccurrenceIds(node.id, node.resourceId);
    const neighborIds = this.graph.edges.flatMap((edge) => {
      if (this.groupedMemberIds.has(edge.source) || this.groupedMemberIds.has(edge.target)) {
        return [];
      }
      if (edge.source === node.id) {
        return [edge.target];
      }
      if (edge.target === node.id) {
        return [edge.source];
      }
      return [];
    });
    const visibleNeighbors = neighborIds.filter((id) => !this.isNodeHiddenById(id));
    this.highlightedGroupIds = new Set();
    this.highlightedEndpointNodeId = null;
    this.highlightedNodeIds = new Set([node.id, ...visibleNeighbors]);
    this.sharedPeerNodeIds = new Set(peerNodeIds.filter((id) => !this.isNodeHiddenById(id)));
    this.highlightedEdgeIds = new Set(this.graph.edges
      .filter((edge) => (edge.source === node.id || edge.target === node.id)
        && !this.groupedMemberIds.has(edge.source)
        && !this.groupedMemberIds.has(edge.target)
        && !this.isNodeHiddenById(edge.source)
        && !this.isNodeHiddenById(edge.target))
      .map((edge) => edge.id));

    // If this subnet owns a PE group, highlight its connector and group card too.
    for (const group of this.layout.privateEndpointGroups) {
      if (group.subnetId === node.id && !this.isGroupHidden(group)) {
        this.highlightedGroupIds.add(group.id);
        this.highlightedEdgeIds.add(group.edgeId);
      }
    }

    this.renderer.highlightResource(node.id, [...this.sharedPeerNodeIds]);
  }

  /**
   * Highlights the subnet and endpoint group represented by a group connector.
   *
   * @param groupId Stable PE group ID.
   */
  public activatePrivateEndpointGroupConnector(groupId: string): void {
    const group = this.layout.privateEndpointGroups.find((candidate) => candidate.id === groupId);
    if (!group || this.isGroupHidden(group)) {
      return;
    }
    this.highlightedEndpointNodeId = null;
    this.sharedPeerNodeIds = new Set();
    this.highlightedNodeIds = new Set([group.subnetId]);
    this.highlightedGroupIds = new Set([group.id]);
    this.highlightedEdgeIds = new Set([group.edgeId]);
    this.renderer.highlightRelationship(group.edgeId);
  }

  /**
   * Highlights one specific private endpoint row inside a group card.
   *
   * @param group Parent PE group.
   * @param item Selected endpoint item inside the group.
   */
  public activatePrivateEndpointRow(
    group: VnetGraphPrivateEndpointGroupPosition,
    item: VnetGraphPrivateEndpointItem
  ): void {
    this.ensureKindsVisibleForNodes([group.subnetId, item.nodeId]);
    this.highlightedEndpointNodeId = item.nodeId;
    this.sharedPeerNodeIds = new Set();
    this.highlightedNodeIds = new Set([group.subnetId, item.nodeId]);
    this.highlightedGroupIds = new Set([group.id]);
    this.highlightedEdgeIds = new Set([group.edgeId]);
    this.renderer.highlightRelationship(group.edgeId);
  }

  /**
   * Opens resource details from the dedicated info control on a card or endpoint row.
   *
   * @param resourceId ARM resource ID.
   */
  public openNodeDetails(resourceId: string): void {
    this.resourceSelected.emit(resourceId);
  }

  /**
   * Builds concise visible text for a node while keeping full details in its accessible name.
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
   * @returns Resource name, type, sharing context, and summary.
   */
  public accessibleNodeName(node: VnetGraphNode): string {
    const state = node.unresolved ? 'Unresolved reference. ' : '';
    const cluster = this.graph.clusters.find((candidate) => candidate.id === node.clusterId);
    const subnetContext = node.kind === 'subnet' && cluster ? `Subnet of ${cluster.name}. ` : '';
    const sharedContext = (node.sharedVnetCount ?? 0) > 1
      ? `Shared across ${node.sharedVnetCount} VNets`
        + `${node.sharedVnetNames?.length ? ` (also in ${node.sharedVnetNames.join(', ')})` : ''}. `
      : '';
    return `${state}${subnetContext}${sharedContext}${node.label}. ${node.resourceType}. ${node.summary}`;
  }

  /**
   * Creates the tooltip text describing where else a shared resource appears.
   *
   * @param node Graph resource node.
   * @returns Tooltip text listing the other VNets using this resource.
   */
  public sharedBadgeTitle(node: VnetGraphNode): string {
    const others = node.sharedVnetNames ?? [];
    if (others.length === 0) {
      return `Shared across ${node.sharedVnetCount ?? 2} VNets in this graph.`;
    }
    return `Same Azure resource also used in ${others.join(', ')}.`;
  }

  /**
   * Highlights a relationship selected from the graph canvas or keyboard-accessible list.
   * Restores legend-hidden kinds and expands/scrolls PE group rows when needed.
   *
   * @param edgeId Stable graph edge ID.
   */
  public activateRelationship(edgeId: string): void {
    const edge = this.graph.edges.find((candidate) => candidate.id === edgeId);
    if (!edge) {
      return;
    }

    const restored = this.ensureKindsVisibleForNodes([edge.source, edge.target]);
    if (restored) {
      this.syncFilterState();
    }

    const groupMatch = this.findGroupContainingNodes([edge.source, edge.target]);
    if (groupMatch) {
      this.expandedPrivateEndpointSubnetIds.add(groupMatch.group.subnetId);
      const targetEndpointId = groupMatch.endpointNodeId;
      this.highlightedEndpointNodeId = targetEndpointId;
      this.sharedPeerNodeIds = new Set();
      this.highlightedNodeIds = new Set([groupMatch.group.subnetId, ...(targetEndpointId ? [targetEndpointId] : [])]);
      this.highlightedGroupIds = new Set([groupMatch.group.id]);
      this.highlightedEdgeIds = new Set([groupMatch.group.edgeId]);
      this.renderer.highlightRelationship(groupMatch.group.edgeId);
      if (targetEndpointId) {
        this.scrollEndpointRowIntoView(targetEndpointId);
      }
      return;
    }

    this.highlightedEndpointNodeId = null;
    this.highlightedGroupIds = new Set();
    this.sharedPeerNodeIds = new Set();
    this.highlightedEdgeIds = new Set([edge.id]);
    this.highlightedNodeIds = new Set([edge.source, edge.target]);
    this.renderer.highlightRelationship(edge.id);
  }

  /**
   * Expands or collapses a subnet's private endpoint group without moving any cluster.
   *
   * @param subnetId Stable graph node ID for the subnet owning the group.
   */
  public togglePrivateEndpointGroup(subnetId: string): void {
    if (this.expandedPrivateEndpointSubnetIds.has(subnetId)) {
      this.expandedPrivateEndpointSubnetIds.delete(subnetId);
    } else {
      this.expandedPrivateEndpointSubnetIds.add(subnetId);
    }
  }

  /**
   * Checks whether a PE group is currently expanded.
   *
   * @param group Private endpoint group position.
   * @returns True when the group rows are shown.
   */
  public isGroupExpanded(group: VnetGraphPrivateEndpointGroupPosition): boolean {
    return this.expandedPrivateEndpointSubnetIds.has(group.subnetId);
  }

  /**
   * Checks whether a PE group card should be highlighted.
   *
   * @param group View-only endpoint group position.
   * @returns True when the group or one of its rows is highlighted.
   */
  public groupContainsHighlightedNode(group: VnetGraphPrivateEndpointGroupPosition): boolean {
    return this.highlightedGroupIds.has(group.id)
      || group.memberNodeIds.some((nodeId) => this.highlightedNodeIds.has(nodeId));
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
    const rootIds = new Set(this.graph.rootIds);
    return this.graph.edges.find((edge) => rootIds.has(edge.source)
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
    return this.nodesById.get(subnetId)?.label ?? 'network';
  }

  /**
   * Returns whether any highlight selection is active.
   *
   * @returns True when nodes or edges are highlighted.
   */
  public get hasSelection(): boolean {
    return this.highlightedNodeIds.size > 0 || this.highlightedEdgeIds.size > 0;
  }

  /** Restores focus to the back action after a side panel closes. */
  public focusBackButton(): void {
    this.backButtonRef?.nativeElement.focus();
  }

  /** Clears card, group, shared-peer, and edge highlights. */
  public clearHighlight(): void {
    this.highlightedNodeIds = new Set();
    this.sharedPeerNodeIds = new Set();
    this.highlightedEdgeIds = new Set();
    this.highlightedGroupIds = new Set();
    this.highlightedEndpointNodeId = null;
    this.renderer.clearHighlight();
  }

  private rebuildGraphState(): void {
    this.graph = buildMultiVnetGraph(this.effectiveTopologies, this.inventory);
    this.nodesById = new Map(this.graph.nodes.map((node) => [node.id, node]));
    this.expandedPrivateEndpointSubnetIds = new Set();
    this.hiddenKinds = new Set([...this.hiddenKinds].filter((kind) =>
      this.graph.presentKinds.includes(kind)
    ));
    this.layout = buildVnetGraphLayout(this.graph, new Set());
    this.layoutHiddenNodeIds = new Set(this.layout.hiddenNodeIds);
    this.groupedMemberIds = new Set(this.layout.privateEndpointGroups.flatMap((group) => group.memberNodeIds));
    this.legend = this.buildLegend();
    this.relationships = this.buildRelationshipDescriptions();
    this.initialScrollApplied = false;
    this.clearHighlight();
  }

  private buildLegend(): VnetGraphLegendEntry[] {
    const countsByKind = new Map<VnetGraphNodeKind, Set<string>>();
    for (const node of this.graph.nodes) {
      const normalized = normalizeResourceId(node.resourceId);
      const set = countsByKind.get(node.kind) ?? new Set<string>();
      set.add(normalized);
      countsByKind.set(node.kind, set);
    }
    return this.graph.presentKinds.map((kind) => ({
      kind,
      label: vnetGraphKindLegendLabel(kind),
      type: vnetGraphKindIconType(kind),
      count: countsByKind.get(kind)?.size ?? 0
    }));
  }

  private buildRelationshipDescriptions(): VnetGraphRelationshipDescription[] {
    const rootIds = new Set(this.graph.rootIds);
    const clusterNameById = new Map(this.graph.clusters.map((cluster) => [cluster.id, cluster.name]));
    const isMultiVnet = this.graph.clusters.length > 1;
    return this.graph.edges
      .filter((edge) => !(rootIds.has(edge.source)
        && edge.kind === 'contains'
        && this.nodesById.get(edge.target)?.kind === 'subnet'))
      .map((edge) => {
        const source = this.nodesById.get(edge.source);
        const target = this.nodesById.get(edge.target);
        const hiddenByFilter = this.isNodeHiddenById(edge.source) || this.isNodeHiddenById(edge.target);
        const clusterName = isMultiVnet && source?.clusterId
          ? clusterNameById.get(source.clusterId)
          : undefined;
        const prefix = clusterName && edge.kind !== 'peers-with' ? `[${clusterName}] ` : '';
        return {
          id: edge.id,
          hiddenByFilter,
          clusterName,
          description: source && target
            ? `${prefix}${source.label} ${relationshipLabel(edge.kind)} ${target.label}`
            : 'Relationship with unresolved endpoint'
        };
      });
  }

  private computeRendererHiddenIds(): Set<string> {
    const hidden = new Set<string>();
    for (const node of this.graph.nodes) {
      if (this.hiddenKinds.has(node.kind)) {
        hidden.add(node.id);
      }
    }
    for (const group of this.layout.privateEndpointGroups) {
      if (this.isGroupHidden(group)) {
        hidden.add(group.id);
      }
    }
    return hidden;
  }

  private syncFilterState(): void {
    this.relationships = this.buildRelationshipDescriptions();
    this.renderer.applyVisibility(this.computeRendererHiddenIds());
    if (this.hasSelection) {
      this.clearHighlight();
    }
  }

  private ensureKindsVisibleForNodes(nodeIds: readonly string[]): boolean {
    let changed = false;
    for (const id of nodeIds) {
      const node = this.nodesById.get(id);
      if (node && this.hiddenKinds.has(node.kind)) {
        this.hiddenKinds.delete(node.kind);
        changed = true;
      }
    }
    return changed;
  }

  private isNodeHiddenById(nodeId: string): boolean {
    const node = this.nodesById.get(nodeId);
    return node ? this.hiddenKinds.has(node.kind) : false;
  }

  private peerOccurrenceIds(nodeId: string, resourceId: string): string[] {
    const normalized = normalizeResourceId(resourceId);
    return this.graph.nodes
      .filter((candidate) => candidate.id !== nodeId
        && normalizeResourceId(candidate.resourceId) === normalized)
      .map((candidate) => candidate.id);
  }

  private findGroupContainingNodes(
    nodeIds: readonly string[]
  ): { group: VnetGraphPrivateEndpointGroupPosition; endpointNodeId: string | null } | null {
    for (const group of this.layout.privateEndpointGroups) {
      const matchedEndpoint = group.endpoints.find((item) => nodeIds.includes(item.nodeId));
      if (matchedEndpoint) {
        return { group, endpointNodeId: matchedEndpoint.nodeId };
      }
      if (nodeIds.some((id) => group.memberNodeIds.includes(id))) {
        return { group, endpointNodeId: null };
      }
    }
    return null;
  }

  private scrollEndpointRowIntoView(endpointNodeId: string): void {
    queueMicrotask(() => {
      const escaped = typeof CSS !== 'undefined' && CSS.escape
        ? CSS.escape(endpointNodeId)
        : endpointNodeId;
      const row = this.viewportRef?.nativeElement.querySelector<HTMLElement>(
        `[data-endpoint-node-id="${escaped}"]`
      );
      row?.scrollIntoView({ block: 'nearest' });
    });
  }

  private applyZoom(nextZoom: number): void {
    const viewport = this.viewportRef?.nativeElement;
    if (!viewport) {
      this.zoom = nextZoom;
      return;
    }
    const previousZoom = this.zoom;
    const centerSceneX = (viewport.scrollLeft + viewport.clientWidth / 2) / previousZoom;
    const centerSceneY = (viewport.scrollTop + viewport.clientHeight / 2) / previousZoom;
    this.zoom = nextZoom;
    const nextScrollLeft = Math.max(0, centerSceneX * nextZoom - viewport.clientWidth / 2);
    const nextScrollTop = Math.max(0, centerSceneY * nextZoom - viewport.clientHeight / 2);
    this.renderer.syncTransform(this.zoom, nextScrollLeft, nextScrollTop);
    queueMicrotask(() => {
      const currentViewport = this.viewportRef?.nativeElement;
      if (currentViewport) {
        currentViewport.scrollLeft = nextScrollLeft;
        currentViewport.scrollTop = nextScrollTop;
        this.renderer.syncTransform(this.zoom, currentViewport.scrollLeft, currentViewport.scrollTop);
      }
    });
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
      this.zoom,
      this.computeRendererHiddenIds(),
      (edgeId, isGroupConnector, groupId) => {
        if (isGroupConnector && groupId) {
          this.activatePrivateEndpointGroupConnector(groupId);
        } else {
          this.activateRelationship(edgeId);
        }
      },
      () => this.clearHighlight()
    );

    if (!this.initialScrollApplied && this.layout.clusters.length > 0) {
      this.initialScrollApplied = true;
      queueMicrotask(() => {
        const currentViewport = this.viewportRef?.nativeElement;
        if (currentViewport) {
          const targetTop = Math.max(0, this.layout.busY * this.zoom - currentViewport.clientHeight / 2);
          currentViewport.scrollTop = targetTop;
          this.renderer.syncTransform(this.zoom, currentViewport.scrollLeft, currentViewport.scrollTop);
        }
      });
    }
  }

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
