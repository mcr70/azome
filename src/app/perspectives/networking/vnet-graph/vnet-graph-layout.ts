import type {
  VnetGraph,
  VnetGraphCluster,
  VnetGraphEdge,
  VnetGraphNode
} from './vnet-graph.model';
import { compareVnetGraphNodes } from './vnet-graph.model';

export interface VnetGraphPosition extends VnetGraphNode {
  x: number;
  y: number;
  height: number;
  width: number;
  laneSide: -1 | 0 | 1;
}

export interface VnetGraphLane {
  clusterId: string;
  subnetId: string;
  x: number;
  y: number;
  side: -1 | 1;
  branchTop: number;
  branchHeight: number;
}

export interface VnetGraphPrivateEndpointItem {
  nodeId: string;
  resourceId: string;
  name: string;
  target: string;
  status: string;
  resourceType: string;
  summary: string;
  unresolved: boolean;
}

export interface VnetGraphPrivateEndpointGroupPosition {
  id: string;
  clusterId: string;
  subnetId: string;
  collapsed: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  count: number;
  resourceIds: string[];
  memberNodeIds: string[];
  endpoints: VnetGraphPrivateEndpointItem[];
  edgeId: string;
}

export interface VnetGraphClusterLayout {
  id: string;
  vnetId: string;
  vnetNodeId: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  busY: number;
  busStartX: number;
  busEndX: number;
  lanes: VnetGraphLane[];
}

export interface VnetGraphLayout {
  rootId: string;
  clusters: VnetGraphClusterLayout[];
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

interface SingleClusterLayoutResult {
  nodes: VnetGraphPosition[];
  width: number;
  height: number;
  busY: number;
  busStartX: number;
  busEndX: number;
  lanes: VnetGraphLane[];
  hiddenNodeIds: string[];
  privateEndpointGroups: VnetGraphPrivateEndpointGroupPosition[];
}

/**
 * Places each VNet cluster with its horizontal subnet bus, stacked cleanly without overlap.
 *
 * @param graph Typed graph to position.
 * @param collapsedPrivateEndpointSubnetIds Subnet node IDs whose endpoint group starts collapsed.
 * @returns Positioned graph layout for a scrollable zoomed viewport.
 */
export function buildVnetGraphLayout(
  graph: VnetGraph,
  collapsedPrivateEndpointSubnetIds: ReadonlySet<string> = new Set()
): VnetGraphLayout {
  if (graph.clusters.length === 0) {
    return {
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
  }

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
    resources.sort(compareVnetGraphNodes);
  }

  const hasPeeringEdges = graph.edges.some((edge) => edge.kind === 'peers-with');
  const isMultiVnet = graph.clusters.length > 1;
  const clusterGap = 72;
  const outerMarginX = isMultiVnet ? (hasPeeringEdges ? 96 : 36) : 0;
  const outerMarginY = isMultiVnet ? 36 : 0;

  const allNodes: VnetGraphPosition[] = [];
  const allLanes: VnetGraphLane[] = [];
  const allHiddenNodeIds = new Set<string>();
  const allGroups: VnetGraphPrivateEndpointGroupPosition[] = [];
  const clusterLayouts: VnetGraphClusterLayout[] = [];
  let maxClusterWidth = 0;
  let currentY = outerMarginY;

  for (const cluster of graph.clusters) {
    const clusterNodes = graph.nodes.filter((node) =>
      node.clusterId ? node.clusterId === cluster.id : graph.clusters.length === 1
    );
    const layout = layoutSingleCluster(
      graph,
      cluster,
      clusterNodes,
      outgoing,
      collapsedPrivateEndpointSubnetIds
    );
    const offsetX = outerMarginX;
    const offsetY = currentY;
    const shiftedLanes = layout.lanes.map((lane) => ({
      ...lane,
      x: lane.x + offsetX,
      y: lane.y + offsetY,
      branchTop: lane.branchTop + offsetY
    }));

    for (const node of layout.nodes) {
      allNodes.push({ ...node, x: node.x + offsetX, y: node.y + offsetY });
    }
    for (const lane of shiftedLanes) {
      allLanes.push(lane);
    }
    for (const hiddenId of layout.hiddenNodeIds) {
      allHiddenNodeIds.add(hiddenId);
    }
    for (const group of layout.privateEndpointGroups) {
      allGroups.push({ ...group, x: group.x + offsetX, y: group.y + offsetY });
    }

    clusterLayouts.push({
      id: cluster.id,
      vnetId: cluster.vnetId,
      vnetNodeId: cluster.vnetNodeId,
      name: cluster.name,
      x: offsetX,
      y: offsetY,
      width: layout.width,
      height: layout.height,
      busY: layout.busY + offsetY,
      busStartX: layout.busStartX + offsetX,
      busEndX: layout.busEndX + offsetX,
      lanes: shiftedLanes
    });
    maxClusterWidth = Math.max(maxClusterWidth, layout.width);
    currentY += layout.height + clusterGap;
  }

  const totalWidth = maxClusterWidth + outerMarginX * (isMultiVnet ? 2 : 1);
  const totalHeight = currentY - clusterGap + outerMarginY;
  const firstCluster = clusterLayouts[0];

  return {
    rootId: graph.rootId,
    clusters: clusterLayouts,
    nodes: allNodes,
    edges: graph.edges,
    width: totalWidth,
    height: totalHeight,
    busY: firstCluster.busY,
    busStartX: firstCluster.busStartX,
    busEndX: firstCluster.busEndX,
    lanes: allLanes,
    hiddenNodeIds: [...allHiddenNodeIds],
    privateEndpointGroups: allGroups
  };
}

/**
 * Lays out one VNet cluster with its horizontal bus and balanced subnet lanes.
 *
 * @param graph Parent combined graph.
 * @param cluster Cluster metadata.
 * @param clusterNodes Nodes belonging to this cluster.
 * @param outgoing Outgoing association adjacency map.
 * @param collapsedPrivateEndpointSubnetIds Subnets whose PE group is currently collapsed.
 * @returns Local layout coordinates relative to the cluster origin.
 */
function layoutSingleCluster(
  graph: VnetGraph,
  cluster: VnetGraphCluster,
  clusterNodes: readonly VnetGraphNode[],
  outgoing: Map<string, VnetGraphNode[]>,
  collapsedPrivateEndpointSubnetIds: ReadonlySet<string>
): SingleClusterLayoutResult {
  const vnet = clusterNodes.find((node) => node.id === cluster.vnetNodeId);
  const subnets = clusterNodes.filter((node) => node.kind === 'subnet').sort(compareVnetGraphNodes);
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

  const peerings = clusterNodes.filter((node) => node.kind === 'peering').sort(compareVnetGraphNodes);
  peerings.forEach((peering, index) => {
    const gap = 122;
    const y = (index - (peerings.length - 1) / 2) * gap;
    positioned.set(peering.id, positionNode(peering, 125, y, 0));
  });

  subnets.forEach((subnet, index) => {
    const side: -1 | 1 = index % 2 === 0 ? -1 : 1;
    const x = busStartX + ((index + 1) * laneSpan) / (subnets.length + 1);
    const y = side * 185;
    lanes.push({ clusterId: cluster.id, subnetId: subnet.id, x, y, side, branchTop: 0, branchHeight: 0 });
    positioned.set(subnet.id, positionNode(subnet, x, y, side));

    const endpointNodes = (outgoing.get(subnet.id) ?? [])
      .filter(isPrivateEndpointNode)
      .sort(compareVnetGraphNodes);
    const hasGroup = endpointNodes.length > 1;
    const isCollapsed = hasGroup && collapsedPrivateEndpointSubnetIds.has(subnet.id);
    const groupMemberIds = hasGroup ? privateEndpointGroupMembers(graph, endpointNodes) : new Set<string>();
    const queue = (outgoing.get(subnet.id) ?? []).filter((node) => !groupMemberIds.has(node.id));
    const visited = new Set<string>([subnet.id]);
    let outwardDistance = 185 + nodeHeight(subnet) / 2 + 38;

    if (hasGroup) {
      const groupHeight = 84;
      const groupWidth = 224;
      const groupY = side * (outwardDistance + groupHeight / 2);
      const groupMemberNodes = clusterNodes.filter((node) => groupMemberIds.has(node.id));
      for (const member of groupMemberNodes) {
        hiddenNodeIds.add(member.id);
        positioned.set(member.id, {
          ...positionNode(member, x, groupY, side),
          width: 1,
          height: 1
        });
      }
      const endpoints: VnetGraphPrivateEndpointItem[] = endpointNodes.map((endpoint) => ({
        nodeId: endpoint.id,
        resourceId: endpoint.resourceId,
        name: endpoint.label,
        target: endpoint.privateEndpointTarget ?? '',
        status: endpoint.privateEndpointStatus ?? '',
        resourceType: endpoint.resourceType,
        summary: endpoint.summary,
        unresolved: endpoint.unresolved
      }));
      privateEndpointGroups.push({
        id: `pe-group:${subnet.id}`,
        clusterId: cluster.id,
        subnetId: subnet.id,
        collapsed: isCollapsed,
        x,
        y: groupY,
        width: groupWidth,
        height: groupHeight,
        count: endpointNodes.length,
        resourceIds: endpointNodes.map((node) => node.resourceId),
        memberNodeIds: [...groupMemberIds],
        endpoints,
        edgeId: `edge:pe-group:${subnet.id}`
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
      queue.push(...(outgoing.get(resource.id) ?? []).filter((node) => !groupMemberIds.has(node.id)));
    }
  });

  const unplaced = clusterNodes
    .filter((node) => !positioned.has(node.id))
    .sort(compareVnetGraphNodes);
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
  const shiftedGroups = privateEndpointGroups.map((group) => ({ ...group, y: group.y + busY }));

  return {
    nodes: shiftedNodes,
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
  const sharedBadgeHeight = (node.sharedVnetCount ?? 0) > 1 ? 24 : 0;
  return {
    ...node,
    x,
    y,
    height: nodeHeight(node) + sharedBadgeHeight,
    width: node.kind === 'vnet' ? 226 : 204,
    laneSide
  };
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
