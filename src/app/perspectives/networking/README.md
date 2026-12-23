# Networking perspective

## Direction

The networking perspective answers different questions in separate views:

- **Topology:** how VNets, subnets, their settings, and attached resources relate.
- **Categories:** an inventory of supported network resource types, including resources
  without a visible subnet association. It is not yet a complete inventory.
- **DNS:** a future view of public and private zones, VNet links, and private endpoint
  relationships. A configured relationship does not prove that DNS resolution works.
- **Graph:** an experimental diagram of resource relationships, developed independently
  of the topology view.

Topology describes configured relationships, not effective routes, reachability, or
verified DNS resolution. A subnet association is not necessarily resource ownership.
Public IP addresses belong with the resources referencing them, not directly to a subnet.

## Topology: current foundation

The current VNet → subnet view includes peerings, subnet address prefixes, NSG and route
table associations, delegations, service endpoints, NAT gateways, private endpoints, and
network interfaces with VM references when available.

## Expandable subnet groups

Each VNet contains full-width, expandable subnet groups. The compact header shows the subnet
name, address prefixes, attached resource counts, and counts of delegations and service endpoints.
While a subnet is collapsed, quick links open associated NSG, route table, and NAT gateway resources.
Expanding it replaces the quick links with resource cards for network controls, private endpoints,
and network interfaces. Subnet settings are available in the subnet's overview pane.
Resource groups with at most ten entries are initially open; larger groups are initially closed.
Subnets themselves start closed.

The VNet and subnet details actions open the standard resource details pane. A peering link opens
the peering's own overview rather than the remote VNet. Subnet and peering overviews and JSON are
derived from the child objects embedded in the Resource Graph VNet result, not separate ARM
responses. Opening details for the subnet or an attached resource does not close its group.
Dialogs remain reserved for action-oriented workflows rather than subnet navigation.

Categories, Topology, and Graph share one paginated Resource Graph inventory query.
The query labels resources with their category and topology role; application code resolves
nested VNet subnets and potentially multiple NIC subnet references by full ID. The existing
flat declarative grouping cannot represent those nested and multi-subnet relationships.
NICs support topology without changing the existing Categories inventory. Details for resources
in the inventory use the cached query result; other references are fetched on demand.

### Private endpoints and network interfaces

As a future improvement, use explicit resource ID references to associate a private endpoint with its network
interface or interfaces; do not infer relationships from names. Display associated NICs
within the private endpoint entry instead of repeating them as independent items by default.
Keep each NIC accessible as an individual resource, and show other or unmatched NICs
separately. Counts should clearly indicate what they count.

Where the data is available, show useful context such as private IP addresses, private
endpoint targets, and VM references. Handle multiple IPs, missing relationships, and
unavailable details without guessing or hiding unmatched resources.

Topology filtering searches VNet, peering, subnet and attached-resource names, relevant types,
address prefixes, available resource groups, VNet location, and subnet settings. It retains the
matching VNet and subnet context; matching a subnet does not filter its individual cards. An
attached resource's details action opens the existing resource detail panel. Only show populated
groups; preserve the distinction between an absent association and data that could not be
loaded. Failed requests must be visible rather than presented as empty results. A resource
associated with multiple subnets may appear under each as a reference to the same resource.

The existing declarative resource overview configuration and shared components should be
reused where appropriate. The subnet overview combines multiple resources and relationships,
so it need not be forced into the single-resource overview configuration.

## Load balancers and connectivity

Load balancers are an essential part of topology and should be added after the compact
subnet overview:

- Show an internal load balancer's frontend in the subnet it explicitly references, with
  its name and private frontend IP when available.
- A public frontend and its public IP do not themselves place a load balancer in a subnet.
  Show it in VNet connectivity context when known backend relationships justify that
  association; otherwise it remains discoverable in Categories.
- Describe backend pools and their resources as backend relationships, not as evidence
  that the load balancer itself resides in each backend subnet. A load balancer may have
  multiple frontends, pools, and relevant subnet associations.
- If an association cannot be resolved or is outside the accessible scope, show the known
  reference or an unavailable state rather than inventing a relationship.

Consider a compact VNet-level **Connectivity / Edge** summary for load balancers, gateways,
and similar resources once their relationships are available. Application Gateway, Azure
Firewall, Bastion, and VPN gateways should likewise be placed according to actual
relationships. Configured relationships do not establish effective routing or health.

Use Azure Resource Graph for inventory and association discovery, with pagination. Match
resources using normalized full resource IDs, not names. Scope is the configured
subscription and the caller's permissions; a known reference outside that scope can be
shown without claiming that the referenced resource was discovered. Lack of access can
also make the visible inventory incomplete. Resource details currently use Resource
Graph; on-demand ARM requests are a possible future option for information that Resource
Graph does not supply.

## Later phases

1. Correlate private endpoints and network interfaces using explicit references and show
   useful associated IP and target information where available.
2. Add load balancer frontend and backend relationships, followed by other supported
   firewalls, gateways, Bastion, and connectivity resources.
3. Add a DNS view for zones and VNet links, followed by private endpoint zone-group
   references and, if useful, record sets.
4. Evolve Graph using shared relationship data when appropriate. Keep effective routing,
   connectivity tests, and DNS resolution verification separate from the inventory.

Additional edge and private-connectivity views should be introduced only when concrete
use cases cannot be served by Topology and Categories.
