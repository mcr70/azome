# VNet Graph v2 implementation guide

This document records the agreed product direction for evolving the VNet graph.
Use it as implementation guidance; reuse the current graph model, renderer, and
resource-selection patterns where possible. Do not keep a second, competing
graph implementation.

## Product direction

Provide one canonical graph experience for networking resources:

- Replace the experimental, subscription-wide Graph tab with the current
  VNet-graph-based experience. Remove the obsolete experimental graph files
  (`network-graph.component.ts`, `network-graph.component.scss`,
  `network-graph.model.ts`, and `network-graph-icons.ts`) and any
  dependencies that are no longer used (`cytoscape-dagre` / `dagre`).
- Do not maintain a separate VNet graph dialog and a separate all-VNet graph.
  Open the canonical graph as a full-page Networking view with enough room for
  the graph. Preserve a clear way to return to the view that opened it.
- The graph action should be reusable from resource cards and the VNet header
  in the topology view. It should be available for Virtual Network resources in
  the resource catalog.

## Choosing the graph scope

Use the existing resource selection service. Selection may include resource
types other than VNets, so derive the graph scope from selected resources whose
type is `Microsoft.Network/virtualNetworks`.

Resolve the scope predictably:

1. If one or more VNets are selected, graph all selected VNets.
2. Otherwise, if the graph action was invoked on a VNet, graph that VNet.
3. Offer an explicit way to graph all VNets. Do not interpret an empty
   selection as “all”; that could unexpectedly create a very large graph.

Show the active scope, such as “3 selected VNets”, and make it possible to
return to the selection or choose all VNets. Ignore other selected resource
types without adding them to the graph, and explain the resulting VNet count
when that helps avoid confusion.

The resource catalog should declare a stable action identifier for the VNet
graph action. Keep executable Angular component references and action behavior
in code, not in catalog JSON or inside `capabilities`. Implement the action
once under `resource-card/actions` and reuse it from category cards, resource
cards (including the Resources perspective), and the topology VNet header.

## Multi-VNet graph and layout

Build one combined graph model from the selected VNet topologies and their
already-loaded inventory. Keep each VNet, its subnet bus, subnet lanes, and
associated resources visually grouped as an independent cluster.

- Preserve the current horizontal VNet bus with subnet lanes above and below.
- Arrange multiple VNet clusters so that one cluster can be understood without
  confusing its resources with another VNet's resources.
- Show a peering relationship between VNet clusters only when both endpoint
  VNets are in the graph scope. Do not add remote VNet cards or other “ghost”
  resources just to complete a relationship.
- When one Azure resource is associated with more than one VNet in the graph
  scope, show a local card for it in each affected VNet cluster. Mark each card
  clearly as shared, for example “Shared · used in 2 VNets”; include the other
  VNet names when space allows. These are graph occurrences of one Azure
  resource, not separate resources. A resource shared by multiple subnets
  within the same VNet remains one card in that VNet cluster.
- Confirm shared use from loaded topology associations and resource identity
  (resource ID). Do not infer it from matching names or resource groups alone.
- Keep each shared-resource relationship local to its VNet cluster. Do not
  draw long cross-graph lines from one shared-resource card to every VNet; that
  would add clutter and obscure each VNet's local topology.
- Each occurrence must open the same underlying resource details. Keep graph
  occurrence IDs distinct for layout, but preserve the Azure resource ID for
  details and resource identity. Resource counts in summaries should count
  unique Azure resource IDs rather than duplicated card occurrences.
- Keep relationship meaning accurate. A line must not imply traffic flow or
  connectivity that the loaded association data does not establish.

## Private endpoint groups

Do not render a large set of private endpoints as a long vertical stack of
full-size cards. For a subnet with multiple private endpoints, render one
compact, collapsed group card, for example “Private endpoints (38)”.

When expanded, show the endpoints as compact rows inside that card, not as
separate graph cards. Include enough identifying information to distinguish
endpoints, such as name and target. Keep the list at a bounded height with
internal scrolling so expanding it does not change the outer VNet cluster
dimensions or move other VNet clusters. A single endpoint may remain a normal
node if that is clearer than presenting a one-item group.

Draw one connector from the subnet to the group card, rather than one crowded
connector per endpoint. Its selection represents the subnet and the endpoint
group, not an arbitrary individual endpoint. Clicking an endpoint row selects
that specific endpoint; its details action continues to open that endpoint's
resource details.

If an individual endpoint relationship is selected from the relationships
list, expand its group, scroll the endpoint row into view, and highlight that
row and the relevant relationship. Do not change the underlying Azure
relationship model to implement presentation grouping.

## Zoom and viewport

Provide controlled, stepped zoom (for example 40%, 50%, 60%, and so on) and a
“Fit to view” or reset option. Zoom the complete graph scene consistently:
resource cards, group cards, subnet branches, relationship lines, hit targets,
and selection highlights must stay aligned. Zooming only Cytoscape is
incorrect because cards are HTML elements rendered separately from its
relationship canvas.

Keep the relationship drawing surface bounded to the visible viewport and
synchronize it with viewport scrolling and resizing. Do not allocate a
canvas as large as the entire graph, especially on high-DPI displays. Retain
the current viewport-sized canvas approach while refactoring, and verify that
edge hit testing and highlighting still work after scrolling and zooming.

## Legend and filtering

Show resource kinds that are actually present in the current graph scope, not a
static list of all supported kinds. Keep the relationship key distinct from
the resource-kind legend.

Make resource-kind legend entries toggles. An inactive kind should be visibly
dimmed in the legend and its resources hidden from the graph; toggling must not
delete or mutate graph data. Keep structural context and relationships
consistent when a kind is hidden. If an item hidden by a toggle is selected
from the relationships list, restore its visibility before highlighting it.

## Selection and relationships

- Clicking a resource highlights it, its direct relationships, and neighboring
  resources, as in the current VNet graph. For a shared resource, also subtly
  mark its other occurrences with the same Azure resource ID in other VNet
  clusters without drawing cross-cluster lines.
- Clicking an individual relationship highlights that relationship and its
  endpoints. Selecting a relationship from “Graph relationships” highlights
  the specific VNet-cluster occurrence involved in that relationship.
- Clicking the empty graph background clears the current selection.
- Clicking a private-endpoint group connector highlights the subnet and group;
  clicking a row selects the individual endpoint.
- Keep the “Graph relationships” section collapsed by default for now. It is a
  useful fallback when lines are difficult to target and provides an alternate
  way to select a relationship. Keep it synchronized with filters and grouped
  endpoints. Reassess whether it is still needed after testing the unified
  graph with real, large VNets.
- Keep graph selection/highlighting separate from the resource-details action.

Prefer native buttons and accessible labels for graph controls and endpoint
rows. The graph may be mouse-first, but do not make the textual relationship
fallback or endpoint rows inaccessible to keyboard users.

## Acceptance checks

Add focused tests for the behavior introduced by the refactor:

- One selected VNet, multiple selected VNets, explicit all-VNet scope, and
  opening a graph from a single VNet with no VNet selection.
- Mixed resource selections include only the selected VNets.
- A peering is drawn between selected VNets, with no remote VNet card when its
  peer is outside the graph scope.
- A resource shared across multiple selected VNets renders as one local card
  marked as shared in each affected VNet cluster (without cross-cluster lines),
  remains one card when shared only by subnets within a single VNet, opens the
  same resource details from any occurrence, and counts once in summaries.
  Clicking one occurrence also marks its peer occurrences; selecting an edge
  from “Graph relationships” highlights the matching cluster occurrence.
- Multiple private endpoints render as one group; expanding the list does not
  move other VNet clusters; row selection and details still target the correct
  endpoint.
- Selecting an endpoint relationship from the collapsed relationship list
  opens and scrolls the correct group row into view.
- Legend contents match the graph scope, toggles keep edges and nodes
  consistent, and hidden resources can be restored for relationship selection.
- Zoom keeps cards, branches, relationships, and click targets aligned.
- Large graphs work at high device-pixel ratios, after scrolling in both
  directions, and after viewport resizing.
- Small, single-VNet graphs retain their current layout and interactions.
