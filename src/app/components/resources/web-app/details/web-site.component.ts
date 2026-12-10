/** Displays ARM metadata for an Azure Web App or Function App. */
import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PanelVariant, ResourceDetailItem } from '@services/azome/resource-detail.registry';

import { LucideDynamicIcon, LucideExternalLink, LucideIconData } from '@lucide/angular';

interface WebSiteConfiguration {
  linuxFxVersion?: string;
  windowsFxVersion?: string;
  alwaysOn?: boolean;
  minTlsVersion?: string;
  ftpsState?: string;
  http20Enabled?: boolean;
}

interface WebSiteProperties {
  kind?: string;
  state?: string;
  availabilityState?: string;
  defaultHostName?: string;
  hostNames?: string[];
  serverFarmId?: string;
  httpsOnly?: boolean;
  enabled?: boolean;
  publicNetworkAccess?: string;
  siteConfig?: WebSiteConfiguration;
}

interface WebSiteResource {
  kind?: string;
  properties?: WebSiteProperties;
}

/** Shows site kind, runtime, hosting plan, HTTPS, selected site settings, and test helpers. */
@Component({
  selector: 'app-web-site-detail',
  standalone: true,
  imports: [FormsModule, LucideDynamicIcon],
  templateUrl: './web-site.component.html',
  styleUrl: './web-site.component.scss'
})
export class WebSiteComponent implements ResourceDetailItem, OnChanges {
  static readonly preferredVariant: PanelVariant = 'content';
  readonly externalLinkIcon: LucideIconData = LucideExternalLink.icon;

  @Input() resource: WebSiteResource | null = null;

  /** Editable path suffix for testing (e.g. /api/azomeTestFunc). */
  public pathSuffix = '/api/azomeTestFunc';
  public copied = false;

  public ngOnChanges(changes: SimpleChanges): void {
    if (changes['resource']) {
      this.copied = false;
      this.pathSuffix = this.isFunctionApp ? '/api/azomeTestFunc' : '/';
    }
  }

  public get properties(): WebSiteProperties | undefined {
    return this.resource?.properties;
  }

  public get runtime(): string | null {
    const siteConfig = this.properties?.siteConfig;
    return siteConfig?.linuxFxVersion || siteConfig?.windowsFxVersion || null;
  }

  public get siteKind(): string {
    return this.resource?.kind || this.properties?.kind || '-';
  }

  public get planName(): string | null {
    const planId = this.properties?.serverFarmId;
    return planId?.split('/').pop() || null;
  }

  public get isFunctionApp(): boolean {
    return this.siteKind.toLowerCase().includes('functionapp');
  }

  public get canTestExternally(): boolean {
    const props = this.properties;
    const isPublic = !props?.publicNetworkAccess || props.publicNetworkAccess.toLowerCase() === 'enabled';
    return Boolean(
      props?.defaultHostName &&
      props?.state?.toLowerCase() === 'running' &&
      props?.enabled !== false &&
      isPublic
    );
  }

  public get baseUrl(): string | null {
    const host = this.properties?.defaultHostName?.trim();
    if (!host) {
      return null;
    }
    const scheme = this.properties?.httpsOnly === false ? 'http' : 'https';
    return `${scheme}://${host}`;
  }

  public get targetUrl(): string | null {
    if (!this.baseUrl) {
      return null;
    }
    const normalizedPath = this.pathSuffix.trim().startsWith('/')
      ? this.pathSuffix.trim()
      : `/${this.pathSuffix.trim()}`;
    return `${this.baseUrl}${normalizedPath === '/' ? '' : normalizedPath}`;
  }
}