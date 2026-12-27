import cytoscape, { Core, ElementDefinition } from 'cytoscape';
import { VnetGraphLayout } from './vnet-graph.model';

/** Owns Cytoscape setup and teardown for the VNet-scoped graph. */
export class VnetGraphRenderer {
  private cy: Core | null = null;

  /**
   * Renders association lines between the supplied positioned resources.
   *
   * @param container DOM element used as the Cytoscape canvas.
   * @param graph Positioned nodes and association edges.
   * @param width Visible viewport width in CSS pixels.
   * @param height Visible viewport height in CSS pixels.
   * @param scrollLeft Current horizontal scroll offset.
   * @param scrollTop Current vertical scroll offset.
   * @param relationshipSelected Called when a relationship is selected.
   * @param backgroundSelected Called when the empty graph background is selected.
   */
  public render(
    container: HTMLElement,
    graph: VnetGraphLayout,
    width: number,
    height: number,
    scrollLeft: number,
    scrollTop: number,
    relationshipSelected: (edgeId: string) => void,
    backgroundSelected: () => void
  ): void {
    this.destroy();
    const subnetIds = new Set(graph.lanes.map((lane) => lane.subnetId));
    const visibleEdges = graph.edges.filter((edge) => !(edge.kind === 'contains'
      && edge.source === graph.rootId
      && subnetIds.has(edge.target)));
    const elements: ElementDefinition[] = [
      ...graph.nodes.map((node) => ({
        data: { id: node.id },
        position: { x: node.x, y: node.y }
      })),
      ...visibleEdges.map((edge) => ({
        data: {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          kind: edge.kind
        }
      }))
    ];

    this.cy = cytoscape({
      container,
      elements,
      pixelRatio: 'auto',
      layout: { name: 'preset', fit: false, padding: 28 },
      minZoom: 1,
      maxZoom: 1,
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
          style: { 'line-style': 'dashed', 'line-color': '#0f766e' }
        },
        {
          selector: 'edge[kind = "associated-with"]',
          style: { 'line-style': 'dashed', 'line-color': '#64748b' }
        },
        {
          selector: 'edge[kind = "attached-to"]',
          style: { 'line-style': 'dotted', 'line-color': '#475569' }
        },
        {
          selector: 'edge[kind = "backend-association"]',
          style: { 'line-style': 'dotted', 'line-color': '#7c3aed' }
        },
        {
          selector: 'edge.is-dimmed',
          style: { opacity: 0.12 }
        },
        {
          selector: 'edge.is-highlighted',
          style: { width: 4, 'line-color': '#0f766e', opacity: 1, 'z-index': 10 }
        }
      ]
    });

    this.cy.on('tap', 'edge', (event) => relationshipSelected(event.target.id()));
    this.cy.on('tap', (event) => {
      if (event.target === this.cy) {
        backgroundSelected();
      }
    });
    this.syncViewport(width, height, scrollLeft, scrollTop);
  }

  /** Resizes the visible drawing surface and follows the graph scroll offset. */
  public syncViewport(width: number, height: number, scrollLeft: number, scrollTop: number): void {
    if (!this.cy) {
      return;
    }
    const container = this.cy.container();
    if (container) {
      container.style.width = `${Math.max(1, width)}px`;
      container.style.height = `${Math.max(1, height)}px`;
    }
    this.cy.resize();
    this.cy.pan({ x: -scrollLeft, y: -scrollTop });
  }

  /** Applies a scroll-only transform without reallocating the canvas buffers. */
  public syncScroll(scrollLeft: number, scrollTop: number): void {
    this.cy?.pan({ x: -scrollLeft, y: -scrollTop });
  }

  /**
   * Highlights one relationship and its endpoints.
   *
   * @param edgeId Stable graph edge ID.
   */
  public highlightRelationship(edgeId: string): void {
    if (!this.cy) {
      return;
    }
    const edge = this.cy.getElementById(edgeId);
    if (edge.empty()) {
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
   * @param nodeId Stable graph node ID.
   */
  public highlightResource(nodeId: string): void {
    if (!this.cy) {
      return;
    }
    const node = this.cy.getElementById(nodeId);
    if (node.empty()) {
      return;
    }
    this.dimAll();
    const edges = node.connectedEdges();
    edges.removeClass('is-dimmed').addClass('is-highlighted');
    node.union(edges.connectedNodes()).removeClass('is-dimmed').addClass('is-highlighted');
  }

  /** Restores the default appearance of all graph elements. */
  public clearHighlight(): void {
    this.cy?.elements().removeClass('is-highlighted is-dimmed');
  }

  /** Dims all graph elements before applying a new focused selection. */
  private dimAll(): void {
    this.cy?.elements().removeClass('is-highlighted').addClass('is-dimmed');
  }

  /** Destroys the current Cytoscape instance. */
  public destroy(): void {
    this.cy?.destroy();
    this.cy = null;
  }
}
