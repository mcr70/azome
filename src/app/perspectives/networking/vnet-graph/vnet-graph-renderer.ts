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
   */
  public render(
    container: HTMLElement,
    graph: VnetGraphLayout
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
          selector: 'edge[kind = "backend-association"]',
          style: { 'line-style': 'dotted', 'line-color': '#7c3aed' }
        },
        {
          selector: 'edge.keyboard-highlight',
          style: { width: 4, 'line-color': '#0f766e', color: '#0f766e', 'z-index': 10 }
        }
      ]
    });

    this.cy.on('tap', 'edge', (event) => this.highlightRelationship(event.target.id()));
  }

  /**
   * Highlights a relationship selected from the keyboard-accessible relationship list.
   *
   * @param edgeId Stable graph edge ID.
   */
  public highlightRelationship(edgeId: string): void {
    if (!this.cy) {
      return;
    }
    this.cy.edges().removeClass('keyboard-highlight');
    this.cy.getElementById(edgeId).addClass('keyboard-highlight');
  }

  /** Destroys the current Cytoscape instance. */
  public destroy(): void {
    this.cy?.destroy();
    this.cy = null;
  }
}
