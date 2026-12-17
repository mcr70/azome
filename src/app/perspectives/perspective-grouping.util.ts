import { GroupingLevel } from '@app/models/perspective-config.model';

export interface PerspectiveGroup<T> {
  key: string;
  label: string;
  kindLabel: string;
  resources: T[];
  children: PerspectiveGroup<T>[];
  collapsible: boolean;
  defaultCollapsed: boolean;
}

/** Builds a sorted group tree from existing resources, including tag-list memberships. */
export function groupResourcesByLevels<T extends Record<string, any>>(
  resources: T[],
  levels: GroupingLevel[],
  resolveTypeLabel: (type: string, resource: T) => string
): PerspectiveGroup<T>[] {
  const build = (items: T[], depth: number): PerspectiveGroup<T>[] => {
    const level = levels[depth];
    if (!level) {
      return [];
    }
    const buckets = new Map<string, T[]>();
    for (const resource of items) {
      const rawValue = level.by === 'tag-list'
        ? resource['tags']?.[level.tagKey]
        : resource[level.field];
      const values = level.by === 'tag-list'
        ? [...new Set(String(rawValue ?? '').split(level.separator ?? ',').map((v) => v.trim()).filter(Boolean))]
        : [level.field === 'location' && !rawValue ? 'Global' : String(rawValue ?? '')];
      for (const value of values) {
        if (!value) {
          continue;
        }
        const bucket = buckets.get(value) ?? [];
        bucket.push(resource);
        buckets.set(value, bucket);
      }
    }
    return Array.from(buckets, ([key, grouped]) => {
      const label = level.by === 'resource-field' && level.field === 'type'
        ? resolveTypeLabel(key, grouped[0])
        : key;
      return {
        key,
        label,
        kindLabel: level.kindLabel ?? (level.by === 'tag-list' ? 'App' : ''),
        resources: grouped,
        children: build(grouped, depth + 1),
        collapsible: level.collapsible ?? true,
        defaultCollapsed: level.defaultCollapsed ?? false
      };
    }).sort((a, b) => (level.sortBy === 'label' ? a.label : a.key).localeCompare(level.sortBy === 'label' ? b.label : b.key));
  };
  return build(resources, 0);
}
