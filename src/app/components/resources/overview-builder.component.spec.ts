import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ResourceOverviewConfig } from '@app/models/overview-config.model';
import { ResourceOverviewConfigService } from '@services/azome/resource-overview-config.service';
import { OverviewBuilderComponent } from './overview-builder.component';

describe('OverviewBuilderComponent badge mappings', () => {
  let fixture: ComponentFixture<OverviewBuilderComponent>;
  const config: ResourceOverviewConfig = {
    title: 'Overview',
    sections: [{
      fields: [{
        label: 'State',
        path: 'properties.state',
        type: 'badge',
        badgeMap: { Running: 'success', Stopped: 'neutral' }
      }]
    }]
  };

  beforeEach(async () => {
    const configs = jasmine.createSpyObj<ResourceOverviewConfigService>(
      'ResourceOverviewConfigService', ['hasOverride']
    );
    configs.hasOverride.and.returnValue(false);

    await TestBed.configureTestingModule({
      imports: [OverviewBuilderComponent],
      providers: [{ provide: ResourceOverviewConfigService, useValue: configs }]
    }).compileComponents();
    fixture = TestBed.createComponent(OverviewBuilderComponent);
    fixture.componentRef.setInput('resource', {
      type: 'test/type',
      properties: { state: 'Running' }
    });
    fixture.componentRef.setInput('initialConfig', config);
    fixture.detectChanges();
  });

  it('notifies when the current value is no longer mapped and clears the notice when restored', () => {
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.badge-mapping-notice')).toBeNull();
    const valueInput = element.querySelector('.badge-row input') as HTMLInputElement;

    valueInput.value = 'Runningxxxxx';
    valueInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    expect(element.querySelector('.badge-mapping-notice')?.textContent)
      .toContain('Current resource value Running has no badge mapping.');
    expect(fixture.componentInstance.config.sections[0].fields[0].badgeMap?.['Stopped'])
      .toBe('neutral');

    valueInput.value = 'Running';
    valueInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(element.querySelector('.badge-mapping-notice')).toBeNull();
  });

  it('adds new mappings with an outlined default while keeping explicit neutral mappings', async () => {
    const element = fixture.nativeElement as HTMLElement;
    const addButton = element.querySelector('.sub-editor .sub-heading button') as HTMLButtonElement;
    addButton.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const rows = Array.from(element.querySelectorAll('.badge-row'));
    const newRow = rows.find((row) => row.querySelector('input')?.value === 'New value');
    const neutralRow = rows.find((row) => row.querySelector('input')?.value === 'Stopped');
    expect(newRow?.querySelector('select')?.value).toBe('');
    expect(newRow?.querySelector('select')?.classList.contains('default')).toBeTrue();
    expect(neutralRow?.querySelector('select')?.classList.contains('neutral')).toBeTrue();
  });

  it('uses the fallback path and handles falsy values without warning for missing data', () => {
    const field = fixture.componentInstance.config.sections[0].fields[0];
    field.fallbackPath = 'properties.fallback';
    fixture.componentRef.setInput('resource', {
      type: 'test/type',
      properties: { state: null, fallback: 0 }
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.badge-mapping-notice')?.textContent).toContain('0');

    fixture.componentRef.setInput('resource', {
      type: 'test/type',
      properties: { state: null, fallback: false }
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.badge-mapping-notice')?.textContent).toContain('false');

    fixture.componentRef.setInput('resource', { type: 'test/type', properties: {} });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.badge-mapping-notice')).toBeNull();
  });
});
