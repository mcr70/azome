import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ResourceOverviewConfigService } from '@services/azome/resource-overview-config.service';
import { ResourceDetailRegistryService } from '@services/azome/resource-detail.registry';
import { ResourceDetailHostComponent } from './resource-detail-host.component';

describe('ResourceDetailHostComponent', () => {
  let fixture: ComponentFixture<ResourceDetailHostComponent>;
  let overviewConfigs: jasmine.SpyObj<ResourceOverviewConfigService>;

  beforeEach(async () => {
    overviewConfigs = jasmine.createSpyObj<ResourceOverviewConfigService>(
      'ResourceOverviewConfigService',
      ['getConfig', 'hasOverride', 'getOverriddenTypes', 'saveOverride', 'removeOverride']
    );
    overviewConfigs.getConfig.and.returnValue({
      title: 'Storage account overview',
      sections: [{
        title: 'Account',
        fields: [{ label: 'Access tier', path: 'properties.accessTier', type: 'text' }]
      }]
    });
    overviewConfigs.hasOverride.and.returnValue(true);
    overviewConfigs.getOverriddenTypes.and.returnValue(['microsoft.storage/storageaccounts']);

    await TestBed.configureTestingModule({
      imports: [ResourceDetailHostComponent],
      providers: [
        ResourceDetailRegistryService,
        { provide: ResourceOverviewConfigService, useValue: overviewConfigs }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(ResourceDetailHostComponent);
    fixture.componentRef.setInput('resource', {
      id: '/subscriptions/sub/resourceGroups/rg/providers/Microsoft.Storage/storageAccounts/store',
      name: 'store',
      type: 'Microsoft.Storage/storageAccounts',
      properties: { accessTier: 'Hot' }
    });
    fixture.detectChanges();
  });

  it('uses the generic overview and shows the configured Storage Account fields', () => {
    expect(fixture.componentInstance.currentComponent.name).toBe('GenericOverviewComponent');
    expect(fixture.nativeElement.textContent).toContain('Access tier');
    expect(fixture.nativeElement.textContent).toContain('Hot');
    expect(fixture.nativeElement.textContent).toContain('Customized');
  });

  it('uses the generic overview for virtual networks when no detail component is registered', () => {
    overviewConfigs.getConfig.and.returnValue({
      title: 'Virtual network overview',
      sections: [{
        title: 'Address space',
        fields: [{
          label: 'Address prefixes',
          path: 'properties.addressSpace.addressPrefixes',
          type: 'list'
        }]
      }]
    });
    fixture.componentRef.setInput('resource', {
      id: '/subscriptions/sub/resourceGroups/rg/providers/Microsoft.Network/virtualNetworks/vnet',
      name: 'vnet',
      type: 'Microsoft.Network/virtualNetworks',
      properties: { addressSpace: { addressPrefixes: ['10.0.0.0/16'] } }
    });
    fixture.detectChanges();

    expect(fixture.componentInstance.currentComponent.name).toBe('GenericOverviewComponent');
    expect(fixture.nativeElement.textContent).toContain('Address prefixes');
    expect(fixture.nativeElement.textContent).toContain('10.0.0.0/16');
  });

  it('opens and closes the overview editor', () => {
    const editButton = Array.from(
      fixture.nativeElement.querySelectorAll('.edit-overview') as NodeListOf<HTMLButtonElement>
    ).find((button) => button.textContent?.includes('Edit overview')) as HTMLButtonElement;
    editButton.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-overview-builder')).not.toBeNull();

    const cancelButton = fixture.nativeElement.querySelector('app-overview-builder button.quiet') as HTMLButtonElement;
    cancelButton.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-overview-builder')).toBeNull();
  });

  it('uses the generic overview for Log Analytics workspaces', () => {
    overviewConfigs.getConfig.and.returnValue({
      title: 'Log Analytics workspace overview',
      sections: [{
        title: 'Workspace',
        fields: [{ label: 'Workspace ID', path: 'properties.customerId', type: 'copyable' }]
      }]
    });
    fixture.componentRef.setInput('resource', {
      id: '/subscriptions/sub/resourceGroups/rg/providers/Microsoft.OperationalInsights/workspaces/law',
      name: 'law',
      type: 'Microsoft.OperationalInsights/workspaces',
      properties: { customerId: 'workspace-customer-id' }
    });
    fixture.detectChanges();

    expect(fixture.componentInstance.currentComponent.name).toBe('GenericOverviewComponent');
    expect(fixture.nativeElement.textContent).toContain('Workspace ID');
    expect(fixture.nativeElement.textContent).toContain('workspace-customer-id');
  });

  it('uses the generic overview for Cosmos DB accounts', () => {
    overviewConfigs.getConfig.and.returnValue({
      title: 'Cosmos DB account overview',
      sections: [{
        title: 'Account',
        fields: [{ label: 'Consistency', path: 'properties.consistencyPolicy.defaultConsistencyLevel', type: 'text' }]
      }]
    });
    fixture.componentRef.setInput('resource', {
      id: '/subscriptions/sub/resourceGroups/rg/providers/Microsoft.DocumentDB/databaseAccounts/db',
      name: 'db',
      type: 'Microsoft.DocumentDB/databaseAccounts',
      properties: { consistencyPolicy: { defaultConsistencyLevel: 'Session' } }
    });
    fixture.detectChanges();

    expect(fixture.componentInstance.currentComponent.name).toBe('GenericOverviewComponent');
    expect(fixture.nativeElement.textContent).toContain('Consistency');
    expect(fixture.nativeElement.textContent).toContain('Session');
  });

  it('renders the Web App hostname as a link that opens in a new tab', () => {
    overviewConfigs.getConfig.and.returnValue({
      title: 'Web app overview',
      sections: [{
        title: 'Application',
        fields: [{ label: 'Default hostname', path: 'properties.defaultHostName', type: 'link', prefix: 'https://' }]
      }]
    });
    fixture.componentRef.setInput('resource', {
      id: '/subscriptions/sub/resourceGroups/rg/providers/Microsoft.Web/sites/web',
      name: 'web',
      type: 'Microsoft.Web/sites',
      properties: { defaultHostName: 'web.example.azurewebsites.net' }
    });
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('a') as HTMLAnchorElement;
    expect(fixture.componentInstance.currentComponent.name).toBe('GenericOverviewComponent');
    expect(link.href).toBe('https://web.example.azurewebsites.net/');
    expect(link.target).toBe('_blank');
    expect(fixture.nativeElement.querySelector('input')).toBeNull();
  });
});
