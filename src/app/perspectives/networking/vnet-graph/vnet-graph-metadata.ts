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

export interface VnetGraphKindMetadata {
  kind: VnetGraphNodeKind;
  legendLabel: string;
  referenceLabel: string;
  iconType: string;
  supportedArmType?: string;
}

/** Single source of truth for graph node kinds, labels, icons, ARM types, and legend order. */
export const VNET_GRAPH_KIND_METADATA: readonly VnetGraphKindMetadata[] = [
  {
    kind: 'vnet',
    legendLabel: 'VNet',
    referenceLabel: 'VNet',
    iconType: 'Microsoft.Network/virtualNetworks',
    supportedArmType: 'microsoft.network/virtualnetworks'
  },
  {
    kind: 'subnet',
    legendLabel: 'Subnet',
    referenceLabel: 'subnet',
    iconType: 'Microsoft.Network/virtualNetworks/subnets'
  },
  {
    kind: 'networkSecurityGroup',
    legendLabel: 'NSG',
    referenceLabel: 'NSG',
    iconType: 'Microsoft.Network/networkSecurityGroups',
    supportedArmType: 'microsoft.network/networksecuritygroups'
  },
  {
    kind: 'routeTable',
    legendLabel: 'Route table',
    referenceLabel: 'route table',
    iconType: 'Microsoft.Network/routeTables',
    supportedArmType: 'microsoft.network/routetables'
  },
  {
    kind: 'natGateway',
    legendLabel: 'NAT Gateway',
    referenceLabel: 'NAT Gateway',
    iconType: 'Microsoft.Network/natGateways',
    supportedArmType: 'microsoft.network/natgateways'
  },
  {
    kind: 'privateEndpoint',
    legendLabel: 'Private endpoint',
    referenceLabel: 'private endpoint',
    iconType: 'Microsoft.Network/privateEndpoints',
    supportedArmType: 'microsoft.network/privateendpoints'
  },
  {
    kind: 'networkInterface',
    legendLabel: 'NIC',
    referenceLabel: 'NIC',
    iconType: 'Microsoft.Network/networkInterfaces',
    supportedArmType: 'microsoft.network/networkinterfaces'
  },
  {
    kind: 'vmReference',
    legendLabel: 'VM reference',
    referenceLabel: 'VM reference',
    iconType: 'Microsoft.Compute/virtualMachines',
    supportedArmType: 'microsoft.compute/virtualmachines'
  },
  {
    kind: 'loadBalancer',
    legendLabel: 'Load balancer',
    referenceLabel: 'load balancer',
    iconType: 'Microsoft.Network/loadBalancers',
    supportedArmType: 'microsoft.network/loadbalancers'
  },
  {
    kind: 'virtualNetworkGateway',
    legendLabel: 'Virtual network gateway',
    referenceLabel: 'virtual network gateway',
    iconType: 'Microsoft.Network/virtualNetworkGateways',
    supportedArmType: 'microsoft.network/virtualnetworkgateways'
  },
  {
    kind: 'applicationGateway',
    legendLabel: 'Application gateway',
    referenceLabel: 'application gateway',
    iconType: 'Microsoft.Network/applicationGateways',
    supportedArmType: 'microsoft.network/applicationgateways'
  },
  {
    kind: 'azureFirewall',
    legendLabel: 'Azure Firewall',
    referenceLabel: 'Azure Firewall',
    iconType: 'Microsoft.Network/azureFirewalls',
    supportedArmType: 'microsoft.network/azurefirewalls'
  },
  {
    kind: 'bastion',
    legendLabel: 'Bastion',
    referenceLabel: 'Bastion',
    iconType: 'Microsoft.Network/bastionHosts',
    supportedArmType: 'microsoft.network/bastionhosts'
  },
  {
    kind: 'peering',
    legendLabel: 'VNet peering',
    referenceLabel: 'VNet peering',
    iconType: 'Microsoft.Network/virtualNetworks/virtualNetworkPeerings',
    supportedArmType: 'microsoft.network/virtualnetworks/virtualnetworkpeerings'
  },
  {
    kind: 'unresolved',
    legendLabel: 'Unresolved reference',
    referenceLabel: 'resource',
    iconType: 'Microsoft.Network/virtualNetworks'
  }
];

export const VNET_GRAPH_KIND_ORDER: readonly VnetGraphNodeKind[] = VNET_GRAPH_KIND_METADATA
  .map((entry) => entry.kind);

const METADATA_BY_KIND = new Map<VnetGraphNodeKind, VnetGraphKindMetadata>(
  VNET_GRAPH_KIND_METADATA.map((entry) => [entry.kind, entry])
);

const KIND_BY_ARM_TYPE = new Map<string, VnetGraphNodeKind>(
  VNET_GRAPH_KIND_METADATA
    .filter((entry): entry is VnetGraphKindMetadata & { supportedArmType: string } =>
      Boolean(entry.supportedArmType)
    )
    .map((entry) => [entry.supportedArmType, entry.kind])
);

/**
 * Resolves the graph node kind for a supported ARM resource type.
 *
 * @param resourceType Full ARM resource type.
 * @returns Matching graph node kind, or undefined when unsupported.
 */
export function vnetGraphKindForArmType(resourceType: string): VnetGraphNodeKind | undefined {
  return KIND_BY_ARM_TYPE.get(resourceType.trim().toLowerCase());
}

/**
 * Returns the display label for a resource kind shown in the graph legend.
 *
 * @param kind Graph node kind.
 * @returns Human-readable legend label.
 */
export function vnetGraphKindLegendLabel(kind: VnetGraphNodeKind): string {
  return METADATA_BY_KIND.get(kind)?.legendLabel ?? kind;
}

/**
 * Returns the lowercase reference label used in unresolved resource summaries.
 *
 * @param kind Graph node kind.
 * @returns Human-readable reference label.
 */
export function vnetGraphKindReferenceLabel(kind: VnetGraphNodeKind): string {
  return METADATA_BY_KIND.get(kind)?.referenceLabel ?? 'resource';
}

/**
 * Returns a canonical ARM resource type representing a graph node kind.
 *
 * @param kind Graph node kind.
 * @returns ARM resource type string used for icon lookup or fallback typing.
 */
export function vnetGraphKindIconType(kind: VnetGraphNodeKind): string {
  return METADATA_BY_KIND.get(kind)?.iconType ?? 'Microsoft.Network/virtualNetworks';
}

/**
 * Normalizes an ARM resource ID for case-insensitive matching.
 *
 * @param id ARM resource ID.
 * @returns Trimmed, lowercase resource ID without trailing slashes.
 */
export function normalizeResourceId(id: string): string {
  return id.trim().replace(/\/+$/, '').toLowerCase();
}

/**
 * Returns the final path segment of an ARM resource ID.
 *
 * @param id ARM resource ID.
 * @returns Resource name segment, or the input string when no segments exist.
 */
export function lastResourceIdSegment(id: string): string {
  return id.split('/').filter(Boolean).at(-1) ?? id;
}
