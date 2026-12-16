import { AzureMetricDefinition, MetricAggregation } from '@services/azure/azure-metrics.service';
import { SelectedAzureResource } from '@services/azome/resource-selection.service';
import { MetricChart, MetricQuery } from './metrics.model';

export type MetricProfileEntry = string | string[];

export interface MetricChartCard {
  id: string;
  title: string;
  subtitle: string;
  series: MetricChart[];
  error?: string;
}

export const METRIC_PROFILES: Record<string, MetricProfileEntry[]> = {
  'microsoft.storage/storageaccounts': [
    'UsedCapacity',
    'Transactions',
    'SuccessE2ELatency',
    ['Ingress', 'Egress']
  ],
  'microsoft.compute/virtualmachines': [
    'Percentage CPU',
    ['Network In Total', 'Network Out Total'],
    ['Disk Read Bytes', 'Disk Write Bytes']
  ],
  'microsoft.web/sites': [
    'Requests',
    'HttpResponseTime',
    'Http5xx',
    'MemoryWorkingSet'
  ],
  'microsoft.sql/servers/databases': [
    'cpu_percent',
    'dtu_consumption_percent',
    'storage_percent'
  ]
};

/** Function apps share the web/sites ARM type but expose execution metrics. */
export const FUNCTION_APP_PROFILE: MetricProfileEntry[] = [
  'FunctionExecutionCount',
  'FunctionExecutionUnits',
  'Requests',
  'Http5xx',
  'MemoryWorkingSet'
];

/** Resolves the preferred profile, including the Function App subtype. */
export function resolveMetricProfile(
  resourceType: string,
  definitions?: AzureMetricDefinition[]
): MetricProfileEntry[] | undefined {
  const type = resourceType.trim().toLowerCase();
  const hasFunctionExecution = definitions?.some(
    (definition) => definition.name?.value?.toLowerCase() === 'functionexecutioncount'
  );

  if (type === 'microsoft.web/sites' && hasFunctionExecution) {
    return FUNCTION_APP_PROFILE;
  }

  return METRIC_PROFILES[type];
}

/** Builds profile-ordered chart cards, keeping grouped series together. */
export function buildMetricCards(
  resourceMetrics: MetricChart[],
  resourceType: string
): MetricChartCard[] {
  const profile = resolveMetricProfile(resourceType);
  const remaining = [...resourceMetrics];
  const cards: MetricChartCard[] = [];

  const takeMetricByName = (name: string): MetricChart | undefined => {
    const target = name.toLowerCase();
    const index = remaining.findIndex((metric) => (metric.name ?? '').toLowerCase() === target);
    if (index === -1) {
      return undefined;
    }
    return remaining.splice(index, 1)[0];
  };

  (profile ?? []).forEach((entry, entryIndex) => {
    if (Array.isArray(entry)) {
      const matchedSeries = entry
        .map((name) => takeMetricByName(name))
        .filter((metric): metric is MetricChart => metric !== undefined);
      if (matchedSeries.length > 0) {
        cards.push(createCard(`group-${entryIndex}`, matchedSeries, entry.join(' · ')));
      }
      return;
    }

    const metric = takeMetricByName(entry);
    if (metric) {
      cards.push(createCard(`single-${entryIndex}-${metric.name}`, [metric], metric.name));
    }
  });

  remaining.forEach((metric, index) => {
    cards.push(createCard(`extra-${index}-${metric.name}`, [metric], metric.name));
  });
  return cards;
}

/** Selects profile metrics first and fills remaining slots from available definitions. */
export function selectDefaultMetricQueries(
  resource: SelectedAzureResource,
  definitions: AzureMetricDefinition[],
  getAggregation: (definition: AzureMetricDefinition) => MetricAggregation | undefined
): MetricQuery[] {
  const profile = resolveMetricProfile(resource.type, definitions);
  const flattenedProfile = (profile ?? []).flat();
  const available = new Map(
    definitions.map((definition) => [definition.name.value.toLowerCase(), definition])
  );
  const preferred = flattenedProfile
    .map((name) => available.get(name.toLowerCase()))
    .filter((definition): definition is AzureMetricDefinition => definition !== undefined);
  const preferredNames = new Set(
    preferred.map((definition) => definition.name.value.toLowerCase())
  );
  const maxSlots = Math.max(5, flattenedProfile.length);
  const candidates = profile
    ? [...preferred, ...definitions.filter((definition) =>
      !preferredNames.has(definition.name.value.toLowerCase())
    )].slice(0, maxSlots)
    : definitions.slice(0, 4);

  return candidates.flatMap((definition) => {
    const aggregation = getAggregation(definition);
    return aggregation ? [{ resource, definition, aggregation }] : [];
  });
}

function createCard(id: string, series: MetricChart[], fallbackTitle: string): MetricChartCard {
  const error = series.map((item) => item.error).find((item): item is string => Boolean(item));
  const aggregations = Array.from(new Set(series.map((item) => item.aggregation)));
  const subtitle = aggregations.length === 1 ? aggregations[0] : `${series.length} series`;
  const title = series.length === 1 ? (series[0].name || fallbackTitle) : fallbackTitle;

  return { id, title, subtitle, series, error };
}
