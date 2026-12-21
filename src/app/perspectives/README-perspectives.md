# Perspectices

## Shared building blocks

The top level of `src/app/perspectives` contains files shared by the
perspectives:

- `perspective-shared.scss` – the common shell layout: workspace grid, pinned
  and floating resource panel slots, perspective heading and action toolbar,
  view tabs, and the shared state/section/grid styles. Perspectives include it
  via `styleUrls: ['../perspective-shared.scss', './<component>.scss']` and keep
  only view-specific rules and overrides in their own SCSS. The shared layout
  classes in templates are `perspective-root`, `perspective-workspace-layout`,
  `perspective-main-content`, and `view-tabs`.
- `perspective-resource-groups.ts` – the generic category → resource type
  grouping used by the App, Data, and Monitoring overview grids.
- `perspective-category.component.ts` and `perspective-type.component.ts` –
  shared category and resource-type section wrappers used by the App, Data, and
  Monitoring grids. Resource cards remain projected from each perspective.
- `perspective-utils.ts` – helpers for pinned/floating panel selection and
  short resource type names.

## Declarative card actions

`public/config/perspectives.json` specifies the actions and their order for
each declarative resource list. `public/config/resource-catalog.json` specifies
which resource types support `metrics`, `logs`, `browseUrl`, and `browseData`.
An action is displayed only when requested by the perspective and supported
by the resource type. `details` is optional and needs no capability flag.
Unknown types use the catalog's conservative `$default` capabilities.

`browseUrl` contains a resource property path, such as
`properties.defaultHostName`; the perspective query must include that property.
An unavailable URL is shown as a non-activatable broken-link action. `browseData`
requires a component in `ResourceDataBrowserRegistryService`; a missing
registration is shown as a non-activatable broken-search action. The tooltip
and accessible label explain each error. Data browsing is hosted by the Data
perspective.

## Resource selection

Click a resource card to select it or remove its selection. Selectable cards show
a subtle background highlight on hover, and their selection button also supports
keyboard activation. Details, browse links and other controls inside a card keep
their own actions without changing selection.

Each card grid has a selection checkbox in its header after the metadata, for its
currently visible resources. It is unchecked when none are selected, indeterminate
when some are selected, and checked when all are selected. Clicking an unchecked
or indeterminate checkbox selects all; clicking a checked checkbox deselects all.
Other grids' selections are preserved. The **Selected resources** summary and
**Clear selection** action are shared across perspectives. Activity log resource checkboxes are always available;
opening an event still shows its details.

The selection summary sits in the perspective heading next to Refresh. By default it shows
only the selection count. Clicking it opens a floating resource list, keeping the
content below stable. Each resource has a red remove button to deselect it.
Resource names scroll to the corresponding card; Clear selection removes all
selections. Escape, the close button or clicking outside closes the list.

## Resources perspective

This perspective is most similar with traditinal Azure UI. In that it list
resources through resource groups.

## App perspective

The **Categories** tab groups application infrastructure by category and resource
type. The **Apps** tab queries Azure Resource Graph for any resource with a
non-empty `azome-apps` tag, including data resources such as Cosmos DB accounts.
Each comma-separated app name creates a separate app box. For example,
`azome-apps = Orders, Reporting` includes the resource in both apps. Names are
trimmed, empty entries are ignored, and repeated names within a tag are deduplicated.
App names are case-sensitive.

The shared filter supports app names (in Apps), resource groups, resource names,
and resource kinds. All search terms must match; prefix a term with `!` to exclude
it. Matching an app name shows its resources; resource-level matches show only
matching members. Selection and resource details work in both tabs, and Refresh
reloads the active tab. Tags are read from resources, not inherited from resource
groups or subscriptions.

## Data perspective

Data perspective is used for listing and working with data related resources
like storage accounts, NoSQL databases, RDS databases and alike.

## Monitoring perspective

The Monitoring perspective includes an Azure Monitor Metrics view. Auto-Metrics
uses resource-specific metric profiles when available and falls back to metric
definitions from Azure Monitor for other resource types. Metrics are grouped
inside a card for each resource. Metric Explorer lets you compare one or more
shared metrics across selected resources and choose a common aggregation. Both
views support 1-hour, 6-hour, 24-hour, 7-day, and 30-day time ranges.

Open `/monitoring/metrics?resourceId=<resource-id>` to resolve and display a
resource in Metric Explorer, with only that resource selected. The user chooses
which metrics to query. This does not change the shared resource selection. The
Metrics tab also uses resources already selected elsewhere in the application.
Use **Find resources** in Metric Explorer to open the shared Resource Graph
tool. Select individual query results or add all selectable results to the
shared resource selection for use across perspectives.

Monitoring resource inventory and Activity Log requests load independently so
a slow Activity Log response does not delay the resource views.

The perspective also shows Azure activity logs and other log sources.

### KQL queries and Selected Resources

The KQL dialog opened from Log Analytics workspace cards in Monitoring and Resources
integrates with the global **Selected resources** selection:
- **Tailored resource queries:** When one or more resources are selected across any
  perspective, the KQL editor provides tailored query presets matching each resource's
  type and optimal log table (e.g., `FunctionAppLogs` for Azure Functions with key
  fields such as `LogLevel`, `Message`, and `ExceptionDetails`, `AppServiceConsoleLogs`
  for App Services, `ContainerAppConsoleLogs_CL` for Container Apps, and `AzureDiagnostics`
  for Key Vaults or generic resources).
- **Automatic projection pre-fill:** If a single resource is selected when opening the
  dialog with an empty query, the editor automatically initializes with that resource's
  tailored query and sensible projection (`take 100`), eliminating the need to look up
  table names or copy ARM resource IDs.
- **Multi-resource options:** When multiple resources are selected, the toolbar offers a
  menu to quickly switch between queries for individual resources, a combined query
  if they share the same table, or a fallback combined `AzureDiagnostics` query.

Overview lists cached diagnostic settings in a separate group using the shared
resource cards. Opening Monitoring reads local storage and does not start
discovery. Use **Scan diagnostic settings** to scan the subscription or one
resource group. Resource-group scans update only that group's cached results;
failed sources retain their previous settings. Source-to-destination connections
are shown in the resource detail pane, not on the cards. Discovery uses paginated
Resource Graph inventory followed by ARM diagnostic-settings requests (at most
six concurrent). Subscription scans include the subscription resource and
Storage blob/file/queue/table service children. Discovery is limited to the
configured subscription and resources visible to the signed-in identity;
resources not present in inventory cannot be discovered. Resource containers
are not queried: resource groups do not support diagnostic settings. Known
unsupported Network Watcher and route table resources are excluded before ARM
requests. Other resource types remain eligible so that metric-only settings are
not excluded by a log-only allowlist. Explicit ARM unsupported-type responses
are also skipped. Other failures are listed and successful results remain
visible. The filter also matches source and destination IDs and Event Hub names. Details show configured
routing and log/metric categories, not actual delivery.

## Networking perspective

In networking perspective, network related things are shown.
