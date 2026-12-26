import {
  AzureResourceDetail,
  NetworkResourceReference,
  NetworkTopology,
  NetworkTypedResourceReference
} from '@services/azure/resource-graph.service';

export type VnetGraphNodeKind =
  | 'vnet'
  | 'subnet'
  | 'peering'
  | 'networkSecurityGroup'
  | 'routeTable'
  | 'natGateway'
  | 'privateEndpoint'
  | 'networkInterface'
  | 'vmReference'
  | 'loadBalancer'
  | 'virtualNetworkGateway'
  | 'applicationGateway'
  | 'azureFirewall'
  | 'bastion'
  | 'unresolved';

export type VnetGraphEdgeKind =
  | 'contains'
  | 'associated-with'
  | 'peers-with'
  | 'backend-association'
  | 'attached-to';

export interface VnetGraphNode {
  id: string;
  resourceId: string;
  label: string;
  kind: VnetGraphNodeKind;
  summary: string;
  unresolved: boolean;
}

export interface VnetGraphEdge {
  id: string;
  source: string;
  target: string;
  kind: VnetGraphEdgeKind;
}

export interface VnetGraph {
  rootId: string;
  nodes: VnetGraphNode[];
  edges: VnetGraphEdge[];
}

export interface VnetGraphPosition extends VnetGraphNode {
  x: number;
  y: number;
  height: number;
}

export interface VnetGraphLayout {
  nodes: VnetGraphPosition[];
  edges: VnetGraphEdge[];
  width: number;
  height: number;
}

const SUPPORTED_RESOURCE_KINDS: Record<string, VnetGraphNodeKind> = {
  'microsoft.network/virtualnetworks': 'vnet',
  'microsoft.network/virtualnetworks/virtualnetworkpeerings': 'peering',
  'microsoft.network/networksecuritygroups': 'networkSecurityGroup',
  'microsoft.network/routetables': 'routeTable',
  'microsoft.network/natgateways': 'natGateway',
  'microsoft.network/privateendpoints': 'privateEndpoint',
  'microsoft.network/networkinterfaces': 'networkInterface',
  'microsoft.compute/virtualmachines': 'vmReference',
  'microsoft.network/loadbalancers': 'loadBalancer',
  'microsoft.network/virtualnetworkgateways': 'virtualNetworkGateway',
  'microsoft.network/applicationgateways': 'applicationGateway',
  'microsoft.network/azurefirewalls': 'azureFirewall',
  'microsoft.network/bastionhosts': 'bastion'
};

type AddGraphNode = (
  resourceId: string,
  label: string,
  kind: VnetGraphNodeKind,
  summary: string,
  unresolved?: boolean
) => string;

type AddGraphEdge = (source: string, target: string, kind: VnetGraphEdgeKind) => void;

/**
 * Builds a VNet-scoped graph from the already loaded topology and inventory.
 *
 * @param topology Selected VNet topology.
 * @param inventory Resources already loaded for the Networking perspective.
 * @returns Stable resource nodes and explicitly known association edges.
 */
export function buildVnetGraph(
  topology: NetworkTopology,
  inventory: readonly AzureResourceDetail[]
): VnetGraph {
  const resourcesById = new Map(inventory.map((resource) => [normalizeId(resource.id), resource]));
  const nodes = new Map<string, VnetGraphNode>();
  const edges = new Map<string, VnetGraphEdge>();

  const addNode = (
    resourceId: string,
    label: string,
    kind: VnetGraphNodeKind,
    summary: string,
    unresolved = false
  ): string => {
    const id = `resource:${normalizeId(resourceId)}`;
    if (!nodes.has(id)) {
      nodes.set(id, { id, resourceId, label, kind, summary, unresolved });
    }
    return id;
  };

  const addEdge = (source: string, target: string, kind: VnetGraphEdgeKind): void => {
    const id = `edge:${kind}:${source}:${target}`;
    edges.set(id, { id, source, target, kind });
  };

  const addReference = (
    reference: NetworkResourceReference | NetworkTypedResourceReference,
    expectedKind: VnetGraphNodeKind,
    summary: string
  ): string => {
    const resource = resourcesById.get(normalizeId(reference.id));
    if (!resource) {
      return addNode(
        reference.id,
        reference.name || lastIdSegment(reference.id),
        'unresolved',
        `Unresolved ${kindLabel(expectedKind)} reference · ${reference.id}`,
        true
      );
    }
    const resolvedKind = SUPPORTED_RESOURCE_KINDS[resource.type.toLowerCase()];
    if (resolvedKind !== expectedKind) {
      return addNode(
        resource.id,
        resource.name || reference.name,
        'unresolved',
        `Unresolved ${kindLabel(expectedKind)} reference · loaded type ${resource.type}`,
        true
      );
    }
    return addNode(resource.id, resource.name || reference.name, resolvedKind, summaryFor(resource, summary));
  };

  const vnetNode = addNode(
    topology.id,
    topology.name,
    'vnet',
    [topology.addressPrefixes.join(', '), topology.resourceGroup, topology.location].filter(Boolean).join(' · ')
  );

  for (const peering of topology.peerings) {
    const peeringNode = addNode(
      peering.resource.id,
      peering.name,
      'peering',
      `Remote: ${peering.remoteVirtualNetworkName ?? 'Unknown'} · State: ${peering.peeringState ?? 'Unknown'}`
    );
    addEdge(vnetNode, peeringNode, 'contains');

    if (peering.remoteVirtualNetworkId) {
      const remote = resourcesById.get(normalizeId(peering.remoteVirtualNetworkId));
      const remoteNode = remote
        ? addNode(remote.id, remote.name, 'vnet', remote.location || remote.resourceGroup || '')
        : addNode(
          peering.remoteVirtualNetworkId,
          peering.remoteVirtualNetworkName ?? lastIdSegment(peering.remoteVirtualNetworkId),
          'unresolved',
          `Unresolved remote VNet reference · ${peering.remoteVirtualNetworkId}`,
          true
        );
      addEdge(peeringNode, remoteNode, 'peers-with');
    }
  }

  for (const subnet of topology.subnets) {
    const subnetNode = addNode(
      subnet.resource.id,
      subnet.name,
      'subnet',
      [
        subnet.addressPrefixes.join(', '),
        subnet.delegations.length ? `Delegations: ${subnet.delegations.join(', ')}` : '',
        subnet.serviceEndpoints.length ? `Service endpoints: ${subnet.serviceEndpoints.join(', ')}` : ''
      ].filter(Boolean).join('\n') || 'No subnet metadata available'
    );
    addEdge(vnetNode, subnetNode, 'contains');

    if (subnet.networkSecurityGroupId) {
      const target = addReference({
        id: subnet.networkSecurityGroupId,
        name: subnet.networkSecurityGroupName ?? lastIdSegment(subnet.networkSecurityGroupId)
      }, 'networkSecurityGroup', 'Network security group');
      addEdge(subnetNode, target, 'associated-with');
    }
    if (subnet.routeTableId) {
      const target = addReference({
        id: subnet.routeTableId,
        name: subnet.routeTableName ?? lastIdSegment(subnet.routeTableId)
      }, 'routeTable', 'Route table');
      addEdge(subnetNode, target, 'associated-with');
    }
    if (subnet.natGateway) {
      const target = addReference(subnet.natGateway, 'natGateway', 'NAT Gateway');
      addEdge(subnetNode, target, 'associated-with');
    }

    for (const endpoint of subnet.privateEndpoints) {
      const endpointNode = addReference(endpoint, 'privateEndpoint', 'Private endpoint');
      addEdge(subnetNode, endpointNode, 'associated-with');
      for (const nic of endpoint.networkInterfaces) {
        const nicNode = addNode(
          nic.id,
          nic.name,
          nic.unavailable ? 'unresolved' : 'networkInterface',
          `${nic.unavailable ? 'Unresolved NIC reference · ' : ''}Private IPs: `
            + `${nic.privateIpAddresses.join(', ') || 'Not available'}`,
          !!nic.unavailable
        );
        addEdge(endpointNode, nicNode, 'associated-with');
        addVmReference(nic.virtualMachine, nicNode, addNode, addEdge);
      }
    }

    for (const nic of subnet.networkInterfaces) {
      const nicNode = addNode(
        nic.id,
        nic.name,
        'networkInterface',
        `Private IPs: ${nic.privateIpAddresses.join(', ') || 'Not available'}`
      );
      addEdge(subnetNode, nicNode, 'associated-with');
      addVmReference(nic.virtualMachine, nicNode, addNode, addEdge);
    }

    for (const loadBalancer of subnet.loadBalancers) {
      const summary = loadBalancer.frontends.map((frontend) =>
        `${frontend.name}${frontend.privateIpAddress ? ` · ${frontend.privateIpAddress}` : ''}`
      ).join('\n') || 'Frontend association';
      const target = addReference(loadBalancer, 'loadBalancer', summary);
      addEdge(subnetNode, target, 'associated-with');
    }

    for (const gateway of subnet.gateways) {
      const kind = gatewayKind(gateway.type);
      if (!kind) {
        continue;
      }
      const target = addReference(gateway, kind, kindLabel(kind));
      addEdge(subnetNode, target, 'associated-with');
    }
  }

  for (const loadBalancer of topology.backendLoadBalancers) {
    const target = addReference(loadBalancer, 'loadBalancer', 'Backend association with this VNet');
    addEdge(vnetNode, target, 'backend-association');
  }

  return {
    rootId: vnetNode,
    nodes: [...nodes.values()].sort(compareNodes),
    edges: [...edges.values()].sort((left, right) => left.id.localeCompare(right.id))
  };
}

/**
 * Places subnet lanes above and below a horizontal VNet bus deterministically.
 *
 * @param graph Typed graph to position.
 * @returns Positioned graph dimensions for a scrollable viewport.
 */
export function buildVnetGraphLayout(graph: VnetGraph): VnetGraphLayout {
  const vnet = graph.nodes.find((node) => node.id === graph.rootId);
  const subnets = graph.nodes.filter((node) => node.kind === 'subnet').sort(compareNodes);
  const remaining = graph.nodes.filter((node) => node.id !== graph.rootId && node.kind !== 'subnet');
  const mainResources = remaining.filter((node) => node.kind !== 'vmReference');
  const vmReferences = remaining.filter((node) => node.kind === 'vmReference');
  const maxColumnCount = Math.max(mainResources.length, vmReferences.length, 1);
  const columnPitch = Math.max(140, ...remaining.map(nodeHeight)) + 24;
  const lanePitch = Math.max(190, ...subnets.map(nodeHeight)) + 44;
  const laneOffsets = balancedLaneOffsets(subnets.length);
  const maxLaneOffset = laneOffsets.reduce((max, offset) => Math.max(max, Math.abs(offset)), 0);
  const positioned = new Map<string, VnetGraphPosition>();
  const width = Math.max(1320, 900 + Math.max(0, subnets.length - 1) * 48);
  const verticalMargin = 120;
  const resourceSpan = maxColumnCount * columnPitch / 2;
  const halfSpan = Math.max(maxLaneOffset * lanePitch + 120, resourceSpan + 100, 100);
  const busY = verticalMargin + halfSpan;
  const height = busY * 2;

  for (const node of graph.nodes) {
    if (node.id === vnet?.id) {
      positioned.set(node.id, positionNode(node, 150, busY));
    }
  }

  subnets.forEach((subnet, index) => {
    const offset = laneOffsets[index] ?? 0;
    const y = busY + offset * lanePitch;
    positioned.set(subnet.id, positionNode(subnet, 420, y));
  });

  for (const [index, node] of mainResources.entries()) {
    positioned.set(node.id, positionNode(
      node,
      760,
      busY + (index - (mainResources.length - 1) / 2) * columnPitch
    ));
  }
  for (const [index, node] of vmReferences.entries()) {
    positioned.set(node.id, positionNode(
      node,
      1050,
      busY + (index - (vmReferences.length - 1) / 2) * columnPitch
    ));
  }

  return {
    nodes: [...positioned.values()],
    edges: graph.edges,
    width,
    height
  };
}

function positionNode(node: VnetGraphNode, x: number, y: number): VnetGraphPosition {
  return { ...node, x, y, height: nodeHeight(node) };
}

function nodeHeight(node: VnetGraphNode): number {
  const maxCharactersPerLine = 25;
  const labelLines = Math.max(1, Math.ceil(node.label.length / maxCharactersPerLine));
  const summaryLines = node.summary.split('\n').reduce((total, line) =>
    total + Math.max(1, Math.ceil(line.length / maxCharactersPerLine)), 0);
  return Math.max(92, 48 + (labelLines + summaryLines) * 18);
}

function addVmReference(
  vm: NetworkResourceReference | null,
  nicNode: string,
  addNode: AddGraphNode,
  addEdge: AddGraphEdge
): void {
  if (!vm) {
    return;
  }
  const vmNode = addNode(vm.id, vm.name || lastIdSegment(vm.id), 'vmReference', 'Linked virtual machine');
  addEdge(nicNode, vmNode, 'attached-to');
}

function gatewayKind(type: string): VnetGraphNodeKind | null {
  return SUPPORTED_RESOURCE_KINDS[type.toLowerCase()] ?? null;
}

function summaryFor(resource: AzureResourceDetail, fallback: string): string {
  if (resource.type.toLowerCase() === 'microsoft.network/loadbalancers') {
    return fallback;
  }
  if (resource.type.toLowerCase() === 'microsoft.network/privateendpoints') {
    const connection = resource.properties?.privateLinkServiceConnections?.[0]?.properties;
    const targetId = connection?.privateLinkServiceId;
    const status = connection?.privateLinkServiceConnectionState?.status;
    const targetName = typeof targetId === 'string' ? lastIdSegment(targetId) : '';
    const metadata = [targetName ? `Target: ${targetName}` : '', status ? `Status: ${status}` : '']
      .filter(Boolean);
    return [fallback, ...metadata].join(' · ');
  }
  return resource.resourceGroup ? `${fallback} · ${resource.resourceGroup}` : fallback;
}

function compareNodes(left: VnetGraphNode, right: VnetGraphNode): number {
  return left.label.localeCompare(right.label) || left.resourceId.localeCompare(right.resourceId);
}

function balancedLaneOffsets(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index === 0
    ? 0
    : index % 2 === 1 ? -Math.ceil(index / 2) : Math.ceil(index / 2));
}

function kindLabel(kind: VnetGraphNodeKind): string {
  const labels: Record<VnetGraphNodeKind, string> = {
    vnet: 'VNet',
    subnet: 'subnet',
    peering: 'VNet peering',
    networkSecurityGroup: 'NSG',
    routeTable: 'route table',
    natGateway: 'NAT Gateway',
    privateEndpoint: 'private endpoint',
    networkInterface: 'NIC',
    vmReference: 'VM reference',
    loadBalancer: 'load balancer',
    virtualNetworkGateway: 'virtual network gateway',
    applicationGateway: 'application gateway',
    azureFirewall: 'Azure Firewall',
    bastion: 'Bastion',
    unresolved: 'resource'
  };
  return labels[kind];
}

function normalizeId(id: string): string {
  return id.trim().replace(/\/+$/, '').toLowerCase();
}

function lastIdSegment(id: string): string {
  return id.split('/').filter(Boolean).at(-1) ?? id;
}
