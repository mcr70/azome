import type { MonitoringResourceCategory } from '@services/azure/monitoring.service';

/** Declarative inventory and grouping rules for the Monitoring perspective pilot. */
export const MONITORING_RESOURCE_DEFINITIONS: Array<{
  type: string;
  category: MonitoringResourceCategory;
}> = [
  { type: 'microsoft.insights/actiongroups', category: 'Alerts' },
  { type: 'microsoft.insights/activitylogalerts', category: 'Alerts' },
  { type: 'microsoft.alertsmanagement/actionrules', category: 'Alerts' },
  { type: 'microsoft.insights/metricalerts', category: 'Alerts' },
  { type: 'microsoft.insights/scheduledqueryrules', category: 'Alerts' },
  { type: 'microsoft.insights/smartdetectoralertrules', category: 'Alerts' },
  { type: 'microsoft.insights/components', category: 'Application Insights' },
  { type: 'microsoft.insights/webtests', category: 'Application Insights' },
  { type: 'microsoft.insights/datacollectionendpoints', category: 'Data Collection & Diagnostics' },
  { type: 'microsoft.insights/datacollectionrules', category: 'Data Collection & Diagnostics' },
  { type: 'microsoft.insights/logprofiles', category: 'Logs' },
  { type: 'microsoft.operationalinsights/dataexports', category: 'Logs' },
  { type: 'microsoft.operationalinsights/savedsearches', category: 'Logs' },
  { type: 'microsoft.operationalinsights/workspaces', category: 'Logs' },
  { type: 'microsoft.insights/autoscalesettings', category: 'Autoscale' },
  { type: 'microsoft.dashboard/grafana', category: 'Dashboards' },
  { type: 'microsoft.insights/workbooks', category: 'Workbooks' }
];

/** Builds the static Resource Graph category expression from the perspective definition. */
export function buildMonitoringCategoryExpression(): string {
  const clauses = Array.from(new Set(MONITORING_RESOURCE_DEFINITIONS.map((entry) => entry.category)))
    .map((category) => {
      const types = MONITORING_RESOURCE_DEFINITIONS
        .filter((entry) => entry.category === category)
        .map((entry) => `'${entry.type}'`)
        .join(', ');
      return `type in~ (${types}), '${category}'`;
    });

  return `case(\n${clauses.map((clause) => `          ${clause}`).join(',\n')},\n          'Other'\n      )`;
}
