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
});
