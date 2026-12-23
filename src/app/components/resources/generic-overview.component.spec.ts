import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ResourceOverviewConfig } from '@app/models/overview-config.model';
import { ResourceOverviewConfigService } from '@services/azome/resource-overview-config.service';
import { GenericOverviewComponent } from './generic-overview.component';

describe('GenericOverviewComponent badges', () => {
  let fixture: ComponentFixture<GenericOverviewComponent>;

  beforeEach(async () => {
    const configs = jasmine.createSpyObj<ResourceOverviewConfigService>(
      'ResourceOverviewConfigService', ['hasOverride']
    );
    configs.hasOverride.and.returnValue(false);

    await TestBed.configureTestingModule({
      imports: [GenericOverviewComponent],
      providers: [{ provide: ResourceOverviewConfigService, useValue: configs }]
    }).compileComponents();
    fixture = TestBed.createComponent(GenericOverviewComponent);
  });

  it('uses outlined defaults for unmapped field and table values while preserving mapped styles', () => {
    const config: ResourceOverviewConfig = {
      title: 'Overview',
      sections: [{
        fields: [
          { label: 'Unmapped', path: 'state', type: 'badge', badgeMap: { Stopped: 'neutral' } },
          { label: 'Default', path: 'state', type: 'badge', badgeMap: { Running: '' } },
          { label: 'Neutral', path: 'state', type: 'badge', badgeMap: { Running: 'neutral' } },
          { label: 'Success', path: 'state', type: 'badge', badgeMap: { Running: 'success' } },
          { label: 'Unknown style', path: 'state', type: 'badge', badgeMap: { Running: 'custom' } },
          {
            label: 'Items',
            path: 'items',
            type: 'table',
            columns: [{
              label: 'State',
              path: 'state',
              type: 'badge',
              badgeMap: { Running: 'success' }
            }]
          }
        ]
      }]
    };
    fixture.componentRef.setInput('resource', {
      type: 'test/type',
      state: 'Running',
      items: [{ state: 'Stopped' }, { state: 'Running' }]
    });
    fixture.componentRef.setInput('config', config);
    fixture.detectChanges();

    const badges = fixture.nativeElement.querySelectorAll('.overview-badge') as NodeListOf<HTMLElement>;
    expect(Array.from(badges).map((badge) => badge.className)).toEqual([
      'overview-badge default',
      'overview-badge default',
      'overview-badge neutral',
      'overview-badge success',
      'overview-badge neutral',
      'overview-badge default',
      'overview-badge success'
    ]);
    expect(getComputedStyle(badges[0]).backgroundColor).toBe('rgba(0, 0, 0, 0)');
    expect(getComputedStyle(badges[0]).borderStyle).toBe('solid');
    expect(getComputedStyle(badges[2]).backgroundColor).toBe('rgb(226, 232, 240)');
  });

  it('displays short resource IDs and copies the full ID for fields and table cells', () => {
    const networkSecurityGroupId = [
      '/subscriptions/sub/resourceGroups/rg/providers',
      'Microsoft.Network/networkSecurityGroups/web-nsg'
    ].join('/');
    const routeTableId = [
      '/subscriptions/sub/resourceGroups/rg/providers',
      'Microsoft.Network/routeTables/private-routes'
    ].join('/');
    const writeText = spyOn(navigator.clipboard, 'writeText').and.returnValue(Promise.resolve());
    fixture.componentRef.setInput('resource', {
      type: 'test/type',
      networkSecurityGroupId,
      subnets: [{ routeTableId }]
    });
    fixture.componentRef.setInput('config', {
      title: 'Overview',
      sections: [{
        fields: [
          {
            label: 'Network security group',
            path: 'networkSecurityGroupId',
            type: 'resource-id'
          },
          {
            label: 'Subnets',
            path: 'subnets',
            type: 'table',
            columns: [{
              label: 'Route table',
              path: 'routeTableId',
              type: 'resource-id'
            }]
          }
        ]
      }]
    });
    fixture.detectChanges();

    const names = fixture.nativeElement.querySelectorAll('.overview-resource-id') as NodeListOf<HTMLElement>;
    const copyButtons = fixture.nativeElement.querySelectorAll(
      '.resource-id-copy'
    ) as NodeListOf<HTMLButtonElement>;
    expect(Array.from(names).map((name) => name.textContent?.trim()))
      .toEqual(['web-nsg', 'private-routes']);
    expect(names[0].title).toBe(networkSecurityGroupId);
    expect(names[1].title).toBe(routeTableId);

    copyButtons[0].click();
    copyButtons[1].click();
    expect(writeText.calls.allArgs()).toEqual([[networkSecurityGroupId], [routeTableId]]);
  });

  it('shows configured empty text for empty fields and table cells', () => {
    fixture.componentRef.setInput('resource', {
      type: 'test/type',
      dnsServers: [],
      subnets: [{ routeTableId: null }]
    });
    fixture.componentRef.setInput('config', {
      title: 'Overview',
      sections: [{
        fields: [
          {
            label: 'DNS servers',
            path: 'dnsServers',
            type: 'list',
            emptyText: 'Azure-provided DNS (default)'
          },
          {
            label: 'Subnets',
            path: 'subnets',
            type: 'table',
            columns: [{
              label: 'Route table',
              path: 'routeTableId',
              type: 'resource-id',
              emptyText: 'Not associated'
            }]
          }
        ]
      }]
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('Azure-provided DNS (default)');
    expect(fixture.nativeElement.textContent).toContain('Not associated');
    expect(fixture.nativeElement.querySelector('.resource-id-copy')).toBeNull();
  });

  it('renders virtual network gateway settings from the shipped configuration', async () => {
    const response = await fetch('/config/overviews.json');
    expect(response.ok).toBeTrue();
    const configs: Record<string, ResourceOverviewConfig> = await response.json();
    const config = configs['microsoft.network/virtualnetworkgateways'];
    const resource = {
      type: 'Microsoft.Network/virtualNetworkGateways',
      sku: null,
      properties: {
        provisioningState: 'Succeeded',
        gatewayType: 'Vpn',
        vpnType: 'RouteBased',
        sku: { name: 'VpnGw1AZ' },
        activeActive: false,
        enableBgp: false,
        bgpSettings: { asn: 65515, bgpPeeringAddress: '192.0.2.1' },
        ipConfigurations: [
          {
            name: 'first',
            properties: {
              subnet: { id: '/networks/hub/subnets/GatewaySubnet' },
              publicIPAddress: { id: '/publicIPAddresses/gateway-ip' }
            }
          },
          {
            name: 'second',
            properties: {
              subnet: { id: '/networks/hub/subnets/GatewaySubnet' },
              publicIPAddress: { id: '/publicIPAddresses/secondary-ip' }
            }
          }
        ],
        vpnClientConfiguration: {
          vpnClientAddressPool: { addressPrefixes: ['10.0.0.0/24'] },
          vpnClientProtocols: ['OpenVPN'],
          vpnAuthenticationTypes: ['AAD']
        }
      }
    };
    fixture.componentRef.setInput('resource', resource);
    fixture.componentRef.setInput('config', config);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('VpnGw1AZ');
    expect(text).toContain('RouteBased');
    expect(text).toContain('GatewaySubnet');
    expect(text).toContain('gateway-ip');
    expect(text).toContain('secondary-ip');
    expect(text).toContain('10.0.0.0/24');
    expect(text).toContain('OpenVPN');
    expect(text).not.toContain('65515');

    fixture.componentRef.setInput('resource', {
      ...resource,
      properties: { ...resource.properties, enableBgp: true }
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('65515');
  });

  it('renders public and private DNS record sets from the shipped configuration', async () => {
    const response = await fetch('/config/overviews.json');
    expect(response.ok).toBeTrue();
    const configs: Record<string, ResourceOverviewConfig> = await response.json();
    const supportedTypes = [
      'microsoft.network/dnszones/a',
      'microsoft.network/dnszones/aaaa',
      'microsoft.network/dnszones/caa',
      'microsoft.network/dnszones/cname',
      'microsoft.network/dnszones/mx',
      'microsoft.network/dnszones/ns',
      'microsoft.network/dnszones/ptr',
      'microsoft.network/dnszones/soa',
      'microsoft.network/dnszones/srv',
      'microsoft.network/dnszones/txt',
      'microsoft.network/privatednszones/a',
      'microsoft.network/privatednszones/aaaa',
      'microsoft.network/privatednszones/cname',
      'microsoft.network/privatednszones/mx',
      'microsoft.network/privatednszones/ptr',
      'microsoft.network/privatednszones/soa',
      'microsoft.network/privatednszones/srv',
      'microsoft.network/privatednszones/txt'
    ];
    expect(supportedTypes.filter((type) => configs[type])).toEqual(supportedTypes);

    const records = [
      {
        type: 'microsoft.network/dnszones/ns',
        resource: {
          type: 'Microsoft.Network/dnsZones/NS',
          properties: {
            fqdn: 'tdp-dt-tietoallas.com.',
            TTL: 172800,
            NSRecords: [{ nsdname: 'ns1-04.azure-dns.com.' }]
          }
        },
        expectedValue: 'ns1-04.azure-dns.com.'
      },
      {
        type: 'microsoft.network/dnszones/soa',
        resource: {
          type: 'Microsoft.Network/dnsZones/SOA',
          properties: {
            fqdn: 'tdp-dt-tietoallas.com.',
            TTL: 3600,
            SOARecord: {
              email: 'azuredns-hostmaster.microsoft.com',
              host: 'ns1-04.azure-dns.com.',
              serialNumber: 1
            }
          }
        },
        expectedValue: 'azuredns-hostmaster.microsoft.com'
      },
      {
        type: 'microsoft.network/dnszones/txt',
        resource: {
          type: 'Microsoft.Network/dnsZones/TXT',
          properties: {
            fqdn: 'tdp-dt-tietoallas.com.',
            TTL: 3600,
            TXTRecords: [{ value: ['t48qu3jgj1d2h8jec7bgaaoj77'] }],
            metadata: { environment: 'Development' }
          }
        },
        expectedValue: 't48qu3jgj1d2h8jec7bgaaoj77'
      },
      {
        type: 'microsoft.network/privatednszones/a',
        resource: {
          type: 'Microsoft.Network/privateDnsZones/A',
          properties: {
            fqdn: 'dbstoragexie2rc2n2feay.privatelink.blob.core.windows.net.',
            ttl: 10,
            aRecords: [{ ipv4Address: '192.168.4.46' }],
            isAutoRegistered: false
          }
        },
        expectedValue: '192.168.4.46'
      }
    ];

    for (const record of records) {
      const config = configs[record.type];
      expect(config).toBeDefined();
      if (!config) {
        fail(`Missing overview configuration for ${record.type}`);
        continue;
      }

      fixture.componentRef.setInput('resource', record.resource);
      fixture.componentRef.setInput('config', config);
      fixture.detectChanges();

      const text = fixture.nativeElement.textContent as string;
      expect(text).toContain(record.expectedValue);
    }
  });

  it('renders DNS resolver endpoints and forwarding resources from the shipped configuration', async () => {
    const response = await fetch('/config/overviews.json');
    expect(response.ok).toBeTrue();
    const configs: Record<string, ResourceOverviewConfig> = await response.json();
    const resources = [
      {
        type: 'microsoft.network/dnsresolvers/inboundendpoints',
        resource: {
          type: 'Microsoft.Network/dnsResolvers/inboundEndpoints',
          properties: {
            provisioningState: 'Succeeded',
            ipConfigurations: [{
              privateIpAddress: '10.0.0.4',
              privateIpAllocationMethod: 'Dynamic',
              subnet: { id: '/virtualNetworks/hub/subnets/inbound' }
            }]
          }
        },
        expectedValues: ['10.0.0.4', 'inbound']
      },
      {
        type: 'microsoft.network/dnsresolvers/outboundendpoints',
        resource: {
          type: 'Microsoft.Network/dnsResolvers/outboundEndpoints',
          properties: {
            provisioningState: 'Succeeded',
            subnet: { id: '/virtualNetworks/hub/subnets/outbound' }
          }
        },
        expectedValues: ['outbound']
      },
      {
        type: 'microsoft.network/dnsforwardingrulesets',
        resource: {
          type: 'Microsoft.Network/dnsForwardingRulesets',
          properties: {
            dnsResolverOutboundEndpoints: [{ id: '/dnsResolvers/resolver/outboundEndpoints/outbound' }]
          }
        },
        expectedValues: ['outbound']
      },
      {
        type: 'microsoft.network/dnsforwardingrulesets/forwardingrules',
        resource: {
          type: 'Microsoft.Network/dnsForwardingRulesets/forwardingRules',
          properties: {
            domainName: 'corp.example.com.',
            forwardingRuleState: 'Enabled',
            targetDnsServers: [{ ipAddress: '10.1.0.53', port: 53 }]
          }
        },
        expectedValues: ['corp.example.com.', 'Enabled', '10.1.0.53', '53']
      },
      {
        type: 'microsoft.network/dnsforwardingrulesets/virtualnetworklinks',
        resource: {
          type: 'Microsoft.Network/dnsForwardingRulesets/virtualNetworkLinks',
          properties: {
            virtualNetwork: { id: '/virtualNetworks/spoke' }
          }
        },
        expectedValues: ['spoke']
      }
    ];

    for (const entry of resources) {
      const config = configs[entry.type];
      expect(config).toBeDefined();
      if (!config) {
        fail(`Missing overview configuration for ${entry.type}`);
        continue;
      }

      fixture.componentRef.setInput('resource', entry.resource);
      fixture.componentRef.setInput('config', config);
      fixture.detectChanges();

      const text = fixture.nativeElement.textContent as string;
      for (const value of entry.expectedValues) {
        expect(text).toContain(value);
      }
    }
  });
});
