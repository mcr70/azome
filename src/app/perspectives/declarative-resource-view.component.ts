import { Component, EventEmitter, Input, Output, TemplateRef } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { ResourceCardComponent } from '@components/resource-card/resource-card.component';
import { ResourceDetailsActionComponent } from '@app/components/resource-card/actions/resource-details-action.component';
import { ResourceMetricsActionComponent } from '@app/components/resource-card/actions/resource-metrics-action.component';
import { AzureResource } from '@services/azure/resource-graph.service';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { PerspectiveCardAction, PerspectiveTabConfig } from '@app/models/perspective-config.model';
import { matchesTextFilter } from '@app/utils/text-filter';
import { PerspectiveCategoryComponent } from './perspective-category.component';
import { PerspectiveTypeComponent } from './perspective-type.component';
import { groupResourcesByLevels, PerspectiveGroup } from './perspective-grouping.util';

type DeclarativeResource = AzureResource & {
  kind?: string;
  tags?: Record<string, string>;
};

@Component({
  selector: 'app-declarative-resource-view',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    ResourceCardComponent,
    ResourceDetailsActionComponent,
    ResourceMetricsActionComponent,
    PerspectiveCategoryComponent,
    PerspectiveTypeComponent
  ],
  templateUrl: './declarative-resource-view.component.html',
  styleUrl: './declarative-resource-view.component.scss'
})
export class DeclarativeResourceViewComponent {
  @Input({ required: true }) public tab!: PerspectiveTabConfig;
  @Input() public resources: DeclarativeResource[] = [];
  @Input() public filterQuery = '';
  @Input() public loading = false;
  @Input() public error: string | null = null;
  @Input() public actionFilter?: (action: PerspectiveCardAction, resource: AzureResource) => boolean;
  @Input() public showEmptyStates = true;
  @Input() public additionalCardActions?: TemplateRef<{ $implicit: AzureResource }>;

  @Output() public resourceAction = new EventEmitter<{
    action: PerspectiveCardAction;
    resource: DeclarativeResource;
    event?: Event;
  }>();

  private readonly labels = new Map<string, string>();

  constructor(private readonly catalog: ResourceCatalogService) {}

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

  /** Checks whether the host perspective permits a configured card action. */
  public canRenderAction(action: PerspectiveCardAction, resource: DeclarativeResource): boolean {
    return this.actionFilter?.(action, resource) ?? true;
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
