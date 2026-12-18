import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable, map, shareReplay } from 'rxjs';
import { PerspectiveConfig, PerspectivesConfigMap, PerspectiveTabConfig } from '@app/models/perspective-config.model';

@Injectable({ providedIn: 'root' })
export class PerspectiveConfigService {
  private readonly configs$: Observable<PerspectivesConfigMap>;

  constructor(http: HttpClient) {
    this.configs$ = http.get<PerspectivesConfigMap>('/config/perspectives.json').pipe(shareReplay(1));
  }

  /** Loads one perspective and exposes tabless configurations as a single resource-list tab. */
  public getPerspective(id: string): Observable<PerspectiveConfig | null> {
    return this.configs$.pipe(map((configs) => {
      const config = configs[id];
      if (!config) {
        return null;
      }
      if (config.tabs?.length) {
        return config;
      }
      const tab: PerspectiveTabConfig = {
        id: config.id,
        label: config.title,
        kind: 'resource-list',
        query: config.query,
        grouping: config.grouping,
        card: config.card,
        emptyStates: config.emptyStates
      };
      return { ...config, defaultTab: tab.id, tabs: [tab] };
    }));
  }
}
