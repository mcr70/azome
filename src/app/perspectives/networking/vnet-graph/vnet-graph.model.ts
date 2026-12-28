import {
  AzureResourceDetail,
  NetworkResourceReference,
  NetworkTopology,
  NetworkTypedResourceReference
} from '@services/azure/resource-graph.service';
import {
  lastResourceIdSegment,
  normalizeResourceId,
  VNET_GRAPH_KIND_ORDER,
  vnetGraphKindForArmType,
  vnetGraphKindIconType,
  vnetGraphKindLegendLabel,
  vnetGraphKindReferenceLabel,
  VnetGraphNodeKind
} from './vnet-graph-metadata';

export type { VnetGraphNodeKind } from './vnet-graph-metadata';
export {
  normalizeResourceId,
  VNET_GRAPH_KIND_ORDER,
  vnetGraphKindIconType,
  vnetGraphKindLegendLabel
} from './vnet-graph-metadata';
export type {
  VnetGraphClusterLayout,
  VnetGraphLane,
  VnetGraphLayout,
  VnetGraphPosition,
  VnetGraphPrivateEndpointGroupPosition,
  VnetGraphPrivateEndpointItem
} from './vnet-graph-layout';
export { buildVnetGraphLayout } from './vnet-graph-layout';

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
  clusterId?: string;
  sharedVnetCount?: number;
  sharedVnetNames?: string[];
  privateEndpointTarget?: string;
  privateEndpointStatus?: string;
}

export interface VnetGraphEdge {
  id: string;
  source: string;
  target: string;
  kind: VnetGraphEdgeKind;
}

export interface VnetGraphCluster {
  id: string;
  vnetId: string;
  vnetNodeId: string;
  name: string;
}

export interface VnetGraph {
  rootId: string;
  rootIds: string[];
  clusters: VnetGraphCluster[];
  nodes: VnetGraphNode[];
  edges: VnetGraphEdge[];
  uniqueResourceCount: number;
  presentKinds: VnetGraphNodeKind[];
}

type AddGraphNode = (
  resourceId: string,
  label: string,
  kind: VnetGraphNodeKind,
  summary: string,
  unresolved?: boolean,
  resourceType?: string,
  metadata?: Pick<VnetGraphNode, 'privateEndpointTarget' | 'privateEndpointStatus'>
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
  return buildMultiVnetGraph([topology], inventory);
}

/**
 * Builds one combined multi-VNet graph where each VNet owns an independent cluster.
 * Resources shared across multiple VNets appear as local occurrences marked as shared,
 * while a resource shared only by subnets inside one VNet stays a single node.
 *
 * @param topologies Selected VNet topologies.
 * @param inventory Resources already loaded for the Networking perspective.
 * @returns Combined graph with cluster metadata, unique resource count, and present kinds.
 */
export function buildMultiVnetGraph(
  topologies: readonly NetworkTopology[],
  inventory: readonly AzureResourceDetail[]
): VnetGraph {
  const resourcesById = new Map(
    inventory.map((resource) => [normalizeResourceId(resource.id), resource])
  );
  const nodes = new Map<string, VnetGraphNode>();
  const edges = new Map<string, VnetGraphEdge>();
  const clusters: VnetGraphCluster[] = [];
  const vnetNodeIdByVnetId = new Map<string, string>();
  const useClusterPrefix = topologies.length > 1;
  const uniqueTopologies = dedupeTopologies(topologies).sort((left, right) =>
    left.name.localeCompare(right.name) || left.id.localeCompare(right.id)
  );

  for (const topology of uniqueTopologies) {
    const clusterId = normalizeResourceId(topology.id);
    const vnetNodeId = addTopologyCluster(
      topology,
      clusterId,
      useClusterPrefix,
      resourcesById,
      nodes,
      edges
    );
    clusters.push({ id: clusterId, vnetId: topology.id, vnetNodeId, name: topology.name });
    vnetNodeIdByVnetId.set(clusterId, vnetNodeId);
  }

  addInScopePeeringEdges(uniqueTopologies, vnetNodeIdByVnetId, edges);
  const annotatedNodes = annotateSharedResources([...nodes.values()], clusters);
  const uniqueResourceCount = new Set(
    annotatedNodes.map((node) => normalizeResourceId(node.resourceId))
  ).size;
  const presentKindSet = new Set(annotatedNodes.map((node) => node.kind));
  const presentKinds = VNET_GRAPH_KIND_ORDER.filter((kind) => presentKindSet.has(kind));

  return {
    rootId: clusters[0]?.vnetNodeId ?? '',
    rootIds: clusters.map((cluster) => cluster.vnetNodeId),
    clusters,
    nodes: annotatedNodes,
    edges: [...edges.values()].sort((left, right) => left.id.localeCompare(right.id)),
    uniqueResourceCount,
    presentKinds
  };
}

/**
 * Compares two graph nodes deterministically by label and ARM resource ID.
 *
 * @param left First graph node.
 * @param right Second graph node.
 * @returns Sort comparison value.
 */
export function compareVnetGraphNodes(left: VnetGraphNode, right: VnetGraphNode): number {
  return left.label.localeCompare(right.label) || left.resourceId.localeCompare(right.resourceId);
}

/**
 * Adds inter-VNet peering edges only when both endpoint VNets are present in the graph scope.
 *
 * @param topologies Unique topologies in scope.
 * @param vnetNodeIdByVnetId Map from normalized VNet ID to cluster root node ID.
 * @param edges Accumulated graph edge map.
 */
function addInScopePeeringEdges(
  topologies: readonly NetworkTopology[],
  vnetNodeIdByVnetId: Map<string, string>,
  edges: Map<string, VnetGraphEdge>
): void {
  const addedPeeringPairs = new Set<string>();
  for (const topology of topologies) {
    const sourceVnetId = normalizeResourceId(topology.id);
    if (!vnetNodeIdByVnetId.has(sourceVnetId)) {
      continue;
    }
    for (const peering of topology.peerings) {
      const remoteVnetId = peering.remoteVirtualNetworkId
        ? normalizeResourceId(peering.remoteVirtualNetworkId)
        : '';
      if (!remoteVnetId || remoteVnetId === sourceVnetId || !vnetNodeIdByVnetId.has(remoteVnetId)) {
        continue;
      }
      const [firstId, secondId] = [sourceVnetId, remoteVnetId].sort();
      const pairKey = `${firstId}<->${secondId}`;
      if (addedPeeringPairs.has(pairKey)) {
        continue;
      }
      addedPeeringPairs.add(pairKey);
      const firstNodeId = vnetNodeIdByVnetId.get(firstId)!;
      const secondNodeId = vnetNodeIdByVnetId.get(secondId)!;
      const edgeId = `edge:peers-with:${firstNodeId}:${secondNodeId}`;
      edges.set(edgeId, { id: edgeId, source: firstNodeId, target: secondNodeId, kind: 'peers-with' });
    }
  }
}

/**
 * Marks nodes whose normalized ARM resource ID appears in more than one VNet cluster.
 *
 * @param nodes Raw graph node occurrences.
 * @param clusters VNet clusters in scope.
 * @returns Deterministically sorted nodes with shared VNet metadata attached.
 */
function annotateSharedResources(
  nodes: readonly VnetGraphNode[],
  clusters: readonly VnetGraphCluster[]
): VnetGraphNode[] {
  const clustersByResourceId = new Map<string, Set<string>>();
  const clusterNameById = new Map(clusters.map((cluster) => [cluster.id, cluster.name]));

  for (const node of nodes) {
    if (!node.clusterId) {
      continue;
    }
    const normalizedResourceId = normalizeResourceId(node.resourceId);
    const set = clustersByResourceId.get(normalizedResourceId) ?? new Set<string>();
    set.add(node.clusterId);
    clustersByResourceId.set(normalizedResourceId, set);
  }

  return nodes.map((node) => {
    const sharingClusters = clustersByResourceId.get(normalizeResourceId(node.resourceId));
    if (!sharingClusters || sharingClusters.size <= 1) {
      return node;
    }
    const otherVnetNames = [...sharingClusters]
      .filter((id) => id !== node.clusterId)
      .map((id) => clusterNameById.get(id) ?? id)
      .sort((left, right) => left.localeCompare(right));
    return {
      ...node,
      sharedVnetCount: sharingClusters.size,
      sharedVnetNames: otherVnetNames
    };
  }).sort(compareVnetGraphNodes);
}

/**
 * Adds one VNet topology and all of its local associations to the graph maps.
 *
 * @param topology Source VNet topology.
 * @param clusterId Normalized VNet ID identifying this cluster.
 * @param useClusterPrefix Whether to scope occurrence IDs by cluster.
 * @param resourcesById Normalized inventory lookup.
 * @param nodes Accumulated node map.
 * @param edges Accumulated edge map.
 * @returns Node ID of the VNet root node in this cluster.
 */
function addTopologyCluster(
  topology: NetworkTopology,
  clusterId: string,
  useClusterPrefix: boolean,
  resourcesById: Map<string, AzureResourceDetail>,
  nodes: Map<string, VnetGraphNode>,
  edges: Map<string, VnetGraphEdge>
): string {
  const makeNodeId = (resourceId: string): string => {
    const normalized = normalizeResourceId(resourceId);
    return useClusterPrefix
      ? `cluster:${clusterId}:resource:${normalized}`
      : `resource:${normalized}`;
  };

  const addNode: AddGraphNode = (
    resourceId,
    label,
    kind,
    summary,
    unresolved = false,
    resourceType,
    metadata
  ): string => {
    const id = makeNodeId(resourceId);
    const existing = nodes.get(id);
    if (!existing) {
      nodes.set(id, {
        id,
        resourceId,
        resourceType: resourceType
          ?? resourcesById.get(normalizeResourceId(resourceId))?.type
          ?? resourceTypeFromId(resourceId)
          ?? vnetGraphKindIconType(kind),
        label,
        kind,
        summary,
        unresolved,
        clusterId,
        ...metadata
      });
    } else {
      const mergedSummary = [...new Set([
        ...existing.summary.split('\n'),
        ...summary.split('\n')
      ].map((value) => value.trim()).filter(Boolean))].join('\n');
      nodes.set(id, {
        ...existing,
        summary: mergedSummary,
        privateEndpointTarget: existing.privateEndpointTarget ?? metadata?.privateEndpointTarget,
        privateEndpointStatus: existing.privateEndpointStatus ?? metadata?.privateEndpointStatus
      });
    }
    return id;
  };

  const addEdge: AddGraphEdge = (source, target, kind): void => {
    const id = `edge:${kind}:${source}:${target}`;
    edges.set(id, { id, source, target, kind });
  };

  const addReference = (
    reference: NetworkResourceReference | NetworkTypedResourceReference,
    expectedKind: VnetGraphNodeKind,
    summary: string
  ): string => {
    const resource = resourcesById.get(normalizeResourceId(reference.id));
    if (!resource) {
      return addNode(
        reference.id,
        reference.name || lastResourceIdSegment(reference.id),
        'unresolved',
        `Unresolved ${vnetGraphKindReferenceLabel(expectedKind)} reference · ${reference.id}`,
        true,
        vnetGraphKindIconType(expectedKind)
      );
    }
    const resolvedKind = vnetGraphKindForArmType(resource.type);
    if (resolvedKind !== expectedKind) {
      return addNode(
        resource.id,
        resource.name || reference.name,
        'unresolved',
        `Unresolved ${vnetGraphKindReferenceLabel(expectedKind)} reference · loaded type ${resource.type}`,
        true,
        resource.type
      );
    }
    const peDetails = expectedKind === 'privateEndpoint' ? privateEndpointMetadata(resource) : undefined;
    return addNode(
      resource.id,
      resource.name || reference.name,
      resolvedKind,
      summaryFor(resource, summary),
      false,
      resource.type,
      peDetails
    );
  };

  const vnetNode = addNode(
    topology.id,
    topology.name,
    'vnet',
    [topology.addressPrefixes.join(', '), topology.resourceGroup, topology.location]
      .filter(Boolean)
      .join(' · '),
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
        name: subnet.networkSecurityGroupName ?? lastResourceIdSegment(subnet.networkSecurityGroupId)
      }, 'networkSecurityGroup', 'Network security group');
      addEdge(subnetNode, target, 'associated-with');
    }
    if (subnet.routeTableId) {
      const target = addReference({
        id: subnet.routeTableId,
        name: subnet.routeTableName ?? lastResourceIdSegment(subnet.routeTableId)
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
          Boolean(nic.unavailable),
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
      const kind = vnetGraphKindForArmType(gateway.type);
      if (!kind) {
        continue;
      }
      const target = addReference(gateway, kind, vnetGraphKindReferenceLabel(kind));
      addEdge(subnetNode, target, 'associated-with');
    }
  }

  for (const loadBalancer of topology.backendLoadBalancers) {
    const target = addReference(loadBalancer, 'loadBalancer', 'Backend association with this VNet');
    addEdge(vnetNode, target, 'backend-association');
  }

  return vnetNode;
}

function dedupeTopologies(topologies: readonly NetworkTopology[]): NetworkTopology[] {
  const unique = new Map<string, NetworkTopology>();
  for (const topology of topologies) {
    const key = normalizeResourceId(topology.id);
    if (!unique.has(key)) {
      unique.set(key, topology);
    }
  }
  return [...unique.values()];
}

function resourceTypeFromId(resourceId: string): string | null {
  const segments = resourceId.split('/').filter(Boolean);
  const providerIndex = segments.findIndex((segment) => segment.toLowerCase() === 'providers');
  if (providerIndex < 0 || !segments[providerIndex + 2]) {
    return null;
  }
  return `${segments[providerIndex + 1]}/${segments[providerIndex + 2]}`;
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
  const vmNode = addNode(vm.id, vm.name || lastResourceIdSegment(vm.id), 'vmReference', 'Linked virtual machine');
  addEdge(nicNode, vmNode, 'attached-to');
}

function privateEndpointMetadata(
  resource: AzureResourceDetail
): Pick<VnetGraphNode, 'privateEndpointTarget' | 'privateEndpointStatus'> {
  const connection = resource.properties?.privateLinkServiceConnections?.[0]?.properties
    ?? resource.properties?.manualPrivateLinkServiceConnections?.[0]?.properties;
  const targetId = connection?.privateLinkServiceId;
  const status = connection?.privateLinkServiceConnectionState?.status;
  return {
    privateEndpointTarget: typeof targetId === 'string' ? lastResourceIdSegment(targetId) : undefined,
    privateEndpointStatus: typeof status === 'string' ? status : undefined
  };
}

function summaryFor(resource: AzureResourceDetail, fallback: string): string {
  if (resource.type.toLowerCase() === 'microsoft.network/loadbalancers') {
    return fallback;
  }
  if (resource.type.toLowerCase() === 'microsoft.network/privateendpoints') {
    const details = privateEndpointMetadata(resource);
    const metadata = [
      details.privateEndpointTarget ? `Target: ${details.privateEndpointTarget}` : '',
      details.privateEndpointStatus ? `Status: ${details.privateEndpointStatus}` : ''
    ].filter(Boolean);
    return [fallback, ...metadata].join(' · ');
  }
  return resource.resourceGroup ? `${fallback} · ${resource.resourceGroup}` : fallback;
}
