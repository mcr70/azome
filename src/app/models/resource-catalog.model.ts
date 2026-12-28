export interface ResourceCapabilities {
  metrics: boolean;
  logs: boolean;
  browseUrl?: string | null;
  browseData?: boolean;
  defaultInspectTab?: 'overview' | 'properties' | 'json';
}

export interface ResourceCatalogEntry {
  displayName?: string | null;
  shortName?: string | null;
  icon: string;
  category: string;
  actions?: string[];
  capabilities: ResourceCapabilities;
}

export type ResourceCatalogMap = Record<string, ResourceCatalogEntry>;
