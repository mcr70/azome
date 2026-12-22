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
});
