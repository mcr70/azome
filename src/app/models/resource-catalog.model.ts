export type ResourceCardAction = 'metrics' | 'logs' | 'browse' | 'details';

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
}

export type ResourceCatalogMap = Record<string, ResourceCatalogEntry>;
