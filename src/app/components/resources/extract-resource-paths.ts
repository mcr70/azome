import { OverviewFieldType, OverviewTableColumn } from '@app/models/overview-config.model';

export interface ExtractedFieldCandidate {
  path: string;
  sampleValue: unknown;
  suggestedLabel: string;
  suggestedType: OverviewFieldType;
  suggestedColumns?: OverviewTableColumn[];
}

/** Extracts displayable leaf paths from a resource object. */
export function extractResourcePaths(resource: any): ExtractedFieldCandidate[] {
  const candidates: ExtractedFieldCandidate[] = [];
  const ignored = new Set(['id', 'etag', 'name', 'type', 'tenantid', 'subscriptionid']);

  const visit = (value: unknown, path: string): void => {
    if (value === null || value === undefined) return;
    if (Array.isArray(value)) {
      if (!path) return;
      const objects = value.filter(item => item && typeof item === 'object');
      const columns = objects.length ? Object.keys(objects[0] as object).map(key => ({ label: labelFor(key), path: key })) : undefined;
      candidates.push({ path, sampleValue: value, suggestedLabel: labelFor(path.split('.').pop() ?? path), suggestedType: objects.length ? 'table' : 'list', suggestedColumns: columns });
      return;
    }
    if (typeof value === 'object') {
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        if (ignored.has(key.toLowerCase())) continue;
        visit(child, path ? `${path}.${key}` : key);
      }
      return;
    }
    if (!path) return;
    const type: OverviewFieldType = typeof value === 'boolean' ? 'boolean' : typeof value === 'number' ? 'number' : typeof value === 'string' && /^https?:\/\//i.test(value) ? 'link' : 'text';
    candidates.push({ path, sampleValue: value, suggestedLabel: labelFor(path.split('.').pop() ?? path), suggestedType: type });
  };

  visit(resource, '');
  return candidates;
}

function labelFor(value: string): string {
  return value.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').replace(/^./, char => char.toUpperCase());
}
