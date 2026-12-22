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

  it('edits resource-id types and empty text for fields and table columns', async () => {
    fixture.componentInstance.config.sections[0].fields.push(
      {
        label: 'Resource ID',
        path: 'properties.resourceId',
        type: 'resource-id',
        emptyText: 'Not configured'
      },
      {
        label: 'References',
        path: 'properties.references',
        type: 'table',
        columns: [{
          label: 'Target',
          path: 'targetId',
          type: 'resource-id',
          emptyText: 'No target'
        }]
      }
    );
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const fieldCards = Array.from(
      fixture.nativeElement.querySelectorAll('.field-card') as NodeListOf<HTMLElement>
    );
    const resourceIdCard = fieldCards.find((card) =>
      card.querySelector('.field-heading strong')?.textContent === 'Resource ID'
    ) as HTMLElement;
    const tableCard = fieldCards.find((card) =>
      card.querySelector('.field-heading strong')?.textContent === 'References'
    ) as HTMLElement;
    const stateCard = fieldCards.find((card) =>
      card.querySelector('.field-heading strong')?.textContent === 'State'
    ) as HTMLElement;

    expect((stateCard.querySelector('.advanced-options') as HTMLDetailsElement).open)
      .toBeFalse();
    expect((resourceIdCard.querySelector('.advanced-options') as HTMLDetailsElement).open)
      .toBeTrue();
    expect((resourceIdCard.querySelector('.field-grid select') as HTMLSelectElement)
      .selectedOptions[0].textContent?.trim())
      .toBe('resource-id');
    expect((resourceIdCard.querySelector('.empty-text-input input') as HTMLInputElement).value)
      .toBe('Not configured');
    expect((tableCard.querySelector('.table-column-row select') as HTMLSelectElement).value)
      .toBe('resource-id');
    const tableAdvancedOptions = tableCard.querySelectorAll(
      '.advanced-options'
    ) as NodeListOf<HTMLDetailsElement>;
    expect(tableAdvancedOptions[0].open).toBeFalse();
    expect(tableAdvancedOptions[1].open).toBeTrue();
    const tableEmptyTextInputs = tableCard.querySelectorAll(
      '.empty-text-input input'
    ) as NodeListOf<HTMLInputElement>;
    expect(tableEmptyTextInputs[1].value)
      .toBe('No target');
  });
});
