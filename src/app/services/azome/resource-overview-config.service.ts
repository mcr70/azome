import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ResourceOverviewConfig } from '@app/models/overview-config.model';

@Injectable({ providedIn: 'root' })
export class ResourceOverviewConfigService {
  private configs = new Map<string, ResourceOverviewConfig>();
  private staticConfigs = new Map<string, ResourceOverviewConfig>();
  private readonly storageKey = 'azome.overview.overrides';

  constructor(private readonly http: HttpClient) {}

  /** Loads and normalizes the static overview definitions. */
  async load(): Promise<void> {
    const configs = await firstValueFrom(this.http.get<Record<string, ResourceOverviewConfig>>('/config/overviews.json'));
    this.staticConfigs = new Map(Object.entries(configs).map(([type, config]) => [type.toLowerCase(), config]));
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
    this.writeOverrides(overrides);
    this.configs.set(key, config);
  }

  /** Removes a browser-local override and restores the static definition when available. */
  removeOverride(resourceType: string): void {
    const key = resourceType.toLowerCase();
    const overrides = this.readOverrides();
    delete overrides[key];
    if (Object.keys(overrides).length === 0) {
      this.safeRemoveOverrides();
    } else {
      this.writeOverrides(overrides);
    }
    const staticConfig = this.staticConfigs.get(key);
    if (staticConfig) this.configs.set(key, staticConfig);
    else this.configs.delete(key);
  }

  /** Clears every browser override and restores the static overview definitions. */
  clearAllOverrides(): void {
    this.safeRemoveOverrides();
    this.configs = new Map(this.staticConfigs);
  }

  /** Returns the normalized resource types that have browser overrides. */
  getOverriddenTypes(): string[] { return Object.keys(this.readOverrides()); }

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

  private writeOverrides(overrides: Record<string, ResourceOverviewConfig>): void {
    try { localStorage.setItem(this.storageKey, JSON.stringify(overrides)); } catch { /* Storage may be unavailable. */ }
  }

  private safeRemoveOverrides(): void {
    try { localStorage.removeItem(this.storageKey); } catch { /* Storage may be unavailable. */ }
  }

  /** Provides a dedicated extension point for future user-specific overrides. */
  private mergeOverrides(configs: Record<string, ResourceOverviewConfig>): Map<string, ResourceOverviewConfig> {
    const merged = new Map(Object.entries(configs).map(([type, config]) => [type.toLowerCase(), config]));
    for (const [type, config] of Object.entries(this.readOverrides())) merged.set(type.toLowerCase(), config);
    return merged;
  }
}
