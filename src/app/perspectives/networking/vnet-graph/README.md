# VNet-scoped Graph

## Goal and scope

Add a bus/lane graph for one selected VNet in the Networking perspective. It should make
the same VNet, subnet, and associated-resource information visible as the existing
Topology view, in a compact visual form. It must not become a subscription-wide graph.

Keep the existing **Graph** tab and its current behavior. The new view is entered from a
specific VNet using a clear **Open VNet graph** action. Closing the view returns to the
previous Networking view and preserves its filter where practical.

The graph shows associations, not packet flow or verified connectivity. Preserve the
existing Topology view as the detailed list representation; the graph is a complementary
overview, not a replacement.

## Rendering and navigation decision

Use the already-installed Cytoscape library for rendering and resource interaction, but
keep it behind a small, feature-specific renderer class (for example,
`VnetGraphRenderer`). The Angular view and layout code must not depend on Cytoscape types.
The renderer owns Cytoscape setup, styling, event wiring, updates, and destruction; its
input/output contract should use Azome's typed graph nodes, edges, and resource IDs.
This isolation makes it possible to replace Cytoscape without rewriting data or layout
logic.

Do not use Dagre for this view. A VNet bus/lane layout needs predictable positions that
generic hierarchical layout does not guarantee. Build a pure, deterministic layout
function (for example, `buildVnetGraphLayout(...)`) and render its positions with
Cytoscape's preset layout. Keep the existing Graph tab's Dagre implementation untouched.

For v1:
- Use a normal scrollable viewport around the graph. Allow vertical and horizontal
  scrolling when the diagram exceeds the available area.
- Disable graph-level wheel zoom and drag-to-pan so they do not conflict with page
  scrolling or make a small graph harder to use.
- Do not add a minimap, zoom controls, or a separate pan control. Reconsider them only
  if real VNet sizes make scrolling insufficient.
- Keep the graph's resource nodes and edges operable by keyboard as well as pointer.

## Data contract and supported resources

Build the graph from the selected VNet's existing `NetworkTopology` data and the inventory
already loaded for the Networking perspective. Do not issue one query per node, mutate
the source resource objects, or discard the original ARM resource data. Use the original
resource ID to open the shared details panel.

Include the information currently shown in the VNet's Topology view:

- **VNet:** name, address space, resource group, and region.
- **Peerings:** remote VNet name and peering state.
- **Backend load balancers:** show their backend association with the VNet, without
  implying that their frontend is in that VNet.
- **Each subnet:** name and address prefixes; NSG, route table, and NAT Gateway
  associations; delegations and service endpoints.
- **Subnet-associated resources:** load balancers and their frontend labels/IPs,
  gateways and firewalls, private endpoints, and NICs with private IPs and linked VM
  names where available.

The v1 legend lists these supported kinds: VNet, subnet, NSG, route table, NAT Gateway,
private endpoint, NIC, VM reference, load balancer, virtual network gateway,
application gateway, Azure Firewall, Bastion, and VNet peering. A load balancer's
backend association with the VNet is also shown when present.

Use compact metadata on subnet lanes for prefixes, delegations, and service endpoints;
they do not need to become separate resource nodes. Render each resource with one stable
node per full ARM ID, even when it is associated with more than one subnet or resource.
Only draw relationships supported by the loaded topology data; do not infer relationships
from matching names.

The legend at the top lists every resource kind this graph supports. It must also state
visibly that **other network resource types are intentionally omitted**. Do not claim
that the graph is a complete network inventory. Distinguish intentionally unsupported
types from a supported resource whose relationship could not be resolved; show the
latter as an explicit warning or unresolved reference.

The legend is descriptive in v1, not necessarily a set of layer toggles. Add filters only
if the graph becomes crowded in real use. If filters are added, hiding a resource kind
must also hide its dependent association edges.

## Layout and relationship semantics

Implement layout and graph shaping as typed, pure functions outside the Cytoscape renderer.
Sort by stable resource name and then full ID so refreshes do not arbitrarily move nodes.
Place the VNet at the start of a horizontal bus; place subnet lanes above and below it
using a deterministic balancing rule. Lane placement is for readability only and must
not imply a subnet's purpose or traffic direction.

Use full ARM resource IDs (including the existing subnet resource ID) as node keys.
Create edge IDs from the relationship kind and the endpoint IDs. Draw orthogonal
connectors where practical.

Edges represent relationships such as **contains**, **associated with**, **peers with**,
or **backend association**. Do not use arrowheads or styling that implies packet or
request flow. Make relationship kinds understandable without relying on color alone.
If an association cannot be resolved, do not invent a target node or connect by name;
show the unresolved state visibly.

Cards should stay compact:
- **NIC:** name and available private IP addresses; show a linked VM name when available.
- **Private endpoint:** name and target/status only when those values exist in the loaded
  resource data.
- **NSG, route table, NAT Gateway, load balancer, gateway/firewall, and VM:** name plus
  one useful short identifier when available.
- Keep address prefixes, delegations, and service endpoints with their subnet lane.
- Do not put long property lists or full JSON into graph cards.

## Azome interactions and resource details

Use Azome's existing resource presentation patterns:

- Use `app-resource-type-icon` and `resource-catalog.json` for icons and resource names;
  do not create a second icon/type map in the graph.
- Selecting a resource opens the same right-side overview/details panel used elsewhere,
  through the shared panel service and existing detail components.
- Let the existing resource catalog and overview configuration determine what the
  details panel displays. Keep graph-specific summaries out of the full resource overview.
- Preserve the original resource object for the panel; graph view models are derived
  presentation data only.
- Make the graph action, resource nodes, and any controls keyboard accessible with clear
  focus-visible styling and accessible names.

Dragging or scrolling the viewport must never open resource details. A resource opens
details only through an intentional activation of its node or explicit details action.

## Empty, incomplete, and error states

- Show a useful empty state when the selected VNet has no subnets or no supported
  associations.
- If a supported association references a resource not present in the loaded inventory,
  show an unresolved-reference indicator rather than silently dropping it.
- Surface inventory/query errors distinctly from an empty graph.
- Keep the omitted-resource notice visible even when the graph has no resources of a
  particular supported kind.

## Configuration boundary

Do not externalize the generated topology or relationship-building algorithm into JSON
for v1. The graph structure depends on runtime ARM IDs and relationships, so typed
functions operating on `NetworkTopology` are easier to validate and safer to evolve.

Continue to use existing JSON configuration for resource display names, icons, and
overview/details metadata. If graph-specific configuration is later needed, limit it to
declarative presentation metadata such as legend labels or supported-kind display order;
keep relationship discovery and layout logic in typed code to avoid duplicating the
resource catalog or topology model.

## Tests and verification

Add focused tests for:

1. Layout determinism, canonical resource IDs, and duplicate/shared-resource handling.
2. Coverage of the VNet, subnet, and association data listed above.
3. Association edges having no traffic-flow arrow semantics.
4. Unresolved references and intentionally omitted resource kinds being visible.
5. Resource activation opening the shared details panel, while scroll/drag does not.
6. Original resource data remaining unchanged when graph view models are built.

Verify the targeted tests and application build. Include concise local steps for opening
a VNet graph and checking its scrolling, legend, associations, and details panel.
