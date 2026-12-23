import { TestBed } from '@angular/core/testing';
import {
  LucideBrickWallShield,
  LucideChevronsLeftRightEllipsis,
  LucideCircleQuestionMark,
  LucideEthernetPort,
  LucideGlobe,
  LucideListTree,
  LucideShieldCheck
} from '@lucide/angular';
import { of } from 'rxjs';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { ResourceTypeIconComponent } from './resource-type-icon.component';

const networkCatalogIcons: Record<string, string> = {
  'microsoft.network/azurefirewalls': 'brick-wall-shield',
  'microsoft.network/privateendpoints': 'shield-check',
  'microsoft.network/networkinterfaces': 'ethernet-port',
  'microsoft.network/virtualnetworks': 'chevrons-left-right-ellipsis'
};

describe('ResourceTypeIconComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ResourceTypeIconComponent],
      providers: [{
        provide: ResourceCatalogService,
        useValue: {
          getEntry: (type: string) => {
            const normalizedType = type.toLowerCase();
            const icon = networkCatalogIcons[normalizedType];
            if (icon) {
              return of({ icon });
            }
            if (normalizedType === 'microsoft.insights/diagnosticsettings') {
              return of({ icon: 'list-tree' });
            }

            return of({ icon: 'circle-question-mark' });
          }
        }
      }]
    });
  });

  it('uses the workflow icon for diagnostic settings regardless of type casing', () => {
    const component = TestBed.runInInjectionContext(() => TestBed.createComponent(ResourceTypeIconComponent).componentInstance);
    for (const type of [
      'Microsoft.Insights/diagnosticSettings',
      'microsoft.insights/diagnosticsettings'
    ]) {
      component.type = type;
      expect(component.icon).toBe(LucideListTree.icon);
    }
  });

  it('uses the configured Lucide icons for network resources', () => {
    const component = TestBed.runInInjectionContext(() => TestBed.createComponent(ResourceTypeIconComponent).componentInstance);
    const networkIcons = [
      ['microsoft.network/azurefirewalls', LucideBrickWallShield.icon],
      ['microsoft.network/privateendpoints', LucideShieldCheck.icon],
      ['microsoft.network/networkinterfaces', LucideEthernetPort.icon],
      ['microsoft.network/virtualnetworks', LucideChevronsLeftRightEllipsis.icon]
    ] as const;

    for (const [type, icon] of networkIcons) {
      component.type = type;
      expect(component.icon).toBe(icon);
    }
  });

  it('uses the globe icon for DNS zones and record child resources', () => {
    const component = TestBed.runInInjectionContext(() => TestBed.createComponent(ResourceTypeIconComponent).componentInstance);
    for (const type of [
      'Microsoft.Network/dnsZones',
      'Microsoft.Network/privateDnsZones',
      'Microsoft.Network/privateDnsZones/A'
    ]) {
      component.type = type;
      expect(component.icon).toBe(LucideGlobe.icon);
    }
  });

  it('keeps the question mark for unknown resource types', () => {
    const component = TestBed.runInInjectionContext(() => TestBed.createComponent(ResourceTypeIconComponent).componentInstance);
    component.type = 'unknown/type';
    expect(component.icon).toBe(LucideCircleQuestionMark.icon);
  });
});
