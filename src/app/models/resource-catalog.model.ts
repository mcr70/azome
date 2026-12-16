export type ResourceCardAction = 'metrics' | 'logs' | 'browse' | 'inspect';

export type SummaryFieldType = 'text' | 'badge' | 'boolean' | 'link' | 'copyable';

export interface CatalogSummaryField {
  label: string;
  path: string;
  type: SummaryFieldType;
  trueLabel?: string;
  falseLabel?: string;
}

export interface ResourceCapabilities {
  metrics: boolean;
  logs: boolean;
  browseUrlPath?: string | null;
  defaultInspectTab?: 'overview' | 'properties' | 'json';
}

export interface ResourceCatalogEntry {
  displayName?: string | null;
  shortName?: string | null;
  icon: string;
  category: string;
  capabilities: ResourceCapabilities;
  cardActions: ResourceCardAction[];
  summaryFields?: CatalogSummaryField[];
}

export type ResourceCatalogMap = Record<string, ResourceCatalogEntry>;
