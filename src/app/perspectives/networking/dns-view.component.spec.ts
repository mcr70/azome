import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import {
  DnsRecordSet,
  DnsResolverRelatedResource,
  DnsResource,
  DnsViewService
} from './dns-view.service';
import { DnsViewComponent } from './dns-view.component';

describe('DnsViewComponent', () => {
  let fixture: ComponentFixture<DnsViewComponent>;
  let component: DnsViewComponent;
  let service: jasmine.SpyObj<DnsViewService>;

  const privateZone: DnsResource = {
    id: '/subscriptions/test/resourceGroups/dns/providers/Microsoft.Network/privateDnsZones/internal.test',
    name: 'internal.test',
    type: 'microsoft.network/privatednszones',
    dnsGroup: 'Private DNS zones',
    resourceGroup: 'dns',
    subscriptionId: 'test',
    properties: { numberOfVirtualNetworkLinks: 0, numberOfRecordSets: 3 }
  };
  const publicZone: DnsResource = {
    ...privateZone,
    id: '/subscriptions/test/resourceGroups/public/providers/Microsoft.Network/dnsZones/example.com',
    name: 'example.com',
    type: 'microsoft.network/dnszones',
    dnsGroup: 'Public DNS zones',
    resourceGroup: 'public'
  };
  const resolver: DnsResource = {
    ...privateZone,
    id: '/subscriptions/test/resourceGroups/dns/providers/Microsoft.Network/dnsResolvers/resolver',
    name: 'resolver',
    type: 'microsoft.network/dnsresolvers',
    dnsGroup: 'DNS resolvers'
  };

  beforeEach(async () => {
    service = jasmine.createSpyObj<DnsViewService>('DnsViewService', ['loadLinks', 'loadRecords']);
    service.loadLinks.and.returnValue(of([]));
    service.loadRecords.and.returnValue(of([]));
    const catalog = jasmine.createSpyObj<ResourceCatalogService>(
      'ResourceCatalogService',
      ['getEntry']
    );
    catalog.getEntry.and.returnValue(of({
      icon: 'globe',
      category: 'Networking',
      capabilities: { metrics: false, logs: false }
    }));

    await TestBed.configureTestingModule({
      imports: [DnsViewComponent],
      providers: [
        { provide: DnsViewService, useValue: service },
        { provide: ResourceCatalogService, useValue: catalog }
      ]
    }).compileComponents();
    fixture = TestBed.createComponent(DnsViewComponent);
    component = fixture.componentInstance;
    component.resources = [publicZone, privateZone];
    fixture.detectChanges();
  });

  it('groups public and private zones and omits the empty resolver group', () => {
    expect(component.groups.map((group) => group.title)).toEqual([
      'Public DNS zones',
      'Private DNS zones'
    ]);
    expect(fixture.nativeElement.textContent).toContain('Public DNS zones');
    expect(fixture.nativeElement.textContent).toContain('Private DNS zones');
    expect(fixture.nativeElement.textContent).not.toContain('DNS resolvers');
  });

  it('shows resolver group only when resolvers exist', () => {
    component.resources = [resolver];
    fixture.detectChanges();
    expect(component.groups.map((group) => group.title)).toEqual(['DNS resolvers']);
  });

  it('links resolver endpoints, forwarding rules, and VNet links to their detail resources', () => {
    const inbound: DnsResolverRelatedResource = {
      id: `${resolver.id}/inboundEndpoints/inbound`,
      name: 'inbound',
      type: 'Microsoft.Network/dnsResolvers/inboundEndpoints',
      properties: {
        ipConfigurations: [{ privateIpAddress: '10.0.0.4' }]
      }
    };
    const outbound: DnsResolverRelatedResource = {
      id: `${resolver.id}/outboundEndpoints/outbound`,
      name: 'outbound',
      type: 'Microsoft.Network/dnsResolvers/outboundEndpoints',
      properties: { subnet: { id: '/subnets/dns-outbound' } }
    };
    const ruleset: DnsResolverRelatedResource = {
      id: '/subscriptions/test/resourceGroups/dns/providers/Microsoft.Network/dnsForwardingRulesets/corp',
      name: 'corp',
      type: 'Microsoft.Network/dnsForwardingRulesets',
      properties: { dnsResolverOutboundEndpoints: [{ id: outbound.id }] }
    };
    const rule: DnsResolverRelatedResource = {
      id: `${ruleset.id}/forwardingRules/corp`,
      name: 'corp',
      type: 'Microsoft.Network/dnsForwardingRulesets/forwardingRules',
      properties: { domainName: 'corp.example.com.' }
    };
    const link: DnsResolverRelatedResource = {
      id: `${ruleset.id}/virtualNetworkLinks/spoke`,
      name: 'spoke',
      type: 'Microsoft.Network/dnsForwardingRulesets/virtualNetworkLinks',
      properties: { virtualNetwork: { id: '/virtualNetworks/spoke' } }
    };
    component.resources = [resolver];
    component.resolverResources = [inbound, outbound, ruleset, rule, link];
    fixture.detectChanges();

    expect(component.resolverForwardingRulesets(resolver)).toEqual([ruleset]);
    expect(component.forwardingRules(ruleset)).toEqual([rule]);
    expect(component.forwardingRulesetLinks(ruleset)).toEqual([link]);
    expect(fixture.nativeElement.textContent).toContain('1 forwarding rules, 1 VNet links');
    expect(fixture.nativeElement.textContent).not.toContain('corp.example.com.');

    const element = fixture.nativeElement as HTMLElement;
    const disclosure = element.querySelector<HTMLDetailsElement>(
      '.dns-resolver-ruleset-details'
    )!;
    disclosure.querySelector('summary')!.click();
    fixture.detectChanges();
    expect(disclosure.open).toBeTrue();
    expect(fixture.nativeElement.textContent).toContain('corp.example.com.');
    expect(fixture.nativeElement.textContent).toContain('VNet: spoke');

    const detailsSpy = jasmine.createSpy('resourceDetails');
    component.resourceDetails.subscribe(detailsSpy);
    element.querySelector<HTMLButtonElement>(
      '[aria-label="Show details for inbound endpoint inbound"]'
    )!.click();
    element.querySelector<HTMLButtonElement>(
      '[aria-label="Show details for outbound endpoint outbound"]'
    )!.click();
    element.querySelector<HTMLButtonElement>(
      '[aria-label="Show details for forwarding ruleset corp"]'
    )!.click();
    element.querySelector<HTMLButtonElement>(
      '[aria-label="Show details for forwarding rule corp"]'
    )!.click();
    element.querySelector<HTMLButtonElement>(
      '[aria-label="Show details for ruleset virtual network link spoke"]'
    )!.click();
    expect(detailsSpy.calls.allArgs()).toEqual([
      [inbound.id],
      [outbound.id],
      [ruleset.id],
      [rule.id],
      [link.id]
    ]);
  });

  it('filters unlinked private zones and resource names', () => {
    component.resources = [privateZone, publicZone, { ...privateZone, id: '/linked', properties: { numberOfVirtualNetworkLinks: 1 } }];
    component.unlinkedOnly = true;
    expect(component.groups.flatMap((group) => group.resources.map((resource) => resource.name)))
      .toEqual(['internal.test']);
    component.unlinkedOnly = false;
    component.query = 'example';
    expect(component.groups.flatMap((group) => group.resources.map((resource) => resource.name)))
      .toEqual(['example.com']);
  });

  it('expands a zone in place and loads its record cards lazily', () => {
    const loadRecords = new Subject<DnsRecordSet[]>();
    service.loadRecords.and.returnValue(loadRecords);
    fixture.detectChanges();
    const detailsSpy = jasmine.createSpy('recordDetails');
    component.recordDetails.subscribe(detailsSpy);
    const element = fixture.nativeElement as HTMLElement;
    const button = element.querySelector<HTMLButtonElement>(
      '[aria-label="Expand DNS zone example.com"]'
    )!;
    button.click();
    fixture.detectChanges();
    expect(component.selected).toBe(publicZone);
    expect(service.loadRecords).toHaveBeenCalledOnceWith(publicZone);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    const expandedZone = element.querySelector(
      '.dns-zone-list .dns-zone'
    ) as HTMLElement;
    const expandedContent = expandedZone.querySelector('.dns-zone-content') as HTMLElement;
    expect(expandedContent.hidden).toBeFalse();
    expect(expandedContent.textContent).toContain('Loading record sets');

    const record: DnsRecordSet = {
      id: `${publicZone.id}/A/www`,
      name: 'www',
      type: 'Microsoft.Network/dnsZones/A',
      properties: { ttl: 300, aRecords: [{ ipv4Address: '203.0.113.8' }] }
    };
    loadRecords.next([record]);
    loadRecords.complete();
    fixture.detectChanges();
    expect(component.recordGroups.map((group) => group.type)).toEqual(['A']);
    expect(expandedContent.textContent).toContain('Type: A');
    expect(expandedContent.textContent).toContain('203.0.113.8');

    expandedContent.querySelector<HTMLButtonElement>(
      '[aria-label="Show details for www.example.com"]'
    )!.click();
    expect(detailsSpy).toHaveBeenCalledOnceWith({ zone: publicZone, record });
  });

  it('shows record load errors inside the zone detail section', () => {
    service.loadRecords.and.returnValue(throwError(() => new Error('Forbidden')));
    component.toggleZone(publicZone);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent)
      .toContain('Record sets could not be loaded');
  });

  it('formats A, CNAME, and TXT values and matches known private endpoint IPs', () => {
    const records: DnsRecordSet[] = [
      { name: 'api', type: 'A', properties: { aRecords: [{ ipv4Address: '10.0.0.4' }] } },
      { name: 'www', type: 'CNAME', properties: { cnameRecord: { cname: 'api.example.com' } } },
      { name: 'note', type: 'TXT', properties: { txtRecords: [{ value: ['hello', 'world'] }] } }
    ];
    component.selected = privateZone;
    component.records = records;
    component.privateEndpointIps = ['10.0.0.4'];
    expect(component.recordValue(records[0])).toBe('10.0.0.4');
    expect(component.recordValue(records[1])).toBe('api.example.com');
    expect(component.recordValue(records[2])).toBe('hello, world');
    expect(component.recordType({
      ...records[0],
      type: 'Microsoft.Network/privateDnsZones/A'
    })).toBe('A');
    expect(component.matchesPrivateEndpoint(records[0])).toBeTrue();
    expect(component.fqdn(records[0])).toBe('api.internal.test');
  });

  it('collapses the zone detail section when its toggle is clicked again', () => {
    component.toggleZone(privateZone);
    component.toggleZone(privateZone);
    fixture.detectChanges();
    expect(component.selected).toBeNull();
    const zoneContent = fixture.nativeElement.querySelector(
      '.dns-zone-content'
    ) as HTMLElement;
    expect(zoneContent.hidden).toBeTrue();
  });
});
