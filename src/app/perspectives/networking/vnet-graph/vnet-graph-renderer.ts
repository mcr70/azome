import cytoscape, { Core, ElementDefinition } from 'cytoscape';
import { VnetGraphLayout } from './vnet-graph.model';

/** Callback invoked when a Cytoscape edge is tapped. */
export type VnetGraphEdgeTapHandler = (
  edgeId: string,
  isGroupConnector: boolean,
  groupId: string | null
) => void;

/** Owns Cytoscape setup, viewport synchronization, and teardown for the VNet graph. */
export class VnetGraphRenderer {
  private cy: Core | null = null;
  private currentZoom = 1;

  /**
   * Renders association lines between the supplied positioned resources and PE groups.
   *
   * @param container DOM element used as the Cytoscape canvas.
   * @param graph Positioned nodes, cluster metadata, PE groups, and edges.
   * @param width Visible viewport width in CSS pixels.
   * @param height Visible viewport height in CSS pixels.
   * @param scrollLeft Current horizontal scroll offset in CSS pixels.
   * @param scrollTop Current vertical scroll offset in CSS pixels.
   * @param zoom Uniform scene zoom factor.
   * @param hiddenNodeIds Node IDs currently hidden by legend filters.
   * @param relationshipSelected Called when a relationship or group connector is selected.
   * @param backgroundSelected Called when the empty graph background is selected.
   */
  public render(
    container: HTMLElement,
    graph: VnetGraphLayout,
    width: number,
    height: number,
    scrollLeft: number,
    scrollTop: number,
    zoom: number,
    hiddenNodeIds: ReadonlySet<string>,
    relationshipSelected: VnetGraphEdgeTapHandler,
    backgroundSelected: () => void
  ): void {
    this.destroy();
    this.currentZoom = zoom;

    const clusterVnetNodeIds = new Set(graph.clusters.map((cluster) => cluster.vnetNodeId));
    const subnetIds = new Set(graph.lanes.map((lane) => lane.subnetId));
    const nodePositions = new Map(graph.nodes.map((node) => [node.id, node]));
    const groupedMemberIds = new Set(graph.privateEndpointGroups.flatMap((group) => group.memberNodeIds));

    // Skip VNet-to-subnet contains edges (rendered as HTML bus branches) and edges belonging to grouped PE members.
    const visibleEdges = graph.edges.filter((edge) => {
      if (edge.kind === 'contains'
        && clusterVnetNodeIds.has(edge.source)
        && subnetIds.has(edge.target)) {
        return false;
      }
      if (groupedMemberIds.has(edge.source) || groupedMemberIds.has(edge.target)) {
        return false;
      }
      return true;
    });

    const elements: ElementDefinition[] = [
      ...graph.nodes.map((node) => ({
        data: { id: node.id },
        position: { x: node.x, y: node.y }
      })),
      ...graph.privateEndpointGroups.map((group) => ({
        data: { id: group.id, isGroup: true },
        position: { x: group.x, y: group.y }
      })),
      ...visibleEdges.map((edge) => {
        if (edge.kind === 'peers-with') {
          const sourcePos = nodePositions.get(edge.source);
          const targetPos = nodePositions.get(edge.target);
          const shouldFlip = sourcePos && targetPos && sourcePos.y > targetPos.y;
          return {
            data: {
              id: edge.id,
              source: shouldFlip ? edge.target : edge.source,
              target: shouldFlip ? edge.source : edge.target,
              kind: edge.kind,
              isGroupConnector: false,
              groupId: null
            }
          };
        }
        return {
          data: {
            id: edge.id,
            source: edge.source,
            target: edge.target,
            kind: edge.kind,
            isGroupConnector: false,
            groupId: null
          }
        };
      }),
      ...graph.privateEndpointGroups.map((group) => ({
        data: {
          id: group.edgeId,
          source: group.subnetId,
          target: group.id,
          kind: 'associated-with',
          isGroupConnector: true,
          groupId: group.id
        }
      }))
    ];

    this.cy = cytoscape({
      container,
      elements,
      pixelRatio: 'auto',
      layout: { name: 'preset', fit: false, padding: 0 },
      minZoom: 0.1,
      maxZoom: 4,
      userZoomingEnabled: false,
      userPanningEnabled: false,
      boxSelectionEnabled: false,
      autoungrabify: true,
      style: [
        {
          selector: 'node',
          style: {
            width: 1,
            height: 1,
            opacity: 0,
            label: ''
          }
        },
        {
          selector: 'edge',
          style: {
            width: 2,
            'line-color': '#64748b',
            'curve-style': 'taxi',
            'taxi-direction': 'horizontal',
            'taxi-turn': 24,
            'target-arrow-shape': 'none',
            'source-arrow-shape': 'none',
            label: ''
          }
        },
        {
          selector: 'edge[kind = "peers-with"]',
          style: {
            'curve-style': 'unbundled-bezier',
            'control-point-distances': [-120],
            'control-point-weights': [0.5],
            'line-style': 'dashed',
            'line-color': '#0f766e',
            width: 2.5
          }
        },
        {
          selector: 'edge[kind = "associated-with"]',
          style: {
            'line-style': 'dashed',
            'line-color': '#64748b'
          }
        },
        {
          selector: 'edge[?isGroupConnector]',
          style: {
            'line-style': 'dashed',
            'line-color': '#7c3aed',
            width: 2.5
          }
        },
        {
          selector: 'edge[kind = "attached-to"]',
          style: {
            'line-style': 'dotted',
            'line-color': '#475569'
          }
        },
        {
          selector: 'edge[kind = "backend-association"]',
          style: {
            'line-style': 'dotted',
            'line-color': '#7c3aed'
          }
        },
        {
          selector: '.is-hidden',
          style: {
            display: 'none'
          }
        },
        {
          selector: 'edge.is-dimmed',
          style: {
            opacity: 0.12
          }
        },
        {
          selector: 'edge.is-highlighted',
          style: {
            width: 4,
            'line-color': '#0f766e',
            opacity: 1,
            'z-index': 10
          }
        },
        {
          selector: 'edge[?isGroupConnector].is-highlighted',
          style: {
            width: 4,
            'line-color': '#6d28d9',
            opacity: 1,
            'z-index': 10
          }
        }
      ]
    });

    this.cy.on('tap', 'edge', (event) => {
      const target = event.target;
      relationshipSelected(
        target.id(),
        Boolean(target.data('isGroupConnector')),
        target.data('groupId') ?? null
      );
    });
    this.cy.on('tap', (event) => {
      if (event.target === this.cy) {
        backgroundSelected();
      }
    });

    this.applyVisibility(hiddenNodeIds);
    this.syncViewport(width, height, scrollLeft, scrollTop, zoom);
  }

  /**
   * Resizes the visible drawing surface and aligns zoom and pan with the scroll viewport.
   *
   * @param width Visible viewport width in CSS pixels.
   * @param height Visible viewport height in CSS pixels.
   * @param scrollLeft Horizontal scroll offset.
   * @param scrollTop Vertical scroll offset.
   * @param zoom Uniform scene zoom factor.
   */
  public syncViewport(
    width: number,
    height: number,
    scrollLeft: number,
    scrollTop: number,
    zoom: number = this.currentZoom
  ): void {
    if (!this.cy) {
      return;
    }
    this.currentZoom = zoom;
    const container = this.cy.container();
    if (container) {
      container.style.width = `${Math.max(1, width)}px`;
      container.style.height = `${Math.max(1, height)}px`;
    }
    this.cy.resize();
    this.cy.zoom(zoom);
    this.cy.pan({ x: -scrollLeft, y: -scrollTop });
  }

  /**
   * Applies a scroll-only pan offset without reallocating canvas buffers.
   *
   * @param scrollLeft Horizontal scroll offset.
   * @param scrollTop Vertical scroll offset.
   */
  public syncScroll(scrollLeft: number, scrollTop: number): void {
    this.cy?.pan({ x: -scrollLeft, y: -scrollTop });
  }

  /**
   * Applies zoom and scroll offsets atomically without reallocating canvas buffers.
   *
   * @param zoom Uniform scene zoom factor.
   * @param scrollLeft Horizontal scroll offset.
   * @param scrollTop Vertical scroll offset.
   */
  public syncTransform(zoom: number, scrollLeft: number, scrollTop: number): void {
    if (!this.cy) {
      return;
    }
    this.currentZoom = zoom;
    this.cy.zoom(zoom);
    this.cy.pan({ x: -scrollLeft, y: -scrollTop });
  }

  /**
   * Updates element visibility in place for legend filtering without mutating graph data.
   *
   * @param hiddenNodeIds Node and group IDs that should currently be hidden.
   */
  public applyVisibility(hiddenNodeIds: ReadonlySet<string>): void {
    if (!this.cy) {
      return;
    }
    this.cy.elements().removeClass('is-hidden');
    for (const id of hiddenNodeIds) {
      const element = this.cy.getElementById(id);
      if (!element.empty()) {
        element.addClass('is-hidden');
        element.connectedEdges().addClass('is-hidden');
      }
    }
  }

  /**
   * Highlights one relationship edge and its endpoints.
   *
   * @param edgeId Stable graph edge ID or PE group connector ID.
   */
  public highlightRelationship(edgeId: string): void {
    if (!this.cy) {
      return;
    }
    const edge = this.cy.getElementById(edgeId);
    if (edge.empty() || edge.hasClass('is-hidden')) {
      return;
    }
    this.dimAll();
    edge.removeClass('is-dimmed').addClass('is-highlighted');
    edge.source().removeClass('is-dimmed').addClass('is-highlighted');
    edge.target().removeClass('is-dimmed').addClass('is-highlighted');
  }

  /**
   * Highlights a resource and its immediate relationships and neighbors.
   *
   * @param nodeId Occurrence node ID to highlight.
   * @param peerNodeIds Peer occurrences sharing the same Azure resource ID.
   */
  public highlightResource(nodeId: string, peerNodeIds: readonly string[] = []): void {
    if (!this.cy) {
      return;
    }
    const node = this.cy.getElementById(nodeId);
    if (node.empty() || node.hasClass('is-hidden')) {
      return;
    }
    this.dimAll();
    const edges = node.connectedEdges(':visible');
    edges.removeClass('is-dimmed').addClass('is-highlighted');
    node.union(edges.connectedNodes()).removeClass('is-dimmed').addClass('is-highlighted');
    for (const peerId of peerNodeIds) {
      const peer = this.cy.getElementById(peerId);
      if (!peer.empty() && !peer.hasClass('is-hidden')) {
        peer.removeClass('is-dimmed').addClass('is-shared-peer');
      }
    }
  }

  /**
   * Restores the default appearance of all graph elements.
   */
  public clearHighlight(): void {
    this.cy?.elements().removeClass('is-highlighted is-dimmed is-shared-peer');
  }

  /** Dims all graph elements before applying a new focused selection. */
  private dimAll(): void {
    this.cy?.elements().removeClass('is-highlighted is-shared-peer').addClass('is-dimmed');
  }

  /** Destroys the current Cytoscape instance. */
  public destroy(): void {
    this.cy?.destroy();
    this.cy = null;
  }
}
