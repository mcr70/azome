import { TestBed } from '@angular/core/testing';
import { LucideCircleQuestionMark, LucideListTree } from '@lucide/angular';
import { of } from 'rxjs';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';
import { ResourceTypeIconComponent } from './resource-type-icon.component';

describe('ResourceTypeIconComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ResourceTypeIconComponent],
      providers: [{
        provide: ResourceCatalogService,
        useValue: {
          getEntry: (type: string) => of({
            icon: type.toLowerCase() === 'microsoft.insights/diagnosticsettings'
              ? 'list-tree'
              : 'circle-question-mark'
          })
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

  it('keeps the question mark for unknown resource types', () => {
    const component = TestBed.runInInjectionContext(() => TestBed.createComponent(ResourceTypeIconComponent).componentInstance);
    component.type = 'unknown/type';
    expect(component.icon).toBe(LucideCircleQuestionMark.icon);
  });
});
