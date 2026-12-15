import { OverviewField } from '@app/models/overview-config.model';

export function resolveOverviewPath(resource: unknown, field: Pick<OverviewField, 'path' | 'fallbackPath'>): unknown {
  const resolve = (path?: string): unknown => {
    if (!path) return undefined;
    const parts = path.replace(/\[(\d+)\]/g, '.$1').split('.');
    return parts.reduce<unknown>((value, key) => {
      if (value === null || value === undefined) return undefined;
      return (value as Record<string, unknown>)[key];
    }, resource);
  };
  const value = resolve(field.path);
  return value === null || value === undefined ? resolve(field.fallbackPath) : value;
}
