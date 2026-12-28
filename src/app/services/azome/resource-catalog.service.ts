import { HttpClient } from '@angular/common/http';
import { Injectable, Optional } from '@angular/core';
import { Observable, map, of, shareReplay } from 'rxjs';
import {
  ResourceCatalogEntry,
  ResourceCatalogMap
} from '@app/models/resource-catalog.model';

@Injectable({ providedIn: 'root' })
export class ResourceCatalogService {
  private readonly catalog$: Observable<ResourceCatalogMap>;

  constructor(@Optional() private readonly http: HttpClient | null) {
    const catalog$: Observable<ResourceCatalogMap> = this.http
      ? this.http.get<ResourceCatalogMap>('/config/resource-catalog.json')
      : of<ResourceCatalogMap>({
        '$default': {
          displayName: null,
          shortName: null,
          icon: 'circle-question-mark',
          category: 'Other',
          capabilities: {
            metrics: false,
            logs: false,
            browseUrl: null,
            browseData: false,
            defaultInspectTab: 'overview'
          }
        }
      });
    this.catalog$ = catalog$.pipe(
      map((catalog) => this.mergeOverrides(this.normalizeCatalog(catalog))),
      shareReplay(1)
    );
  }

  /** Returns a resource entry merged with the catalog default entry. */
  getEntry(resourceType?: string | null): Observable<ResourceCatalogEntry> {
    return this.catalog$.pipe(map((catalog) => {
      const defaultEntry = catalog['$default'];
      const normalizedType = this.normalizeKey(resourceType ?? '');
      const matched = catalog[normalizedType];

      if (!matched) {
        return this.cloneEntry(defaultEntry);
      }

      return {
        ...defaultEntry,
        ...matched,
        actions: matched.actions
          ? [...matched.actions]
          : (defaultEntry.actions ? [...defaultEntry.actions] : undefined),
        capabilities: { ...defaultEntry.capabilities, ...matched.capabilities }
      };
    }));
  }

  /** Returns the display name or a human-readable name derived from the resource type. */
  getDisplayName(resourceType: string, fallbackName?: string): Observable<string> {
    return this.getEntry(resourceType).pipe(map((entry) => {
      if (entry.displayName?.trim()) {
        return entry.displayName;
      }

      if (fallbackName?.trim()) {
        return fallbackName;
      }

      const lastSegment = this.normalizeKey(resourceType).split('/').filter(Boolean).pop() ?? '';
      return lastSegment
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/[-_]/g, ' ')
        .replace(/\b\w/g, (letter) => letter.toUpperCase()) || 'Resource';
    }));
  }

  /** Reports whether a resource type supports metrics or logs. */
  hasCapability(resourceType: string, capability: 'metrics' | 'logs'): Observable<boolean> {
    return this.getEntry(resourceType).pipe(map((entry) => entry.capabilities[capability]));
  }

  /** Resolves a configured browse URL from a resource object. */
  resolveBrowseUrl(resourceType: string, resource: unknown): Observable<string | null> {
    return this.getEntry(resourceType).pipe(
      map((entry) => resolveResourceBrowseUrl(resource, entry.capabilities.browseUrl))
    );
  }

  private normalizeCatalog(catalog: ResourceCatalogMap): ResourceCatalogMap {
    return Object.fromEntries(Object.entries(catalog)
      .map(([key, entry]) => [this.normalizeKey(key), entry]));
  }

  /** Extension point for future perspective and browser-local catalog overrides. */
  private mergeOverrides(catalog: ResourceCatalogMap): ResourceCatalogMap {
    return catalog;
  }

  private normalizeKey(value: string): string {
    return value.trim().toLowerCase();
  }

  private cloneEntry(entry: ResourceCatalogEntry): ResourceCatalogEntry {
    return {
      ...entry,
      actions: entry.actions ? [...entry.actions] : undefined,
      capabilities: { ...entry.capabilities }
    };
  }
}

/**
 * Resolves an HTTP(S) URL from a resource property path.
 *
 * @param resource Resource containing the property.
 * @param path Dot-separated property path.
 * @returns The resolved URL, or null when it is unavailable or invalid.
 */
export function resolveResourceBrowseUrl(resource: unknown, path?: string | null): string | null {
  const value = path?.split('.').reduce<unknown>((current, segment) => {
    if (!current || typeof current !== 'object') {
      return undefined;
    }
    return (current as Record<string, unknown>)[segment];
  }, resource);

  if (typeof value !== 'string' || !value.trim() || /\s/.test(value.trim())) {
    return null;
  }

  const input = value.trim();
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(input) && !/^https?:\/\//i.test(input)) {
    return null;
  }

  try {
    const url = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
    return url.hostname ? url.href : null;
  } catch {
    return null;
  }
}
