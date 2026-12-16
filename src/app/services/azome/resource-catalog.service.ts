import { HttpClient } from '@angular/common/http';
import { Injectable, Optional } from '@angular/core';
import { Observable, map, of, shareReplay } from 'rxjs';
import {
  ResourceCardAction,
  ResourceCatalogEntry,
  ResourceCatalogMap
} from '@app/models/resource-catalog.model';

@Injectable({ providedIn: 'root' })
export class ResourceCatalogService {
  private readonly catalog$: Observable<ResourceCatalogMap>;

  constructor(@Optional() private readonly http: HttpClient | null) {
    const catalog$: Observable<ResourceCatalogMap> = this.http
      ? this.http.get<ResourceCatalogMap>('/config/resource-catalog.json')
      : of({
        '$default': {
          displayName: null,
          shortName: null,
          icon: 'circle-question-mark',
          category: 'Other',
          capabilities: { metrics: false, logs: false, browseUrlPath: null, defaultInspectTab: 'overview' },
          cardActions: ['inspect'],
          summaryFields: []
        } as ResourceCatalogEntry
      } as ResourceCatalogMap);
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
        capabilities: { ...defaultEntry.capabilities, ...matched.capabilities },
        cardActions: matched.cardActions ?? defaultEntry.cardActions,
        summaryFields: matched.summaryFields ?? defaultEntry.summaryFields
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

  /** Returns configured actions after checking each action's required capability and data. */
  getCardActions(resourceType: string, resource?: unknown): Observable<ResourceCardAction[]> {
    return this.getEntry(resourceType).pipe(map((entry) => entry.cardActions.filter((action) => {
      if (action === 'metrics' || action === 'logs') {
        return entry.capabilities[action];
      }
      if (action === 'browse') {
        return Boolean(entry.capabilities.browseUrlPath
          && this.readPath(resource, entry.capabilities.browseUrlPath));
      }
      return true;
    })));
  }

  /** Resolves a configured browse URL from a resource object. */
  resolveBrowseUrl(resourceType: string, resource: unknown): Observable<string | null> {
    return this.getEntry(resourceType).pipe(map((entry) => {
      const path = entry.capabilities.browseUrlPath;
      const value = path ? this.readPath(resource, path) : null;
      if (typeof value !== 'string' || !value.trim()) {
        return null;
      }

      const url = value.trim();
      return /^https?:\/\//i.test(url) ? url : `https://${url}`;
    }));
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
      capabilities: { ...entry.capabilities },
      cardActions: [...entry.cardActions],
      summaryFields: [...(entry.summaryFields ?? [])]
    };
  }

  private readPath(resource: unknown, path: string): unknown {
    return path.split('.').reduce<unknown>((current, segment) => {
      if (!current || typeof current !== 'object') {
        return undefined;
      }
      return (current as Record<string, unknown>)[segment];
    }, resource);
  }
}
