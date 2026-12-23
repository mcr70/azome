import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { matchesTextFilter } from '@app/utils/text-filter';
import { ResourceCardComponent } from '@components/resource-card/resource-card.component';
import { ResourceDetailsActionComponent } from '@components/resource-card/actions';
import { ResourceTypeIconComponent } from '@components/resource-card/resource-type-icon.component';
import { PerspectiveCategoryComponent } from '../perspective-category.component';
import {
  DnsGroup,
  DnsRecordSet,
  DnsRecordSelection,
  DnsResolverRelatedResource,
  DnsResource,
  DnsViewService,
  DnsVirtualNetworkLink
} from './dns-view.service';

@Component({
  selector: 'app-dns-view',
  standalone: true,
  imports: [
    FormsModule,
    PerspectiveCategoryComponent,
    ResourceCardComponent,
    ResourceDetailsActionComponent,
    ResourceTypeIconComponent
  ],
  templateUrl: './dns-view.component.html',
  styleUrl: './dns-view.component.scss'
})
export class DnsViewComponent {
  @Input() public resources: DnsResource[] = [];
  @Input() public resolverResources: DnsResolverRelatedResource[] = [];
  @Input() public privateEndpointIps: string[] = [];
  @Output() public resourceDetails = new EventEmitter<string>();
  @Output() public recordDetails = new EventEmitter<DnsRecordSelection>();

  public query = '';
  public unlinkedOnly = false;
  public selected: DnsResource | null = null;
  public links: DnsVirtualNetworkLink[] = [];
  public records: DnsRecordSet[] = [];
  public linksLoading = false;
  public recordsLoading = false;
  public linksError = '';
  public recordsError = '';
  public recordQuery = '';
  public expandedRulesets = new Set<string>();

  private linksRequest?: Subscription;
  private recordsRequest?: Subscription;

  constructor(private readonly dns: DnsViewService) {}

  public get groups(): Array<{ title: DnsGroup; resources: DnsResource[] }> {
    const filtered = this.resources.filter((resource) => {
      const unlinked = resource.dnsGroup === 'Private DNS zones'
        && Number(resource.properties['numberOfVirtualNetworkLinks'] ?? 0) === 0;
      return (!this.unlinkedOnly || unlinked)
        && matchesTextFilter(this.query, resource.name, resource.resourceGroup, resource.type);
    });
    const groupOrder: DnsGroup[] = ['Public DNS zones', 'Private DNS zones', 'DNS resolvers'];
    return groupOrder.flatMap((title) => {
      const resources = filtered.filter((resource) => resource.dnsGroup === title);
      return resources.length > 0 ? [{ title, resources }] : [];
    });
  }

  public get filteredRecords(): DnsRecordSet[] {
    return this.records.filter((record) => matchesTextFilter(
      this.recordQuery,
      record.name,
      this.fqdn(record),
      record.type,
      this.recordValue(record)
    ));
  }

  /**
   * Builds a stable DOM ID for a zone's expandable content.
   *
   * @param resource Zone whose content is being identified.
   * @returns A unique ID suitable for aria-controls.
   */
  public zoneContentId(resource: DnsResource): string {
    return `dns-zone-content-${encodeURIComponent(resource.id)}`;
  }

  public get recordGroups(): Array<{ type: string; records: DnsRecordSet[] }> {
    const grouped = new Map<string, DnsRecordSet[]>();
    for (const record of this.filteredRecords) {
      const type = this.recordType(record);
      const records = grouped.get(type) ?? [];
      records.push(record);
      grouped.set(type, records);
    }
    return [...grouped.entries()]
      .sort(([first], [second]) => first.localeCompare(second))
      .map(([type, records]) => ({ type, records }));
  }

  /**
   * Expands one DNS zone in place and loads its related records and links.
   *
   * @param resource Zone to expand.
   */
  public toggleZone(resource: DnsResource): void {
    if (this.selected?.id === resource.id) {
      this.closeZone();
      return;
    }

    this.linksRequest?.unsubscribe();
    this.recordsRequest?.unsubscribe();
    this.selected = resource;
    this.links = [];
    this.records = [];
    this.linksError = '';
    this.recordsError = '';
    this.recordQuery = '';
    this.linksLoading = resource.dnsGroup === 'Private DNS zones';
    this.recordsLoading = resource.dnsGroup !== 'DNS resolvers';

    if (resource.dnsGroup === 'Private DNS zones') {
      this.linksRequest = this.dns.loadLinks(resource).subscribe({
        next: (links) => this.links = links,
        error: () => {
          this.linksError = 'VNet links could not be loaded. Check access to this zone.';
          this.linksLoading = false;
        },
        complete: () => this.linksLoading = false
      });
    }
    if (resource.dnsGroup !== 'DNS resolvers') {
      this.recordsRequest = this.dns.loadRecords(resource).subscribe({
        next: (records) => this.records = records,
        error: () => {
          this.recordsError = 'Record sets could not be loaded. Check access to this zone.';
          this.recordsLoading = false;
        },
        complete: () => this.recordsLoading = false
      });
    }
  }

  /**
   * Collapses the expanded zone and cancels outstanding requests.
   */
  public closeZone(): void {
    this.linksRequest?.unsubscribe();
    this.recordsRequest?.unsubscribe();
    this.selected = null;
    this.links = [];
    this.records = [];
    this.linksLoading = false;
    this.recordsLoading = false;
    this.linksError = '';
    this.recordsError = '';
  }

  /**
   * Emits the selected record set for the networking perspective's resource pane.
   *
   * @param zone Zone that owns the record set.
   * @param record Record set to show.
   */
  public showRecordDetails(zone: DnsResource, record: DnsRecordSet): void {
    this.recordDetails.emit({ zone, record });
  }

  /**
   * Finds resolver endpoint resources directly owned by a resolver.
   *
   * @param resolver Resolver that owns the endpoint.
   * @param endpointType ARM child resource type to find.
   * @returns Matching endpoint resources in their original Resource Graph shape.
   */
  public resolverEndpoints(
    resolver: DnsResource,
    endpointType: 'inboundEndpoints' | 'outboundEndpoints'
  ): DnsResolverRelatedResource[] {
    const type = `microsoft.network/dnsresolvers/${endpointType}`.toLowerCase();
    return this.resolverResources.filter((resource) =>
      resource.type.toLowerCase() === type
      && this.isDirectChild(resource.id, resolver.id, endpointType)
    );
  }

  /**
   * Finds forwarding rulesets attached to this resolver's outbound endpoints.
   *
   * @param resolver Resolver whose outbound endpoints are being checked.
   * @returns Matching ruleset resources in their original Resource Graph shape.
   */
  public resolverForwardingRulesets(resolver: DnsResource): DnsResolverRelatedResource[] {
    const outboundEndpointIds = new Set(
      this.resolverEndpoints(resolver, 'outboundEndpoints')
        .map((endpoint) => endpoint.id.toLowerCase())
    );
    if (outboundEndpointIds.size === 0) {
      return [];
    }

    return this.resolverResources.filter((resource) => {
      if (resource.type.toLowerCase() !== 'microsoft.network/dnsforwardingrulesets') {
        return false;
      }

      const endpoints = resource.properties?.['dnsResolverOutboundEndpoints'];
      return Array.isArray(endpoints) && endpoints.some((endpoint: unknown) => {
        if (typeof endpoint !== 'object' || endpoint === null || !('id' in endpoint)) {
          return false;
        }
        return typeof endpoint.id === 'string'
          && outboundEndpointIds.has(endpoint.id.toLowerCase());
      });
    });
  }

  /**
   * Finds forwarding rules that belong to a ruleset.
   *
   * @param ruleset Ruleset that owns the rules.
   * @returns Matching rule resources in their original Resource Graph shape.
   */
  public forwardingRules(ruleset: DnsResolverRelatedResource): DnsResolverRelatedResource[] {
    return this.resolverResources.filter((resource) =>
      resource.type.toLowerCase()
        === 'microsoft.network/dnsforwardingrulesets/forwardingrules'
      && this.isDirectChild(resource.id, ruleset.id, 'forwardingRules')
    );
  }

  /**
   * Finds virtual network links that belong to a forwarding ruleset.
   *
   * @param ruleset Ruleset that owns the links.
   * @returns Matching link resources in their original Resource Graph shape.
   */
  public forwardingRulesetLinks(ruleset: DnsResolverRelatedResource): DnsResolverRelatedResource[] {
    return this.resolverResources.filter((resource) =>
      resource.type.toLowerCase()
        === 'microsoft.network/dnsforwardingrulesets/virtualnetworklinks'
      && this.isDirectChild(resource.id, ruleset.id, 'virtualNetworkLinks')
    );
  }

  /**
   * Toggles whether the child resources of a forwarding ruleset are rendered.
   *
   * @param rulesetId Ruleset whose disclosure was activated.
   */
  public toggleRulesetExpanded(rulesetId: string): void {
    if (this.expandedRulesets.has(rulesetId)) {
      this.expandedRulesets.delete(rulesetId);
      return;
    }

    this.expandedRulesets.add(rulesetId);
  }

  /**
   * Checks whether a ruleset's child-resource links are currently rendered.
   *
   * @param rulesetId Ruleset to check.
   * @returns Whether its details disclosure is open.
   */
  public isRulesetExpanded(rulesetId: string): boolean {
    return this.expandedRulesets.has(rulesetId);
  }

  /**
   * Returns the DNS record type from either its short or ARM-qualified type.
   *
   * @param record Record set to inspect.
   * @returns The short uppercase DNS record type.
   */
  public recordType(record: DnsRecordSet): string {
    const segments = record.type.split('/').filter(Boolean);
    return (segments.at(-1) ?? record.type).toLocaleUpperCase();
  }

  /**
   * Returns the ARM type for a record set.
   *
   * @param zone Zone that owns the record set.
   * @param record Record set whose type is requested.
   * @returns The full ARM resource type.
   */
  public recordResourceType(zone: DnsResource, record: DnsRecordSet): string {
    if (record.type.includes('/')) {
      return record.type;
    }

    return `${zone.type}/${this.recordType(record)}`;
  }

  /**
   * Returns the ARM resource ID for a record set.
   *
   * @param zone Zone that owns the record set.
   * @param record Record set whose ID is requested.
   * @returns The record set ARM resource ID.
   */
  public recordResourceId(zone: DnsResource, record: DnsRecordSet): string {
    return record.id ?? `${zone.id}/${this.recordType(record)}/${record.name}`;
  }

  public recordValue(record: DnsRecordSet): string {
    const properties = record.properties;
    const values: unknown = properties['aRecords'] ?? properties['aaaaRecords']
      ?? properties['caaRecords'] ?? properties['cnameRecord'] ?? properties['txtRecords']
      ?? properties['mxRecords'] ?? properties['nsRecords'] ?? properties['ptrRecords']
      ?? properties['soaRecord'] ?? properties['srvRecords'] ?? [];
    return this.formatValue(values);
  }

  public copy(value: string): void {
    void navigator.clipboard.writeText(value);
  }

  public fqdn(record: DnsRecordSet): string {
    if (record.name === '@') {
      return this.selected?.name ?? '';
    }
    return `${record.name}.${this.selected?.name ?? ''}`;
  }

  public vnetName(id: string): string {
    return id.split('/').filter(Boolean).at(-1) ?? id;
  }

  /**
   * Checks whether a resource ID is a direct child under the expected ARM collection.
   *
   * @param resourceId Candidate child resource ID.
   * @param parentId Parent resource ID.
   * @param collection ARM child collection segment.
   * @returns Whether the resource is in the parent's expected child collection.
   */
  private isDirectChild(resourceId: string, parentId: string, collection: string): boolean {
    return resourceId.toLowerCase().startsWith(`${parentId}/${collection}/`.toLowerCase());
  }

  public matchesPrivateEndpoint(record: DnsRecordSet): boolean {
    if (this.recordType(record) !== 'A') {
      return false;
    }
    return (record.properties['aRecords'] ?? []).some((entry) =>
      this.privateEndpointIps.includes(entry.ipv4Address ?? '')
    );
  }

  private formatValue(value: unknown): string {
    if (Array.isArray(value)) {
      return value.map((item) => this.formatValue(item)).filter(Boolean).join(', ');
    }
    if (typeof value === 'object' && value !== null) {
      return Object.values(value).map((item) => this.formatValue(item)).filter(Boolean).join(' ');
    }
    return value === undefined || value === null ? '' : String(value);
  }
}
