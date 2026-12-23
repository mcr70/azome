import { TestBed } from '@angular/core/testing';
import {
  LucideBrickWallShield,
  LucideChevronsLeftRightEllipsis,
  LucideCircleQuestionMark,
  LucideEthernetPort,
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
            const icon = networkCatalogIcons[normalizedType]
              ?? (normalizedType === 'microsoft.insights/diagnosticsettings'
                ? 'list-tree'
                : 'circle-question-mark');

            return of({ icon });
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

  it('keeps the question mark for unknown resource types', () => {
    const component = TestBed.runInInjectionContext(() => TestBed.createComponent(ResourceTypeIconComponent).componentInstance);
    component.type = 'unknown/type';
    expect(component.icon).toBe(LucideCircleQuestionMark.icon);
  });
});
