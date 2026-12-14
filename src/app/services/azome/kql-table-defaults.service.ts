import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, catchError, map, of, shareReplay } from 'rxjs';
import { LogAnalyticsSchemaTable } from '@services/azure/log-analytics.service';

const USER_TABLE_DEFAULTS_KEY = 'azome.kqlTableDefaultsOverride';
const DEFAULTS_CONFIG_URL = '/config/kql-table-defaults.json';

interface KqlTableDefault {
  defaultQuery?: string;
}

interface KqlTableDefaultsConfig {
  version: number;
  tables: Record<string, KqlTableDefault>;
}

const EMPTY_DEFAULTS: KqlTableDefaultsConfig = {
  version: 1,
  tables: {}
};

@Injectable({ providedIn: 'root' })
export class KqlTableDefaultsService {
  private readonly defaults$: Observable<KqlTableDefaultsConfig>;

  constructor(private readonly http: HttpClient) {
    this.defaults$ = this.http.get<KqlTableDefaultsConfig>(DEFAULTS_CONFIG_URL).pipe(
      catchError(() => of(EMPTY_DEFAULTS)),
      shareReplay({ bufferSize: 1, refCount: false })
    );
  }

  /**
   * Starts loading and caches the static defaults configuration.
   *
   * @returns An observable that completes when the defaults are available.
   */
  public preload(): Observable<void> {
    return this.defaults$.pipe(map(() => undefined));
  }

  /**
   * Returns the configured or generated default query for a Log Analytics table.
   *
   * @param table Table schema used to select a configured or fallback query.
   * @returns The selected KQL query.
   */
  public getDefaultQueryForTable(table: LogAnalyticsSchemaTable): Observable<string> {
    return this.defaults$.pipe(
      map((config) => {
        const tables = {
          ...config.tables,
          ...this.readUserOverrides()
        };
        const configuredQuery = tables[table.name]?.defaultQuery;

        if (configuredQuery) {
          return configuredQuery;
        }

        const hasCategory = table.columns.some((column) => column.name === 'Category');
        return hasCategory
          ? `${table.name}\n| summarize Count = count() by Category\n| order by Count desc`
          : `${table.name}\n| take 10`;
      })
    );
  }

  /**
   * Reads user table defaults from local storage when available.
   *
   * @returns Parsed overrides, or an empty object when storage is unavailable or invalid.
   */
  private readUserOverrides(): Record<string, KqlTableDefault> {
    try {
      const storedOverrides = localStorage.getItem(USER_TABLE_DEFAULTS_KEY);
      if (!storedOverrides) {
        return {};
      }

      const parsedOverrides: unknown = JSON.parse(storedOverrides);
      if (typeof parsedOverrides !== 'object' || parsedOverrides === null) {
        return {};
      }

      return parsedOverrides as Record<string, KqlTableDefault>;
    } catch {
      return {};
    }
  }
}
