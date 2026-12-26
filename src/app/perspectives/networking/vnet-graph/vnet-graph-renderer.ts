import cytoscape, { Core, ElementDefinition } from 'cytoscape';
import { VnetGraphLayout } from './vnet-graph.model';

/** Owns Cytoscape setup and teardown for the VNet-scoped graph. */
export class VnetGraphRenderer {
  private cy: Core | null = null;

  /**
   * Renders a positioned graph and wires intentional node activation.
   *
   * @param container DOM element used as the Cytoscape canvas.
   * @param graph Positioned nodes and association edges.
   * @param activate Called with the original ARM ID after node activation.
   */
  public render(
    container: HTMLElement,
    graph: VnetGraphLayout,
    activate: (resourceId: string) => void
  ): void {
    this.destroy();
    const elements: ElementDefinition[] = [
      ...graph.nodes.map((node) => ({
        classes: node.unresolved ? 'unresolved' : '',
        data: {
          id: node.id,
          label: `${node.label}\n${node.summary}`,
          summary: node.summary,
          kind: node.kind,
          resourceId: node.resourceId,
          unresolved: node.unresolved,
          height: node.height
        },
        position: { x: node.x, y: node.y }
      })),
      ...graph.edges.map((edge) => ({
        data: {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          kind: edge.kind,
          label: edgeLabel(edge.kind)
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
            shape: 'round-rectangle',
            width: 204,
            height: 'data(height)',
            padding: '10px',
            'background-color': '#ffffff',
            'border-width': 2,
            'border-color': '#cbd5e1',
            label: 'data(label)',
            'text-wrap': 'wrap',
            'text-max-width': '180px',
            'text-valign': 'top',
            'text-halign': 'left',
            'text-margin-x': 10,
            'text-margin-y': 10,
            color: '#172033',
            'font-size': 13,
            'font-weight': 600,
            'overlay-opacity': 0
          }
        },
        {
          selector: 'node[kind = "vnet"]',
          style: { 'background-color': '#f0fdfa', 'border-color': '#0f766e', width: 226 }
        },
        {
          selector: 'node[kind = "subnet"]',
          style: { 'background-color': '#eff6ff', 'border-color': '#60a5fa' }
        },
        {
          selector: 'node[kind = "peering"]',
          style: { 'background-color': '#f5f3ff', 'border-color': '#8b5cf6' }
        },
        {
          selector: 'node[kind = "networkSecurityGroup"]',
          style: { 'border-color': '#f59e0b' }
        },
        {
          selector: 'node[kind = "routeTable"]',
          style: { 'border-color': '#6366f1' }
        },
        {
          selector: 'node[kind = "privateEndpoint"]',
          style: { 'border-color': '#0ea5e9' }
        },
        {
          selector: 'node.unresolved',
          style: { 'background-color': '#fff7ed', 'border-color': '#c2410c', 'border-style': 'dashed' }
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
            label: 'data(label)',
            'font-size': 10,
            color: '#475569',
            'text-background-color': '#ffffff',
            'text-background-opacity': 0.9,
            'text-background-padding': '2px'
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

    this.cy.on('tap', 'node', (event) => activate(event.target.data('resourceId')));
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

function edgeLabel(kind: string): string {
  const labels: Record<string, string> = {
    contains: 'contains',
    'associated-with': 'associated with',
    'peers-with': 'peers with',
    'backend-association': 'backend association',
    'attached-to': 'VM reference'
  };
  return labels[kind] ?? kind;
}
