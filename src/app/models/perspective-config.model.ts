export type PerspectiveCardAction =
  | 'metrics'
  | 'logs'
  | 'browseUrl'
  | 'browseData'
  | 'vnetGraph'
  | 'details';
export type PerspectiveCardMetadata = 'resourceGroup' | 'location' | 'type';

export type GroupingLevel =
  | {
    by: 'resource-field';
    field: string;
    kindLabel?: string;
    sortBy?: 'name' | 'label';
    collapsible?: boolean;
    defaultCollapsed?: boolean;
  }
  | {
    by: 'tag-list';
    tagKey: string;
    separator?: string;
    kindLabel?: string;
    sortBy?: 'name' | 'label';
    collapsible?: boolean;
    defaultCollapsed?: boolean;
  };

export interface PerspectiveEmptyStates {
  noData: string;
  noMatches: string;
}

export interface PerspectiveTabConfig {
  id: string;
  label: string;
  kind: 'resource-list' | 'custom';
  query?: { kql: string };
  grouping?: { levels: GroupingLevel[] };
  card?: { actions: PerspectiveCardAction[]; metadata: PerspectiveCardMetadata[] };
  emptyStates?: PerspectiveEmptyStates;
  component?: string;
}

export interface PerspectiveConfig {
  id: string;
  title: string;
  description: string;
  defaultTab?: string;
  tabs?: PerspectiveTabConfig[];
  query?: { kql: string };
  grouping?: { levels: GroupingLevel[] };
  card?: { actions: PerspectiveCardAction[]; metadata: PerspectiveCardMetadata[] };
  emptyStates?: PerspectiveEmptyStates;
}

export type PerspectivesConfigMap = Record<string, PerspectiveConfig>;
