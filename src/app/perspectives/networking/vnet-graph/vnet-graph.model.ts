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
  resourceType: string;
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
  width: number;
  laneSide: -1 | 0 | 1;
}

export interface VnetGraphLane {
  subnetId: string;
  x: number;
  y: number;
  side: -1 | 1;
  branchTop: number;
  branchHeight: number;
}

export interface VnetGraphPrivateEndpointGroupPosition {
  subnetId: string;
  collapsed: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  count: number;
  resourceIds: string[];
  memberNodeIds: string[];
}

export interface VnetGraphLayout {
  rootId: string;
  nodes: VnetGraphPosition[];
  edges: VnetGraphEdge[];
  width: number;
  height: number;
  busY: number;
  busStartX: number;
  busEndX: number;
  lanes: VnetGraphLane[];
  hiddenNodeIds: string[];
  privateEndpointGroups: VnetGraphPrivateEndpointGroupPosition[];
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
    unresolved = false,
    resourceType?: string
  ): string => {
    const id = `resource:${normalizeId(resourceId)}`;
    const existing = nodes.get(id);
    if (!existing) {
      nodes.set(id, {
        id,
        resourceId,
        resourceType: resourceType
          ?? resourcesById.get(normalizeId(resourceId))?.type
          ?? resourceTypeFromId(resourceId)
          ?? fallbackResourceType(kind),
        label,
        kind,
        summary,
        unresolved
      });
    } else {
      const mergedSummary = [...new Set([
        ...existing.summary.split('\n'),
        ...summary.split('\n')
      ].map((value) => value.trim()).filter(Boolean))].join('\n');
      nodes.set(id, { ...existing, summary: mergedSummary });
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
        true,
        fallbackResourceType(expectedKind)
      );
    }
    const resolvedKind = SUPPORTED_RESOURCE_KINDS[resource.type.toLowerCase()];
    if (resolvedKind !== expectedKind) {
      return addNode(
        resource.id,
        resource.name || reference.name,
        'unresolved',
        `Unresolved ${kindLabel(expectedKind)} reference · loaded type ${resource.type}`,
        true,
        resource.type
      );
    }
    return addNode(resource.id, resource.name || reference.name, resolvedKind, summaryFor(resource, summary));
  };

  const vnetNode = addNode(
    topology.id,
    topology.name,
    'vnet',
    [topology.addressPrefixes.join(', '), topology.resourceGroup, topology.location].filter(Boolean).join(' · '),
    false,
    'Microsoft.Network/virtualNetworks'
  );

  for (const peering of topology.peerings) {
    const peeringNode = addNode(
      peering.resource.id,
      peering.name,
      'peering',
      `Remote: ${peering.remoteVirtualNetworkName ?? 'Unknown'} · State: ${peering.peeringState ?? 'Unknown'}`,
      false,
      peering.resource.type
    );
    addEdge(vnetNode, peeringNode, 'contains');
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
      ].filter(Boolean).join('\n') || 'No subnet metadata available',
      false,
      subnet.resource.type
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
          !!nic.unavailable,
          'Microsoft.Network/networkInterfaces'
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
export function buildVnetGraphLayout(
  graph: VnetGraph,
  collapsedPrivateEndpointSubnetIds: ReadonlySet<string> = new Set()
): VnetGraphLayout {
  const vnet = graph.nodes.find((node) => node.id === graph.rootId);
  const subnets = graph.nodes.filter((node) => node.kind === 'subnet').sort(compareNodes);
  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  const outgoing = new Map<string, VnetGraphNode[]>();
  for (const edge of graph.edges) {
    if (edge.kind !== 'associated-with' && edge.kind !== 'attached-to') {
      continue;
    }
    const target = nodesById.get(edge.target);
    if (target) {
      outgoing.set(edge.source, [...(outgoing.get(edge.source) ?? []), target]);
    }
  }
  for (const resources of outgoing.values()) {
    resources.sort(compareNodes);
  }

  const width = Math.max(1180, 680 + subnets.length * 280);
  const vnetX = 360;
  const busStartX = vnetX + (vnet?.kind === 'vnet' ? 113 : 0);
  const busEndX = width - 350;
  const laneSpan = Math.max(0, busEndX - busStartX);
  const positioned = new Map<string, VnetGraphPosition>();
  const lanes: VnetGraphLane[] = [];
  const hiddenNodeIds = new Set<string>();
  const privateEndpointGroups: VnetGraphPrivateEndpointGroupPosition[] = [];

  if (vnet) {
    positioned.set(vnet.id, positionNode(vnet, vnetX, 0, 0));
  }

  const peerings = graph.nodes.filter((node) => node.kind === 'peering').sort(compareNodes);
  peerings.forEach((peering, index) => {
    const gap = 122;
    const y = (index - (peerings.length - 1) / 2) * gap;
    positioned.set(peering.id, positionNode(peering, 125, y, 0));
  });

  subnets.forEach((subnet, index) => {
    const side: -1 | 1 = index % 2 === 0 ? -1 : 1;
    const x = busStartX + ((index + 1) * laneSpan) / (subnets.length + 1);
    const y = side * 185;
    lanes.push({ subnetId: subnet.id, x, y, side, branchTop: 0, branchHeight: 0 });
    positioned.set(subnet.id, positionNode(subnet, x, y, side));

    const endpointNodes = (outgoing.get(subnet.id) ?? [])
      .filter(isPrivateEndpointNode);
    const hasGroup = endpointNodes.length > 1;
    const isCollapsed = hasGroup && collapsedPrivateEndpointSubnetIds.has(subnet.id);
    const groupMemberIds = hasGroup ? privateEndpointGroupMembers(graph, endpointNodes) : new Set<string>();
    const queue = (outgoing.get(subnet.id) ?? []).filter((node) =>
      !isCollapsed || !groupMemberIds.has(node.id));
    const visited = new Set<string>([subnet.id]);
    let outwardDistance = 185 + nodeHeight(subnet) / 2 + 38;
    if (hasGroup) {
      const groupHeight = 76;
      const groupY = side * (outwardDistance + groupHeight / 2);
      if (isCollapsed) {
        const groupMemberNodes = graph.nodes.filter((node) => groupMemberIds.has(node.id));
        for (const member of groupMemberNodes) {
          hiddenNodeIds.add(member.id);
          positioned.set(member.id, {
            ...positionNode(member, x, groupY, side),
            width: 1,
            height: 1
          });
        }
      }
      privateEndpointGroups.push({
        subnetId: subnet.id,
        collapsed: isCollapsed,
        x,
        y: groupY,
        width: 204,
        height: groupHeight,
        count: endpointNodes.length,
        resourceIds: endpointNodes.map((node) => node.resourceId),
        memberNodeIds: [...groupMemberIds]
      });
      outwardDistance += groupHeight + 34;
    }
    while (queue.length > 0) {
      const resource = queue.shift()!;
      if (visited.has(resource.id)) {
        continue;
      }
      visited.add(resource.id);
      if (!positioned.has(resource.id)) {
        const height = nodeHeight(resource);
        const distance = outwardDistance + height / 2;
        positioned.set(resource.id, positionNode(resource, x, side * distance, side));
        outwardDistance += height + 34;
      }
      queue.push(...(outgoing.get(resource.id) ?? []));
    }
  });

  const unplaced = graph.nodes
    .filter((node) => !positioned.has(node.id))
    .sort(compareNodes);
  let upperDistance = 0;
  let lowerDistance = 0;
  for (const [index, node] of unplaced.entries()) {
    const side: -1 | 1 = index % 2 === 0 ? -1 : 1;
    const height = nodeHeight(node);
    const distance = side === -1
      ? upperDistance + 160 + height / 2
      : lowerDistance + 160 + height / 2;
    positioned.set(node.id, positionNode(node, busEndX + 175, side * distance, side));
    if (side === -1) {
      upperDistance = distance + height / 2 + 28;
    } else {
      lowerDistance = distance + height / 2 + 28;
    }
  }

  const allPositions = [...positioned.values()];
  const minY = Math.min(0, ...allPositions.map((node) => node.y - node.height / 2));
  const maxY = Math.max(0, ...allPositions.map((node) => node.y + node.height / 2));
  const minGroupY = Math.min(0, ...privateEndpointGroups.map((group) => group.y - group.height / 2));
  const maxGroupY = Math.max(0, ...privateEndpointGroups.map((group) => group.y + group.height / 2));
  const verticalPadding = 130;
  const busY = Math.max(Math.abs(minY), Math.abs(maxY), Math.abs(minGroupY), Math.abs(maxGroupY))
    + verticalPadding;
  const height = busY * 2;
  const shiftedNodes = allPositions.map((node) => ({ ...node, y: node.y + busY }));
  const shiftedLanes = lanes.map((lane) => {
    const y = lane.y + busY;
    return {
      ...lane,
      y,
      branchTop: Math.min(busY, y),
      branchHeight: Math.abs(busY - y)
    };
  });
  const shiftedGroups = privateEndpointGroups.map((group) => ({
    ...group,
    y: group.y + busY
  }));

  return {
    rootId: graph.rootId,
    nodes: shiftedNodes,
    edges: graph.edges,
    width,
    height,
    busY,
    busStartX,
    busEndX,
    lanes: shiftedLanes,
    hiddenNodeIds: [...hiddenNodeIds],
    privateEndpointGroups: shiftedGroups
  };
}

function privateEndpointGroupMembers(
  graph: VnetGraph,
  endpointNodes: readonly VnetGraphNode[]
): Set<string> {
  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  const incoming = new Map<string, string[]>();
  const outgoing = new Map<string, string[]>();
  for (const edge of graph.edges) {
    incoming.set(edge.target, [...(incoming.get(edge.target) ?? []), edge.source]);
    outgoing.set(edge.source, [...(outgoing.get(edge.source) ?? []), edge.target]);
  }

  const members = new Set(endpointNodes.map((node) => node.id));
  const queue = [...members];
  while (queue.length > 0) {
    const sourceId = queue.shift()!;
    for (const targetId of outgoing.get(sourceId) ?? []) {
      const target = nodesById.get(targetId);
      if (!target || (target.kind !== 'networkInterface' && target.kind !== 'vmReference')) {
        continue;
      }
      const parents = incoming.get(targetId) ?? [];
      if (parents.some((parentId) => !members.has(parentId))) {
        continue;
      }
      if (!members.has(targetId)) {
        members.add(targetId);
        queue.push(targetId);
      }
    }
  }
  return members;
}

function isPrivateEndpointNode(node: VnetGraphNode): boolean {
  return node.kind === 'privateEndpoint'
    || node.resourceType.toLowerCase() === 'microsoft.network/privateendpoints';
}

function positionNode(
  node: VnetGraphNode,
  x: number,
  y: number,
  laneSide: -1 | 0 | 1 = 0
): VnetGraphPosition {
  return { ...node, x, y, height: nodeHeight(node), width: node.kind === 'vnet' ? 226 : 204, laneSide };
}

function nodeHeight(node: VnetGraphNode): number {
  const maxCharactersPerLine = 25;
  const labelLines = Math.max(1, Math.ceil(node.label.length / maxCharactersPerLine));
  const visibleSummary = node.kind === 'subnet' ? subnetAddressSummary(node.summary) : node.summary;
  const summaryLines = visibleSummary.split('\n').reduce((total, line) =>
    total + Math.max(1, Math.ceil(line.length / maxCharactersPerLine)), 0);
  return Math.max(92, 48 + (labelLines + summaryLines) * 18);
}

function subnetAddressSummary(summary: string): string {
  return summary.split('\n').find((line) =>
    line && !line.startsWith('Delegations:') && !line.startsWith('Service endpoints:')
  ) ?? 'Address range not configured';
}

function resourceTypeFromId(resourceId: string): string | null {
  const segments = resourceId.split('/').filter(Boolean);
  const providerIndex = segments.findIndex((segment) => segment.toLowerCase() === 'providers');
  if (providerIndex < 0 || !segments[providerIndex + 2]) {
    return null;
  }
  return `${segments[providerIndex + 1]}/${segments[providerIndex + 2]}`;
}

function fallbackResourceType(kind: VnetGraphNodeKind): string {
  return Object.entries(SUPPORTED_RESOURCE_KINDS)
    .find(([, supportedKind]) => supportedKind === kind)?.[0]
    ?? 'Microsoft.Network/virtualNetworks';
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
