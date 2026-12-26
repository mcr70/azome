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
import { AzureResourceDetail, NetworkTopology } from '@services/azure/resource-graph.service';
import {
  buildVnetGraph,
  buildVnetGraphLayout,
  VnetGraph,
  VnetGraphLayout,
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
  imports: [ResourceTypeIconComponent],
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
    lanes: []
  };
  public relationships: VnetGraphRelationshipDescription[] = [];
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
  private viewReady = false;
  private busCentered = false;

  /** Rebuilds the typed graph whenever the selected VNet or inventory changes. */
  public ngOnChanges(changes: SimpleChanges): void {
    if (changes['topology'] || changes['inventory']) {
      this.graph = buildVnetGraph(this.topology, this.inventory);
      this.layout = buildVnetGraphLayout(this.graph);
      this.relationships = describeRelationships(this.graph);
      if (this.viewReady) {
        this.render();
      }
    }
  }

  /** Focuses the close control and creates the graph after its canvas is attached. */
  public ngAfterViewInit(): void {
    this.viewReady = true;
    this.closeButtonRef?.nativeElement.focus();
    this.render();
  }

  /** Destroys Cytoscape when the dialog is removed. */
  public ngOnDestroy(): void {
    this.renderer.destroy();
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
   * Emits the ARM ID for both graph pointer activation and keyboard navigation.
   *
   * @param node Graph resource node.
   */
  public activateNode(node: VnetGraphNode): void {
    this.resourceSelected.emit(node.resourceId);
  }

  /**
   * Builds concise visible text for a node while retaining its full details in its accessible name.
   *
   * @param node Graph resource node.
   * @returns Brief address text for subnets or the resource summary for other nodes.
   */
  public visibleSummary(node: VnetGraphNode): string {
    return node.kind === 'subnet'
      ? node.summary.split('\n')[0] || 'Address range not configured'
      : node.summary;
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
    this.renderer.highlightRelationship(edgeId);
  }

  /** Returns focus to the graph dialog after a shared details panel closes. */
  public focusDialog(): void {
    this.closeButtonRef?.nativeElement.focus();
  }

  private render(): void {
    const container = this.canvasRef?.nativeElement;
    if (!container) {
      return;
    }
    container.style.width = `${this.layout.width}px`;
    container.style.height = `${this.layout.height}px`;
    this.renderer.render(container, this.layout);
    if (!this.busCentered) {
      this.busCentered = true;
      queueMicrotask(() => {
        const viewport = this.viewportRef?.nativeElement;
        if (viewport) {
          viewport.scrollTop = Math.max(0, this.layout.busY - viewport.clientHeight / 2);
        }
      });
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
