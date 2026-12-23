import type {
  NetworkGatewayReference,
  NetworkInterfaceReference,
  NetworkIpConfiguration,
  NetworkLoadBalancerReference,
  NetworkingInventoryResource,
  NetworkResourceReference,
  NetworkSubnet,
  NetworkTopology,
  PrivateEndpointReference
} from './resource-graph.service';

interface SubnetContext {
  subnet: NetworkSubnet;
  topology: NetworkTopology;
}

/**
 * Builds topology relationships from the paginated networking inventory.
 *
 * @param resources Resources visible in the configured subscription.
 * @returns Virtual networks with explicitly associated resources.
 */
export function buildNetworkTopologies(resources: NetworkingInventoryResource[]): NetworkTopology[] {
  if (resources.some((resource) => typeof resource.topologyRole !== 'string'
    || typeof resource.category !== 'string')) {
    throw new Error('Networking query results must include category and topologyRole.');
  }

  const subnetIndex = new Map<string, SubnetContext>();
  const topologies = resources
    .filter((resource) => resource.topologyRole === 'vnet')
    .map((resource) => toTopology(resource, subnetIndex));
  const endpoints = resources.filter((resource) => resource.topologyRole === 'privateEndpoint');
  const interfaces = resources.filter((resource) => resource.topologyRole === 'networkInterface');
  const loadBalancers = resources.filter((resource) => resource.topologyRole === 'loadBalancer');
  const gateways = resources.filter((resource) => resource.topologyRole === 'gateway');

  for (const endpoint of endpoints) {
    const context = subnetIndex.get(normalize(endpoint.properties?.subnet?.id));
    context?.subnet.privateEndpoints.push({ ...reference(endpoint), networkInterfaces: [] });
  }
  for (const networkInterface of interfaces) {
    for (const subnetId of subnetIds(networkInterface.properties?.ipConfigurations ?? [])) {
      subnetIndex.get(subnetId)?.subnet.networkInterfaces.push(toNetworkInterface(networkInterface, subnetId));
    }
  }

  correlateEndpointInterfaces(endpoints, interfaces, subnetIndex);
  associateGateways(gateways, subnetIndex);
  associateLoadBalancers(loadBalancers, interfaces, topologies, subnetIndex);

  return topologies;
}

/**
 * Maps one virtual network and indexes the subnets embedded in its inventory record.
 *
 * @param resource Virtual network inventory record.
 * @param subnetIndex Lookup populated with normalized subnet IDs.
 * @returns Virtual network topology.
 */
function toTopology(
  resource: NetworkingInventoryResource,
  subnetIndex: Map<string, SubnetContext>
): NetworkTopology {
  const topology: NetworkTopology = {
    id: resource.id,
    name: resource.name,
    resourceGroup: resource.resourceGroup,
    location: resource.location,
    addressPrefixes: resource.properties?.addressSpace?.addressPrefixes ?? [],
    subnets: [],
    peerings: (resource.properties?.virtualNetworkPeerings ?? []).map((peering) => ({
      name: peering.name,
      resource: {
        ...peering,
        id: peering.id ?? `${resource.id}/virtualNetworkPeerings/${peering.name}`,
        type: 'Microsoft.Network/virtualNetworks/virtualNetworkPeerings',
        resourceGroup: resource.resourceGroup
      },
      remoteVirtualNetworkId: peering.properties.remoteVirtualNetwork?.id ?? null,
      remoteVirtualNetworkName: resourceName(peering.properties.remoteVirtualNetwork?.id),
      peeringState: peering.properties.peeringState ?? null
    })),
    backendLoadBalancers: []
  };

  for (const subnet of resource.properties?.subnets ?? []) {
    const subnetId = subnet.id ?? `${resource.id}/subnets/${subnet.name}`;
    const natGatewayId = subnet.properties.natGateway?.id;
    const mapped: NetworkSubnet = {
      name: subnet.name,
      resource: {
        ...subnet,
        id: subnetId,
        type: 'Microsoft.Network/virtualNetworks/subnets',
        resourceGroup: resource.resourceGroup
      },
      addressPrefixes: subnet.properties.addressPrefixes
        ?? (subnet.properties.addressPrefix ? [subnet.properties.addressPrefix] : []),
      networkSecurityGroupId: subnet.properties.networkSecurityGroup?.id ?? null,
      networkSecurityGroupName: resourceName(subnet.properties.networkSecurityGroup?.id),
      routeTableId: subnet.properties.routeTable?.id ?? null,
      routeTableName: resourceName(subnet.properties.routeTable?.id),
      natGateway: natGatewayId
        ? { id: natGatewayId, name: resourceName(natGatewayId) ?? natGatewayId }
        : null,
      delegations: (subnet.properties.delegations ?? [])
        .map((delegation) => delegation.properties?.serviceName)
        .filter((name): name is string => !!name),
      serviceEndpoints: (subnet.properties.serviceEndpoints ?? [])
        .map((endpoint) => endpoint.service)
        .filter((service): service is string => !!service),
      privateEndpoints: [],
      networkInterfaces: [],
      loadBalancers: [],
      gateways: []
    };
    topology.subnets.push(mapped);
    subnetIndex.set(normalize(subnetId), { subnet: mapped, topology });
  }

  return topology;
}

/**
 * Associates NICs with private endpoints only when their explicit references agree.
 *
 * @param endpoints Private endpoints from the inventory.
 * @param interfaces Network interfaces from the inventory.
 * @param subnetIndex Known subnet contexts.
 */
function correlateEndpointInterfaces(
  endpoints: NetworkingInventoryResource[],
  interfaces: NetworkingInventoryResource[],
  subnetIndex: Map<string, SubnetContext>
): void {
  const ownersByInterface = new Map<string, Set<string>>();
  const interfacesById = new Map(interfaces.map((resource) => [normalize(resource.id), resource]));
  const referencedInterfaceIds = new Map<string, string>();
  const endpointsById = new Map<string, { subnetId: string; endpoint: PrivateEndpointReference }>();
  const attachedBySubnet = new Map<string, Set<string>>();

  for (const [subnetId, { subnet }] of subnetIndex) {
    for (const endpoint of subnet.privateEndpoints) {
      endpointsById.set(normalize(endpoint.id), { subnetId, endpoint });
    }
  }

  for (const endpoint of endpoints) {
    for (const nic of endpoint.properties?.networkInterfaces ?? []) {
      addToSet(ownersByInterface, normalize(nic.id), normalize(endpoint.id));
      if (nic.id) {
        referencedInterfaceIds.set(normalize(nic.id), nic.id);
      }
    }
  }
  for (const nic of interfaces) {
    addToSet(ownersByInterface, normalize(nic.id), normalize(nic.properties?.privateEndpoint?.id));
  }

  for (const [nicId, owners] of ownersByInterface) {
    if (owners.size !== 1) {
      continue;
    }
    const ownerId = owners.values().next().value;
    const context = ownerId ? endpointsById.get(ownerId) : undefined;
    const nic = interfacesById.get(nicId);
    if (!context) {
      continue;
    }
    if (!nic) {
      const id = referencedInterfaceIds.get(nicId);
      if (id) {
        context.endpoint.networkInterfaces.push({
          id,
          name: resourceName(id) ?? id,
          resourceGroup: /\/resourcegroups\/([^/]+)/i.exec(id)?.[1],
          virtualMachine: null,
          privateIpAddresses: [],
          unavailable: true
        });
      }
      continue;
    }
    const locations = subnetIds(nic.properties?.ipConfigurations ?? []);
    if (locations.size && !locations.has(context.subnetId)) {
      continue;
    }
    context.endpoint.networkInterfaces.push(toNetworkInterface(nic, context.subnetId));
    addToSet(attachedBySubnet, context.subnetId, nicId);
  }
  for (const [subnetId, attached] of attachedBySubnet) {
    const subnet = subnetIndex.get(subnetId)?.subnet;
    if (subnet) {
      subnet.networkInterfaces = subnet.networkInterfaces.filter((nic) => !attached.has(normalize(nic.id)));
    }
  }
}

/**
 * Associates gateway and firewall resources through their explicit subnet configurations.
 *
 * @param gateways Gateway and firewall inventory records.
 * @param subnetIndex Known subnet contexts.
 */
function associateGateways(
  gateways: NetworkingInventoryResource[],
  subnetIndex: Map<string, SubnetContext>
): void {
  for (const gateway of gateways) {
    const configurations = [
      ...(gateway.properties?.ipConfigurations ?? []),
      ...(gateway.properties?.gatewayIPConfigurations ?? []),
      ...(gateway.properties?.managementIpConfiguration ? [gateway.properties.managementIpConfiguration] : [])
    ];
    const gatewayRef: NetworkGatewayReference = { ...reference(gateway), type: gateway.type };

    for (const subnetId of subnetIds(configurations)) {
      subnetIndex.get(subnetId)?.subnet.gateways.push(gatewayRef);
    }
  }
}

/**
 * Associates load balancer frontends with subnets and backend-only relationships with VNets.
 *
 * @param loadBalancers Load balancer inventory records.
 * @param interfaces Network interfaces used to resolve backend configurations.
 * @param topologies Virtual networks in the inventory.
 * @param subnetIndex Known subnet contexts.
 */
function associateLoadBalancers(
  loadBalancers: NetworkingInventoryResource[],
  interfaces: NetworkingInventoryResource[],
  topologies: NetworkTopology[],
  subnetIndex: Map<string, SubnetContext>
): void {
  const networks = new Map(topologies.map((topology) => [normalize(topology.id), topology]));
  const loadBalancerIds = new Set(loadBalancers.map((resource) => normalize(resource.id)));
  const interfaceConfigurations = new Map<string, string>();
  const subnetIdsByPool = new Map<string, Set<string>>();
  const backendNetworksByLoadBalancer = new Map<string, Set<string>>();

  for (const nic of interfaces) {
    for (const configuration of nic.properties?.ipConfigurations ?? []) {
      const subnetId = normalize(configuration.properties?.subnet?.id);
      const configurationId = configuration.id
        ?? (configuration.name ? `${nic.id}/ipConfigurations/${configuration.name}` : undefined);
      if (configurationId && subnetId) {
        interfaceConfigurations.set(normalize(configurationId), subnetId);
      }
      for (const pool of configuration.properties?.loadBalancerBackendAddressPools ?? []) {
        addToSet(subnetIdsByPool, normalize(pool.id), subnetId);
        const loadBalancerId = /^(.*)\/backendaddresspools\/[^/]+$/.exec(normalize(pool.id))?.[1] ?? '';
        const topology = subnetIndex.get(subnetId)?.topology;
        if (loadBalancerIds.has(loadBalancerId) && topology) {
          addToSet(backendNetworksByLoadBalancer, loadBalancerId, normalize(topology.id));
        }
      }
    }
  }

  for (const loadBalancer of loadBalancers) {
    const frontendsBySubnet = new Map<string, NetworkLoadBalancerReference>();
    const frontendNetworks = new Set<string>();
    const backendNetworks = new Set(backendNetworksByLoadBalancer.get(normalize(loadBalancer.id)) ?? []);

    for (const frontend of loadBalancer.properties?.frontendIPConfigurations ?? []) {
      const subnetId = normalize(frontend.properties?.subnet?.id);
      const context = subnetIndex.get(subnetId);
      if (!context) {
        continue;
      }
      let item = frontendsBySubnet.get(subnetId);
      if (!item) {
        item = { ...reference(loadBalancer), type: loadBalancer.type, frontends: [] };
        frontendsBySubnet.set(subnetId, item);
        context.subnet.loadBalancers.push(item);
      }
      item.frontends.push({
        name: frontend.name ?? 'Frontend',
        privateIpAddress: frontend.properties?.privateIPAddress
      });
      frontendNetworks.add(normalize(context.topology.id));
    }

    for (const pool of loadBalancer.properties?.backendAddressPools ?? []) {
      const poolId = pool.id ?? (pool.name ? `${loadBalancer.id}/backendAddressPools/${pool.name}` : undefined);
      const poolSubnets = new Set(subnetIdsByPool.get(normalize(poolId)) ?? []);
      for (const configuration of pool.properties?.backendIPConfigurations ?? []) {
        const subnetId = interfaceConfigurations.get(normalize(configuration.id));
        if (subnetId) {
          poolSubnets.add(subnetId);
        }
      }
      for (const subnetId of poolSubnets) {
        const topology = subnetIndex.get(subnetId)?.topology;
        if (topology) {
          backendNetworks.add(normalize(topology.id));
        }
      }
      for (const address of pool.properties?.loadBalancerBackendAddresses ?? []) {
        const vnetId = normalize(address.properties?.virtualNetwork?.id);
        if (networks.has(vnetId)) {
          backendNetworks.add(vnetId);
        }
      }
    }

    for (const vnetId of backendNetworks) {
      if (!frontendNetworks.has(vnetId)) {
        networks.get(vnetId)?.backendLoadBalancers.push({
          ...reference(loadBalancer),
          type: loadBalancer.type
        });
      }
    }
  }
}

/**
 * Creates a NIC reference with its VM and subnet-specific private addresses.
 *
 * @param resource Network interface inventory record.
 * @param subnetId Normalized subnet ID.
 * @returns Network interface reference.
 */
function toNetworkInterface(
  resource: NetworkingInventoryResource,
  subnetId: string
): NetworkInterfaceReference {
  const vmId = resource.properties?.virtualMachine?.id;
  const privateIpAddresses = (resource.properties?.ipConfigurations ?? [])
    .filter((configuration) => {
      const id = normalize(configuration.properties?.subnet?.id);
      return !id || id === subnetId;
    })
    .map((configuration) => configuration.properties?.privateIPAddress)
    .filter((address): address is string => !!address);

  return {
    ...reference(resource),
    virtualMachine: vmId ? { id: vmId, name: resourceName(vmId) ?? vmId } : null,
    privateIpAddresses: [...new Set(privateIpAddresses)]
  };
}

/**
 * Finds all distinct subnet IDs in a collection of IP configurations.
 *
 * @param configurations Resource IP configurations.
 * @returns Normalized subnet IDs.
 */
function subnetIds(configurations: NetworkIpConfiguration[]): Set<string> {
  return new Set(configurations.map((configuration) => normalize(configuration.properties?.subnet?.id))
    .filter(Boolean));
}

/**
 * Produces a compact selectable reference to an inventory resource.
 *
 * @param resource Inventory resource.
 * @returns Its ID, name and resource group.
 */
function reference(resource: NetworkingInventoryResource): NetworkResourceReference {
  return { id: resource.id, name: resource.name, resourceGroup: resource.resourceGroup };
}

/**
 * Adds a nonempty value to the set indexed by a nonempty key.
 *
 * @param index Map of sets to update.
 * @param key Normalized map key.
 * @param value Normalized value.
 */
function addToSet(index: Map<string, Set<string>>, key: string, value: string): void {
  if (!key || !value) {
    return;
  }
  const values = index.get(key) ?? new Set<string>();
  values.add(value);
  index.set(key, values);
}

/**
 * Normalizes an ARM ID for case-insensitive relationship lookup.
 *
 * @param id ARM ID, if known.
 * @returns Normalized ID or empty text.
 */
function normalize(id: string | undefined): string {
  return (id ?? '').replace(/\/+$/, '').toLowerCase();
}

/**
 * Gets the final name segment of an ARM ID.
 *
 * @param id ARM ID, if known.
 * @returns Resource name or null.
 */
function resourceName(id: string | undefined): string | null {
  return id?.split('/').filter(Boolean).pop() ?? null;
}
