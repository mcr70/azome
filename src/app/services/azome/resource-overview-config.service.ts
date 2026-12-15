import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ResourceOverviewConfig } from '@app/models/overview-config.model';

@Injectable({ providedIn: 'root' })
export class ResourceOverviewConfigService {
  private configs = new Map<string, ResourceOverviewConfig>();

  constructor(private readonly http: HttpClient) {}

  /** Loads and normalizes the static overview definitions. */
  async load(): Promise<void> {
    const configs = await firstValueFrom(this.http.get<Record<string, ResourceOverviewConfig>>('/config/overviews.json'));
    this.configs = this.mergeOverrides(configs);
  }

  /** Returns the overview definition for a resource type, if configured. */
  getConfig(resourceType: string): ResourceOverviewConfig | null {
    return this.configs.get((resourceType ?? '').toLowerCase()) ?? null;
  }

  /** Provides a dedicated extension point for future user-specific overrides. */
  private mergeOverrides(configs: Record<string, ResourceOverviewConfig>): Map<string, ResourceOverviewConfig> {
    return new Map(Object.entries(configs).map(([type, config]) => [type.toLowerCase(), config]));
  }
}
