import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ResourceOverviewConfig } from '@app/models/overview-config.model';

@Injectable({ providedIn: 'root' })
export class ResourceOverviewConfigService {
  private configs = new Map<string, ResourceOverviewConfig>();
  private readonly storageKey = 'azome.overview.overrides';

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

  /** Saves a browser-local overview override. */
  saveOverride(resourceType: string, config: ResourceOverviewConfig): void {
    const key = resourceType.toLowerCase();
    const overrides = this.readOverrides();
    overrides[key] = config;
    localStorage.setItem(this.storageKey, JSON.stringify(overrides));
    this.configs.set(key, config);
  }

  /** Removes a browser-local override and restores the static definition when available. */
  removeOverride(resourceType: string): void {
    const key = resourceType.toLowerCase();
    const overrides = this.readOverrides();
    delete overrides[key];
    localStorage.setItem(this.storageKey, JSON.stringify(overrides));
    this.configs.delete(key);
  }

  /** Returns whether a browser-local override exists. */
  hasOverride(resourceType: string): boolean {
    return Object.hasOwn(this.readOverrides(), resourceType.toLowerCase());
  }

  /** Formats a config as a resource-type keyed JSON object. */
  exportConfigJson(resourceType: string, config: ResourceOverviewConfig): string {
    return JSON.stringify({ [resourceType.toLowerCase()]: config }, null, 2);
  }

  private readOverrides(): Record<string, ResourceOverviewConfig> {
    try {
      return JSON.parse(localStorage.getItem(this.storageKey) ?? '{}') as Record<string, ResourceOverviewConfig>;
    } catch {
      return {};
    }
  }

  /** Provides a dedicated extension point for future user-specific overrides. */
  private mergeOverrides(configs: Record<string, ResourceOverviewConfig>): Map<string, ResourceOverviewConfig> {
    const merged = new Map(Object.entries(configs).map(([type, config]) => [type.toLowerCase(), config]));
    for (const [type, config] of Object.entries(this.readOverrides())) merged.set(type.toLowerCase(), config);
    return merged;
  }
}
