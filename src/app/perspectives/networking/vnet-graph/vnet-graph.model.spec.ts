import {
  AzureResourceDetail,
  NetworkTopology
} from '@services/azure/resource-graph.service';
import { buildVnetGraph, buildVnetGraphLayout } from './vnet-graph.model';

describe('VNet graph model', () => {
  const vnetId = '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/virtualNetworks/hub';
  const remoteVnetId = '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/virtualNetworks/spoke';
  const subnetAId = `${vnetId}/subnets/app`;
  const subnetBId = `${vnetId}/subnets/data`;
  const nsgId = '/subscriptions/test/resourceGroups/sec/providers/Microsoft.Network/networkSecurityGroups/shared';
  const routeId = '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/routeTables/missing';
  const peeringId = `${vnetId}/virtualNetworkPeerings/to-spoke`;
  const loadBalancerId = '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/loadBalancers/edge';

  const topology: NetworkTopology = {
    id: vnetId,
    name: 'hub',
    resourceGroup: 'net',
    location: 'westeurope',
    addressPrefixes: ['10.0.0.0/16'],
    peerings: [{
      name: 'to-spoke',
      resource: {
        id: peeringId,
        name: 'to-spoke',
        type: 'Microsoft.Network/virtualNetworks/virtualNetworkPeerings',
        properties: { peeringState: 'Connected', remoteVirtualNetwork: { id: remoteVnetId } }
      },
      remoteVirtualNetworkId: remoteVnetId,
      remoteVirtualNetworkName: 'spoke',
      peeringState: 'Connected'
    }],
    backendLoadBalancers: [{
      id: loadBalancerId,
      name: 'edge',
      type: 'Microsoft.Network/loadBalancers'
    }],
    subnets: [
      {
        name: 'app',
        resource: { id: subnetAId, name: 'app', type: 'Microsoft.Network/virtualNetworks/subnets' },
        addressPrefixes: ['10.0.1.0/24'],
        networkSecurityGroupId: nsgId,
        networkSecurityGroupName: 'shared',
        routeTableId: null,
        natGateway: null,
        delegations: ['Microsoft.Web/serverFarms'],
        serviceEndpoints: ['Microsoft.Storage'],
        privateEndpoints: [],
        networkInterfaces: [],
        loadBalancers: [],
        gateways: []
      },
      {
        name: 'data',
        resource: { id: subnetBId, name: 'data', type: 'Microsoft.Network/virtualNetworks/subnets' },
        addressPrefixes: ['10.0.2.0/24'],
        networkSecurityGroupId: nsgId,
        networkSecurityGroupName: 'shared',
        routeTableId: routeId,
        routeTableName: 'missing',
        natGateway: null,
        delegations: [],
        serviceEndpoints: [],
        privateEndpoints: [{
          id: '/subscriptions/test/resourceGroups/private/providers/Microsoft.Network/privateEndpoints/storage',
          name: 'storage',
          resourceGroup: 'private',
          networkInterfaces: [{
            id: '/subscriptions/test/resourceGroups/private/providers/Microsoft.Network/networkInterfaces/pe-nic',
            name: 'pe-nic',
            resourceGroup: 'private',
            virtualMachine: null,
            privateIpAddresses: ['10.0.2.5']
          }]
        }],
        networkInterfaces: [],
        loadBalancers: [{
          id: loadBalancerId,
          name: 'edge',
          resourceGroup: 'net',
          type: 'Microsoft.Network/loadBalancers',
          frontends: [{ name: 'private', privateIpAddress: '10.0.2.10' }]
        }],
        gateways: []
      }
    ]
  };

  const inventory: AzureResourceDetail[] = [
    { id: vnetId, name: 'hub', type: 'Microsoft.Network/virtualNetworks', resourceGroup: 'net' },
    { id: remoteVnetId, name: 'spoke', type: 'Microsoft.Network/virtualNetworks', resourceGroup: 'net' },
    { id: nsgId, name: 'shared', type: 'Microsoft.Network/networkSecurityGroups', resourceGroup: 'sec' },
    { id: loadBalancerId, name: 'edge', type: 'Microsoft.Network/loadBalancers', resourceGroup: 'net' },
    {
      id: '/subscriptions/test/resourceGroups/private/providers/Microsoft.Network/privateEndpoints/storage',
      name: 'storage',
      type: 'Microsoft.Network/privateEndpoints',
      resourceGroup: 'private'
    },
    {
      id: '/subscriptions/test/resourceGroups/private/providers/Microsoft.Network/networkInterfaces/pe-nic',
      name: 'pe-nic',
      type: 'Microsoft.Network/networkInterfaces',
      resourceGroup: 'private'
    }
  ];

  it('keeps peering metadata while omitting peer target VNets from the graph', () => {
    const graph = buildVnetGraph(topology, inventory);
    const peering = graph.nodes.find((node) => node.resourceId === peeringId);
    const remote = graph.nodes.find((node) => node.resourceId === remoteVnetId);

    expect(peering?.summary).toContain('State: Connected');
    expect(remote).toBeUndefined();
    expect(graph.edges.some((edge) => edge.kind === 'peers-with')).toBeFalse();
  });

  it('keeps a shared resource as one node with an edge from each subnet', () => {
    const graph = buildVnetGraph(topology, inventory);
    const sharedNodes = graph.nodes.filter((node) => node.resourceId === nsgId);
    const subnetIds = new Set(graph.edges
      .filter((edge) => edge.target === sharedNodes[0]?.id)
      .map((edge) => edge.source));

    expect(sharedNodes.length).toBe(1);
    expect(subnetIds).toEqual(new Set([
      `resource:${subnetAId.toLowerCase()}`,
      `resource:${subnetBId.toLowerCase()}`
    ]));
  });

  it('keeps one shared NAT Gateway node connected to all three subnets', () => {
    const natGatewayId = '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/natGateways/shared';
    const subnets = Array.from({ length: 3 }, (_, index) => ({
      ...topology.subnets[0],
      name: `nat-subnet-${index + 1}`,
      resource: {
        ...topology.subnets[0].resource,
        id: `${vnetId}/subnets/nat-subnet-${index + 1}`,
        name: `nat-subnet-${index + 1}`
      },
      addressPrefixes: [`10.0.${index + 10}.0/24`],
      networkSecurityGroupId: null,
      networkSecurityGroupName: null,
      natGateway: {
        id: natGatewayId,
        name: 'shared-nat',
        resourceGroup: 'net'
      }
    }));
    const graph = buildVnetGraph({ ...topology, subnets }, [
      ...inventory,
      {
        id: natGatewayId,
        name: 'shared-nat',
        type: 'Microsoft.Network/natGateways',
        resourceGroup: 'net'
      }
    ]);
    const natNodes = graph.nodes.filter((node) => node.resourceId === natGatewayId);
    const natEdges = graph.edges.filter((edge) => edge.target === natNodes[0]?.id);
    const layout = buildVnetGraphLayout(graph);

    expect(natNodes.length).toBe(1);
    expect(natEdges.length).toBe(3);
    expect(new Set(natEdges.map((edge) => edge.source)).size).toBe(3);
    expect(layout.nodes.filter((node) => node.resourceId === natGatewayId).length).toBe(1);
  });

  it('marks a missing supported association as unresolved and keeps its ARM ID', () => {
    const graph = buildVnetGraph(topology, inventory);
    const unresolved = graph.nodes.find((node) => node.resourceId === routeId);

    expect(unresolved?.kind).toBe('unresolved');
    expect(unresolved?.unresolved).toBeTrue();
    expect(unresolved?.summary).toContain('Unresolved route table reference');
  });

  it('keeps frontend and backend load balancer associations distinct', () => {
    const graph = buildVnetGraph(topology, inventory);
    const loadBalancer = graph.nodes.find((node) => node.resourceId === loadBalancerId);
    const edges = graph.edges.filter((edge) => edge.target === loadBalancer?.id);

    expect(edges.map((edge) => edge.kind)).toContain('associated-with');
    expect(edges.map((edge) => edge.kind)).toContain('backend-association');
    expect(loadBalancer?.summary).toContain('private · 10.0.2.10');
    expect(loadBalancer?.summary).toContain('Backend association with this VNet');
  });

  it('builds stable bus and balanced subnet lane positions without changing source data', () => {
    const before = JSON.stringify(topology);
    const graph = buildVnetGraph(topology, inventory);
    const first = buildVnetGraphLayout(graph);
    const second = buildVnetGraphLayout(buildVnetGraph(topology, inventory));
    const subnetPositions = first.nodes.filter((node) => node.kind === 'subnet');

    expect(first).toEqual(second);
    expect(first.nodes.find((node) => node.id === graph.rootId)?.x).toBeLessThan(420);
    expect(new Set(subnetPositions.map((node) => node.y)).size).toBe(2);
    expect(first.busY).toBe(first.height / 2);
    expect(subnetPositions.every((node) => node.y < first.busY || node.y > first.busY)).toBeTrue();
    expect(JSON.stringify(topology)).toBe(before);
  });

  it('places each subnet resource outside its lane from the central VNet bus', () => {
    const graph = buildVnetGraph(topology, inventory);
    const layout = buildVnetGraphLayout(graph);
    const app = layout.nodes.find((node) => node.resourceId === subnetAId)!;
    const nsgEdge = graph.edges.find((edge) => edge.source === app.id && edge.kind === 'associated-with')!;
    const nsg = layout.nodes.find((node) => node.id === nsgEdge.target)!;

    expect(app.y).toBeLessThan(layout.busY);
    expect(nsg.y).toBeLessThan(layout.busY);
    expect(Math.abs(nsg.y - layout.busY)).toBeGreaterThan(Math.abs(app.y - layout.busY));
  });

  it('places peerings to the left of the VNet and stacks multiple peerings vertically', () => {
    const secondPeeringId = `${vnetId}/virtualNetworkPeerings/to-hub`;
    const graph = buildVnetGraph({
      ...topology,
      peerings: [
        ...topology.peerings,
        {
          name: 'to-hub',
          resource: {
            id: secondPeeringId,
            name: 'to-hub',
            type: 'Microsoft.Network/virtualNetworks/virtualNetworkPeerings',
            properties: { peeringState: 'Connected' }
          },
          remoteVirtualNetworkId: '/subscriptions/test/resourceGroups/net/providers/Microsoft.Network/virtualNetworks/other',
          remoteVirtualNetworkName: 'other',
          peeringState: 'Connected'
        }
      ]
    }, inventory);
    const layout = buildVnetGraphLayout(graph);
    const vnet = layout.nodes.find((node) => node.kind === 'vnet')!;
    const peerings = layout.nodes.filter((node) => node.kind === 'peering');

    expect(peerings.length).toBe(2);
    expect(peerings.every((node) => node.x + node.width / 2 < vnet.x - vnet.width / 2)).toBeTrue();
    expect(peerings[0].y).not.toBe(peerings[1].y);
    expect(layout.busStartX).toBe(vnet.x + vnet.width / 2);
    expect(graph.nodes.some((node) => node.resourceId.endsWith('/other'))).toBeFalse();
  });

  it('sizes subnet cards from visible address content rather than hidden metadata', () => {
    const withMetadata = buildVnetGraph(topology, inventory);
    const withoutMetadata = buildVnetGraph({
      ...topology,
      subnets: topology.subnets.map((subnet) => ({
        ...subnet,
        delegations: [],
        serviceEndpoints: []
      }))
    }, inventory);
    const subnetAWithMetadata = buildVnetGraphLayout(withMetadata).nodes.find(
      (node) => node.resourceId === subnetAId
    );
    const subnetAWithoutMetadata = buildVnetGraphLayout(withoutMetadata).nodes.find(
      (node) => node.resourceId === subnetAId
    );

    expect(subnetAWithMetadata?.height).toBe(subnetAWithoutMetadata?.height);
  });

  it('collapses only the private endpoint view while preserving graph resources and relationships', () => {
    const secondEndpointId = '/subscriptions/test/resourceGroups/private/providers/Microsoft.Network/privateEndpoints/queue';
    const groupedTopology = {
      ...topology,
      subnets: topology.subnets.map((subnet) => subnet.name !== 'data' ? subnet : {
        ...subnet,
        privateEndpoints: [
          ...subnet.privateEndpoints,
          {
            id: secondEndpointId,
            name: 'queue',
            resourceGroup: 'private',
            networkInterfaces: []
          }
        ]
      })
    };
    const graph = buildVnetGraph(groupedTopology, [
      ...inventory,
      {
        id: secondEndpointId,
        name: 'queue',
        type: 'Microsoft.Network/privateEndpoints',
        resourceGroup: 'private'
      }
    ]);
    const dataSubnetId = graph.nodes.find((node) => node.label === 'data')!.id;
    const expandedLayout = buildVnetGraphLayout(graph);
    const collapsedLayout = buildVnetGraphLayout(graph, new Set([dataSubnetId]));
    const group = collapsedLayout.privateEndpointGroups.find((candidate) =>
      candidate.subnetId === dataSubnetId
    );

    expect(group?.count).toBe(2);
    expect(group?.collapsed).toBeTrue();
    const secondEndpointNodeId = graph.nodes.find((node) => node.resourceId === secondEndpointId)!.id;
    expect(collapsedLayout.hiddenNodeIds).toContain(secondEndpointNodeId);
    expect(graph.nodes.some((node) => node.resourceId === secondEndpointId)).toBeTrue();
    expect(collapsedLayout.edges).toEqual(graph.edges);
    expect(collapsedLayout.height).toBeLessThan(expandedLayout.height);
  });

  it('expands a large graph canvas and keeps every card inside its scroll dimensions', () => {
    const subnets = Array.from({ length: 12 }, (_, index) => ({
      ...topology.subnets[0],
      name: `lane-${index}`,
      resource: {
        ...topology.subnets[0].resource,
        id: `${vnetId}/subnets/lane-${index}`,
        name: `lane-${index}`
      },
      addressPrefixes: [`10.0.${index}.0/24`],
      networkInterfaces: [{
        id: `/subscriptions/test/resourceGroups/compute/providers/Microsoft.Network/networkInterfaces/nic-${index}`,
        name: `nic-${index}`,
        resourceGroup: 'compute',
        virtualMachine: null,
        privateIpAddresses: [`10.0.${index}.4`]
      }]
    }));
    const graph = buildVnetGraph({ ...topology, subnets }, inventory);
    const layout = buildVnetGraphLayout(graph);

    expect(layout.width).toBeGreaterThan(1320);
    expect(layout.height).toBeGreaterThan(1000);
    expect(layout.nodes.every((node) => node.y - node.height / 2 > 0)).toBeTrue();
    expect(layout.nodes.every((node) => node.y + node.height / 2 < layout.height)).toBeTrue();
  });
});
