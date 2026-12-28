import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, SimpleChanges, TemplateRef } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { LucideDynamicIcon, LucideExternalLink, LucideLink2Off, LucideSearchX } from '@lucide/angular';
import { forkJoin, Subscription } from 'rxjs';
import { ResourceCardComponent } from '@components/resource-card/resource-card.component';
import {
  ResourceBrowseActionComponent,
  ResourceDetailsActionComponent,
  ResourceLogsActionComponent,
  ResourceMetricsActionComponent,
  ResourceVnetGraphActionComponent
} from '@app/components/resource-card/actions';
import { AzureResource } from '@services/azure/resource-graph.service';
import { ResourceCatalogService, resolveResourceBrowseUrl } from '@services/azome/resource-catalog.service';
import { ResourceDataBrowserRegistryService } from '@services/azome/resource-data-browser.registry';
import { ResourceCatalogEntry } from '@app/models/resource-catalog.model';
import { PerspectiveCardAction, PerspectiveTabConfig } from '@app/models/perspective-config.model';
import { matchesTextFilter } from '@app/utils/text-filter';
import { PerspectiveCategoryComponent } from './perspective-category.component';
import { PerspectiveTypeComponent } from './perspective-type.component';
import { groupResourcesByLevels, PerspectiveGroup } from './perspective-grouping.util';

type DeclarativeResource = AzureResource & {
  kind?: string;
  tags?: Record<string, string>;
};

type ActionState =
  | { kind: 'hidden' }
  | { kind: 'available'; url?: string }
  | { kind: 'unavailable'; reason: string };

@Component({
  selector: 'app-declarative-resource-view',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    ResourceCardComponent,
    ResourceDetailsActionComponent,
    ResourceMetricsActionComponent,
    ResourceLogsActionComponent,
    ResourceBrowseActionComponent,
    ResourceVnetGraphActionComponent,
    LucideDynamicIcon,
    PerspectiveCategoryComponent,
    PerspectiveTypeComponent
  ],
  templateUrl: './declarative-resource-view.component.html',
  styleUrl: './declarative-resource-view.component.scss'
})
export class DeclarativeResourceViewComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) public tab!: PerspectiveTabConfig;
  @Input() public resources: DeclarativeResource[] = [];
  @Input() public filterQuery = '';
  @Input() public loading = false;
  @Input() public error: string | null = null;
  @Input() public showEmptyStates = true;
  @Input() public additionalCardActions?: TemplateRef<{ $implicit: AzureResource }>;

  @Output() public resourceAction = new EventEmitter<{
    action: PerspectiveCardAction;
    resource: DeclarativeResource;
    event?: Event;
  }>();

  private readonly labels = new Map<string, string>();
  private entries = new Map<string, ResourceCatalogEntry>();
  private catalogRequest?: Subscription;
  private resourceTypesKey = '';

  public catalogError: string | null = null;
  public readonly externalLinkIcon = LucideExternalLink.icon;
  public readonly brokenLinkIcon = LucideLink2Off.icon;
  public readonly brokenSearchIcon = LucideSearchX.icon;

  constructor(
    private readonly catalog: ResourceCatalogService,
    private readonly dataBrowsers: ResourceDataBrowserRegistryService
  ) {}

  /**
   * Loads catalog entries for the resource types currently displayed.
   *
   * @param changes Changed component inputs.
   */
  public ngOnChanges(changes: SimpleChanges): void {
    if (!changes['resources']) {
      return;
    }

    const types = [...new Set(this.resources.map((resource) => resource.type.trim().toLowerCase()))].sort();
    const typesKey = JSON.stringify(types);
    if (typesKey === this.resourceTypesKey) {
      return;
    }

    this.resourceTypesKey = typesKey;
    this.catalogRequest?.unsubscribe();
    this.entries.clear();
    this.catalogError = null;
    if (types.length === 0) {
      return;
    }

    this.catalogRequest = forkJoin(types.map((type) => this.catalog.getEntry(type))).subscribe({
      next: (entries) => {
        this.entries = new Map(types.map((type, index) => [type, entries[index]]));
      },
      error: (error: unknown) => {
        console.error('Failed to load resource capabilities:', error);
        this.catalogError = 'Resource actions could not be loaded. Check the resource catalog and reload the page.';
      }
    });
  }

  /** Cancels any catalog request when this view is destroyed. */
  public ngOnDestroy(): void {
    this.catalogRequest?.unsubscribe();
  }

  public get filteredResources(): DeclarativeResource[] {
    return this.resources.filter((resource) => matchesTextFilter(
      this.filterQuery,
      ...this.groupLabels(resource),
      resource.resourceGroup,
      resource.name,
      resource.type,
      resource.location,
      resource.kind
    ));
  }

  public get groups(): PerspectiveGroup<DeclarativeResource>[] {
    return groupResourcesByLevels(
      this.filteredResources,
      this.tab.grouping?.levels ?? [],
      (type, resource) => this.typeLabel(type, resource)
    );
  }

  /** Emits a configured card action for the host perspective to handle. */
  public activateAction(
    action: PerspectiveCardAction,
    resource: DeclarativeResource,
    event?: Event
  ): void {
    event?.preventDefault();
    event?.stopPropagation();
    this.resourceAction.emit({ action, resource, event });
  }

  /**
   * Determines whether a requested action is available for this resource.
   *
   * @param action Action requested by the perspective.
   * @param resource Resource shown on the card.
   * @returns Visibility and availability of the action.
   */
  public actionState(action: PerspectiveCardAction, resource: DeclarativeResource): ActionState {
    if (action === 'details') {
      return { kind: 'available' };
    }

    const entry = this.entries.get(resource.type.trim().toLowerCase());
    if (action === 'vnetGraph') {
      return { kind: entry?.actions?.includes('vnetGraph') ? 'available' : 'hidden' };
    }

    const capabilities = entry?.capabilities;
    if (!capabilities) {
      return { kind: 'hidden' };
    }

    if (action === 'metrics' || action === 'logs') {
      return { kind: capabilities[action] ? 'available' : 'hidden' };
    }

    if (action === 'browseData') {
      if (!capabilities.browseData) {
        return { kind: 'hidden' };
      }
      return this.dataBrowsers.getComponent(resource.type)
        ? { kind: 'available' }
        : { kind: 'unavailable', reason: 'No data browser is registered for this resource type.' };
    }

    if (!capabilities.browseUrl) {
      return { kind: 'hidden' };
    }
    const url = resolveResourceBrowseUrl(resource, capabilities.browseUrl);
    return url
      ? { kind: 'available', url }
      : { kind: 'unavailable', reason: 'The resource URL is missing or unavailable in the query result.' };
  }

  /**
   * Prevents an unavailable action from selecting its containing card.
   *
   * @param event Click or keyboard event.
   */
  public preventUnavailableAction(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
  }

  /** Resolves resource type display names and caches them for this view. */
  public typeLabel(type: string, resource: DeclarativeResource): string {
    const cacheKey = type.toLowerCase();
    const cachedLabel = this.labels.get(cacheKey);
    if (cachedLabel) {
      return cachedLabel;
    }

    const fallback = this.specialTypeLabel(resource, type.split('/').pop() ?? type);
    this.labels.set(cacheKey, fallback);
    this.catalog.getDisplayName(type).subscribe((label) => {
      this.labels.set(cacheKey, this.specialTypeLabel(resource, label || fallback));
    });
    return fallback;
  }

  private specialTypeLabel(resource: DeclarativeResource, fallback: string): string {
    if (resource.type.toLowerCase() === 'microsoft.web/sites') {
      return resource.kind?.toLowerCase().includes('functionapp') ? 'Function apps' : 'App services';
    }
    return fallback;
  }

  private groupLabels(resource: DeclarativeResource): string[] {
    return (this.tab.grouping?.levels ?? []).map((level) => level.by === 'tag-list'
      ? resource.tags?.[level.tagKey] ?? ''
      : String((resource as unknown as Record<string, unknown>)[level.field] ?? ''));
  }
}
