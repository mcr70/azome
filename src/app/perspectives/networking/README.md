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

## Categories and resources outside the topology

Categories is the intended inventory for supported network resources, including those
that cannot be placed in the VNet/subnet topology. It does not yet include every network
resource type; for example, NICs support topology but are not listed in Categories.
Categories includes public and private DNS zones and DNS Private Resolver. Resolver endpoint,
ruleset, forwarding-rule, and link resources stay in the DNS view, as do DNS record sets; these
resources are not assigned a topology role.

Keep the following cases distinct:

- **Independent of a VNet:** resources such as Front Door, public DNS zones, and Local
  Network Gateways can be in use without appearing under a VNet.
- **Unattached:** resources such as public IPs, NSGs, route tables, and NAT gateways
  can exist without an association. Their association rules differ by resource type.
- **Association unknown:** incomplete inventory, permissions, or missing relationship
  data can prevent an association from being resolved. This does not prove a resource
  is unattached.

A future **Unattached** filter or group in Categories should include a resource only when
its relevant associations can be checked reliably. Surface unknown cases separately;
do not label them orphaned or unused. Include currently unsupported resource types in the
inventory as their use cases and relationship data are established.

## DNS direction

The DNS view covers public and private zones, VNet links, resolver endpoints, and forwarding
rulesets. Resolver cards provide quick links to inbound and outbound endpoints, rulesets,
forwarding rules, and ruleset VNet links; each link opens the original resource in the standard
details pane. Resolver endpoints are child resources of a DNS resolver. Forwarding rulesets are
separate resources associated with outbound endpoints, and their rules and VNet links are child
resources of the ruleset.

DNS detail actions use the unmodified Resource Graph resource object for resolver-related
resources. The view derives relationships from ARM IDs and outbound-endpoint references without
rewriting the resource properties. Topology can provide a compact DNS summary or a link to this
view when a relationship is known, without embedding the full DNS inventory in VNet or subnet
groups. A configured VNet link alone does not verify name resolution.

## Topology: current foundation

The current VNet → subnet view includes peerings, subnet address prefixes, NSG and route
table associations, delegations, service endpoints, NAT gateways, private endpoints, network
interfaces with VM references, load balancers, VPN and Application Gateways, Azure Firewall,
and Bastion when their relationships are available.

## Expandable subnet groups

Each VNet contains full-width, expandable subnet groups. The compact header shows the subnet
name, address prefixes, attached resource counts, and counts of delegations and service endpoints.
While a subnet is collapsed, quick links open associated NSG, route table, and NAT gateway resources.
Expanding it replaces the quick links with resource cards for network controls, private endpoints,
network interfaces, load balancer frontends, and gateways or firewalls. Subnet settings are
available in the subnet's overview pane.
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

Private endpoint and NIC references are correlated using their full resource IDs, never their
names. A NIC linked to a private endpoint appears under its endpoint with its available
subnet-specific private IPs and VM reference; the NIC can still be selected and opened.
NICs without an unambiguous relationship remain in the separate network interface group.
When a referenced NIC is absent from the visible inventory, the known reference is marked
unavailable rather than silently omitted. Interface counts in the subnet heading count the
separate group; NICs shown under private endpoints are not counted twice.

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

- Internal load balancer frontends appear in the subnet they explicitly reference, with
  their names and private IPs when available. Multiple frontends can reference the same or
  different subnets.
- A public frontend and public IP do not place a load balancer in a subnet. When a visible
  backend relationship identifies a VNet, a VNet-level card describes that relationship
  without claiming that the frontend resides there. Otherwise the resource remains in Categories.
- Application Gateways, virtual network gateways, Azure Firewall, and Bastion appear under
  subnets referenced by their IP configurations. Local network gateways, virtual-hub firewalls,
  and other resources without a resolved subnet relationship remain in Categories.
- Subnet cards represent configured associations, not effective routes, connectivity or health.

Use Azure Resource Graph for inventory and association discovery, with pagination. Match
resources using normalized full resource IDs, not names. Scope is the configured
subscription and the caller's permissions; a known reference outside that scope can be
shown without claiming that the referenced resource was discovered. Lack of access can
also make the visible inventory incomplete. Resource details currently use Resource
Graph; on-demand ARM requests are a possible future option for information that Resource
Graph does not supply.

## Later phases

1. Add private endpoint target information and further useful IP details where available.
2. Expand connectivity relationships, such as VPN connections and other gateway types.
3. Add a DNS view for zones and VNet links, followed by private endpoint zone-group
   references and, if useful, record sets.
4. Evolve Graph using shared relationship data when appropriate. Keep effective routing,
   connectivity tests, and DNS resolution verification separate from the inventory.

Additional edge and private-connectivity views should be introduced only when concrete
use cases cannot be served by Topology and Categories.
