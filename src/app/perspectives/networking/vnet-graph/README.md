# VNet-Centric Graph (Bus / Lane Diagram) — Overview

## Overview: What This Aims to Achieve

The goal is to build a scoped, VNet-centric **graph view** (`Graph` action attached to a VNet) inside Azome's **Networking** perspective, making a single virtual network's structure and connections immediately clear without turning into a subscription- or tenant-wide "hairball".

Key principles:
- **Scoped focus (subgraph):** Always opened for a specific VNet (`focusVnetId`), never the entire environment.
- **Bus / lane diagram (not radial):** The VNet acts as a central axis/bus with subnets aligned above and below it, branching with orthogonal (90-degree) connectors to leaf resources (NSG, Route Table, Private Endpoint, NIC, VM).
- **Scrollable navigation:** Do not try to squeeze everything into one viewport; include pan/zoom, fit-to-view, and a **minimap**.
- **External controls & Legend:** A control bar / Legend outside the graph toggles visible layers (`Route tables`, `NSG`, `Private endpoints`, `NIC`, and optionally `VM` / `DNS links`).
- **Compact cards & shared detail pane:** Cards display only essentials (e.g., NIC private IP). Clicking a resource icon or open action opens the same detail/overview side panel used elsewhere in the app.
- **Consistent iconography:** Reuse `resource-catalog` mappings and `app-resource-type-icon` wherever possible.

---

## Implementation Guide (v1)

# Task: Implement a VNet-Centric Bus Graph in Azome's Networking View

Build a VNet-scoped **Graph** action and bus-diagram component (SVG/HTML with orthogonal connectors) launched from a selected VNet. Keep existing Topology and Categories views intact and avoid heavy full-subscription force layouts.

## 1. Entry Point & State / Routing
- Add a clear **Graph** action on VNet cards or actions (`openVnetGraph(vnetId)`).
- Open the graph with a scoped context (`focusVnetId` and optional `selectedResourceId`).
- Restore the previous view or filter cleanly when switching VNets or closing the graph.

## 2. External Control Bar & Legend
Place controls outside the graph (or in a dedicated control panel):
- **Legend (layer visibility toggles):**
  - `Route tables`
  - `NSG`
  - `Private endpoints`
  - `NIC`
  - (Optional v1/v1.1: `VM`, `DNS links`)
  - Hiding a layer must also hide its dependent branches/edges so no orphaned arrows remain.
- **Viewport controls:** Zoom in, zoom out, fit to view, and reset pan.
- **Minimap:** Compact corner overview showing graph bounds, current viewport rectangle, and click/drag navigation.

## 3. Deterministic Layout Calculation (Bus / Lane Diagram)
Implement a pure, testable layout helper (e.g., `buildVnetBusGraphLayout(...)`) that outputs nodes and orthogonal paths:
- **Keys:** Always use full ARM/subnet resource IDs as node and edge keys (never bare names, so identically named subnets do not collide).
- **Center axis:** VNet node on the left with a horizontal bus whose length scales with the number of attached subnets.
- **Subnet lanes:** Deterministically split subnets into top and bottom lanes (e.g., endpoint/gateway-oriented on top, workload/NIC/NSG/RT below) with 90-degree elbow connectors and arrowheads.
- **Leaf nodes:**
  - `NIC`: name + primary private IP (and `primary` indicator if applicable).
  - `Private Endpoint`: name + short target/status label.
  - `NSG` / `Route Table` / `VM`: name + one short identifier.
  - Do not render long attribute lists or full JSON inside cards.

## 4. Icons, Click Behavior & Side Panel
- Reuse existing `resource-catalog` / `app-resource-type-icon` mappings (with a fallback icon for unknown types).
- Separate interactions clearly:
  - **Pan / drag:** Dragging the canvas or background must not open the side panel.
  - **Detail open:** Clicking a resource icon (or dedicated open/info action) opens the shared detail/overview panel (`ResourceDetailPanelService` or equivalent).
- Accessibility: Use standard `:focus-visible` styling; avoid persistent extra focus outlines on cards or toggle rows.

## 5. Data, Empty States & Errors
- Reuse existing `ResourceGraphService` / topology data; avoid heavy N+1 queries solely to open the graph.
- Distinguish clearly between:
  - No resources in the VNet for the selected Legend layer (empty layer / filtered out).
  - Missing reference or RBAC/fetch issue (show a lightweight warning/badge without crashing the graph).

## 6. Tests & Verification
- Add unit tests for:
  1. Layout calculation (unique IDs, top/bottom subnet placement, bus sizing).
  2. Legend filtering (hiding a layer also removes dependent branches/edges).
  3. NIC/PE compact card summaries.
- Verify project build and tests before finishing, then list new/modified files and brief local testing steps.