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
});
