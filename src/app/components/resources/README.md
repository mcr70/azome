# Azure Resource Details

This directory contains shared components and styles for rendering Azure resource details. Resource-specific detail components live under their resource folder.

```text
resources/
├── default-resource-detail.component.*
├── resource-detail-host.component.*
├── resource-details-shared.scss
├── storage-account/
│   └── browser/
├── cosmosdb/browser/
├── diagnostic-settings/
├── keyvault/details/
└── vnet/details/
```

`ResourceDetailHostComponent` selects a view in this order:

1. A custom component registered in `ResourceDetailRegistryService`.
2. A `GenericOverviewComponent` driven by `public/config/overviews.json`.
3. `DefaultResourceDetailComponent` when neither option matches.

The registry and JSON resource type keys are matched case-insensitively. The overview
configuration is loaded at application startup from `/config/overviews.json`.

## Configurable resource overviews

Add an entry to `public/config/overviews.json` using the Azure resource type as its key.
Each entry has a title, an optional panel `variant` (`default`, `wide`, or `content`),
and an array of sections. Sections may have a heading and contain fields. Field paths
are relative to the resource object and support nested properties and array indices.
`fallbackPath` is used when the primary path is missing or null.

For example, this definition shows common MySQL Flexible Server information:

```json
{
  "Microsoft.DBforMySQL/flexibleServers": {
    "title": "MySQL Flexible Server overview",
    "variant": "default",
    "sections": [
      {
        "title": "Server",
        "fields": [
          {
            "label": "State",
            "path": "properties.state",
            "type": "badge",
            "badgeMap": {
              "Ready": "success",
              "Stopped": "neutral"
            }
          },
          {
            "label": "Version",
            "path": "properties.fullVersion",
            "fallbackPath": "properties.version",
            "type": "text"
          },
          {
            "label": "Domain name",
            "path": "properties.fullyQualifiedDomainName",
            "type": "copyable"
          },
          {
            "label": "Storage size (GB)",
            "path": "properties.storage.storageSizeGB",
            "type": "number"
          }
        ]
      }
    ]
  }
}
```

Supported field types are `text`, `number`, `date`, `boolean`, `badge`, `link`,
`copyable`, `list`, `split-list`, `json`, and `table`. Fields with null, undefined,
empty-string, or empty-array values are hidden by default. Set `hideIfEmpty` to `false`
to keep such a field visible. A `when` condition can show a field only when another
resource path matches `equals` or `notEquals`.

Use `link` with an optional `prefix` for a clickable URL. Boolean fields accept
`trueLabel` and `falseLabel`; badges accept a `badgeMap` from values to style names
(`neutral`, `success`, `warning`, or `danger`, as defined by `BADGE_STYLES` in
`overview-config.model.ts`). Values without a mapping, or mapped to an empty style,
use a transparent outlined badge; an explicit `neutral` style remains gray.
Unknown styles are preserved in configuration and rendered with the neutral style.
The overview editor notes when the current resource value has no mapping; this does
not imply that other mapped values are invalid. `split-list` splits a string using
`separator` (comma by default), while `list` expects an array. `json` formats a nested
value as readable JSON.

Use `table` for arrays of objects. Define `columns` with labels and paths relative to
each row. Table columns support `text`, `number`, `date`, `boolean`, `badge`, `link`,
and `copyable`. For example, Action Group ARM role receivers are shown as a table:

```json
{
  "label": "Role receivers",
  "path": "properties.armRoleReceivers",
  "type": "table",
  "columns": [
    { "label": "Name", "path": "name" },
    { "label": "Role ID", "path": "roleId", "type": "copyable" },
    {
      "label": "Common schema",
      "path": "useCommonAlertSchema",
      "type": "boolean"
    }
  ]
}
```

The generic overview only formats resource data already supplied to the detail pane;
it does not fetch additional resource or data-plane information. Components in the
resource detail registry replace the generic overview only for resource types that
still need a specialized control-plane view.

Register resource detail components in `src/app/services/azome/resource-detail.registry.ts`.

## Log Analytics workspace details

`Microsoft.OperationalInsights/workspaces` metadata is rendered by the generic
overview in `public/config/overviews.json`. Workspace KQL is opened from the workspace
card action in the Monitoring and Resources perspectives, rather than from the details
overview.

## Diagnostic setting details

`diagnostic-settings/` displays `Microsoft.Insights/diagnosticSettings` with its source
resource, all configured destinations (Log Analytics, Storage, Event Hubs, or partner),
and enabled/disabled log categories, category groups, and metrics. Full ARM IDs and
Azure portal links distinguish identically named resources across scopes.
The Monitoring perspective passes the ARM response directly to the registered view:
diagnostic settings cannot be retrieved through Azure Resource Graph.

## Storage account browser

The Storage Account overview is defined by `public/config/overviews.json`. Its read-only
data browser for Blob containers and blobs, Azure Files shares, Queue messages, and Table
entities is registered separately in `ResourceDataBrowserRegistryService` and opens from
the Data perspective card's Browse action in a modal dialog. Its API calls are implemented
by `src/app/services/storage-account.service.ts`.

The browser uses the existing Azure Resource Manager scope to list Storage child resources and request short-lived SAS tokens. No Azure Storage OAuth scope is requested. The signed-in identity needs permission to list containers, shares, queues, and tables, and to call `listServiceSas` / `listAccountSas` on the storage account.

Data contents (blob/file paths, queue messages, and table entities) are served by Storage data-plane endpoints using those SAS tokens; ARM has no endpoints for these data operations. SAS tokens are read-only and expire after five minutes. The local proxy avoids browser CORS checks; the account's network rules must still allow the development machine. Storage accounts that disallow Shared Key/SAS authorization cannot use this browser's data views.

For local development, both `ng serve` and `npm start` launch a loopback-only Storage proxy on port 4201 alongside Angular. Angular routes `/storage-proxy/{account}/{service}/...` through `proxy.conf.json`; the proxy only permits GET requests for Blob, File, Queue, and Table endpoints.
