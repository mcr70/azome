import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  BADGE_STYLES,
  isBadgeStyle,
  OverviewField,
  OverviewFieldType,
  OverviewSection,
  OverviewTableColumn,
  ResourceOverviewConfig
} from '@app/models/overview-config.model';
import { ResourceOverviewConfigService } from '@services/azome/resource-overview-config.service';
import { ExtractedFieldCandidate, extractResourcePaths } from './extract-resource-paths';
import { resolveOverviewPath } from './resolve-overview-path';

@Component({
  selector: 'app-overview-builder',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './overview-builder.component.html',
  styleUrl: './overview-builder.component.scss'
})
export class OverviewBuilderComponent {
  @Input({ required: true }) resource: any;
  @Input() initialConfig: ResourceOverviewConfig | null = null;
  @Output() saved = new EventEmitter<ResourceOverviewConfig>();
  @Output() cancelled = new EventEmitter<void>();
  @Output() reset = new EventEmitter<ResourceOverviewConfig | null>();

  public readonly types: OverviewFieldType[] = [
    'text',
    'number',
    'date',
    'boolean',
    'badge',
    'link',
    'copyable',
    'resource-id',
    'list',
    'split-list',
    'table',
    'json'
  ];
  public readonly badgeStyles = BADGE_STYLES;
  public search = '';
  public copied = false;
  public config: ResourceOverviewConfig = { title: 'Overview', sections: [] };
  public overrideTypes: string[] = [];
  public selectedSectionIndex = -1;

  private readonly advancedOptionsInitialState = new WeakMap<object, boolean>();

  constructor(private readonly configs: ResourceOverviewConfigService) {}

  ngOnInit(): void {
    this.config = structuredClone(this.initialConfig ?? { title: 'Overview', sections: [] });
    this.selectedSectionIndex = this.config.sections.length > 0 ? 0 : -1;
  }

  hasSavedOverride(): boolean { return this.configs.hasOverride(this.resource?.type ?? ''); }
  refreshOverrideTypes(): void { this.overrideTypes = this.configs.getOverriddenTypes(); }

  get candidates(): ExtractedFieldCandidate[] {
    const query = this.search.toLowerCase();
    return extractResourcePaths(this.resource).filter(candidate => `${candidate.path} ${String(candidate.sampleValue)}`.toLowerCase().includes(query));
  }

  hasField(path: string): boolean { return this.config.sections.some(section => section.fields.some(field => field.path === path)); }
  addSection(): void {
    this.config.sections.push({ title: 'New section', fields: [] });
    this.selectedSectionIndex = this.config.sections.length - 1;
  }

  selectSection(index: number): void {
    if (index >= 0 && index < this.config.sections.length) {
      this.selectedSectionIndex = index;
    }
  }

  get selectedSectionTitle(): string {
    return this.config.sections[this.selectedSectionIndex]?.title || 'General';
  }

  /**
   * Determines whether advanced options should initially be expanded.
   *
   * @param item Overview field or table column to inspect.
   * @returns Whether the item has a configured empty-value message.
   */
  public initiallyExpandAdvancedOptions(item: OverviewField | OverviewTableColumn): boolean {
    if (!this.advancedOptionsInitialState.has(item)) {
      this.advancedOptionsInitialState.set(item, Boolean(item.emptyText));
    }

    return this.advancedOptionsInitialState.get(item) ?? false;
  }

  addField(candidate: ExtractedFieldCandidate): void {
    if (!this.config.sections.length) {
      this.config.sections.push({ title: 'General', fields: [] });
      this.selectedSectionIndex = 0;
    }

    if (this.selectedSectionIndex < 0 || this.selectedSectionIndex >= this.config.sections.length) {
      this.selectedSectionIndex = 0;
    }

    this.config.sections[this.selectedSectionIndex].fields.push({
      label: candidate.suggestedLabel,
      path: candidate.path,
      type: candidate.suggestedType,
      columns: candidate.suggestedColumns
    });
  }

  moveSection(index: number, direction: number): void {
    const target = index + direction;
    if (target < 0 || target >= this.config.sections.length) return;

    this.move(this.config.sections, index, direction);
    if (this.selectedSectionIndex === index) {
      this.selectedSectionIndex = target;
    } else if (this.selectedSectionIndex === target) {
      this.selectedSectionIndex = index;
    }
  }

  moveField(section: OverviewSection, index: number, direction: number): void {
    this.selectSection(this.config.sections.indexOf(section));
    this.move(section.fields, index, direction);
  }

  removeSection(index: number): void {
    const wasSelected = this.selectedSectionIndex === index;
    this.config.sections.splice(index, 1);

    if (!this.config.sections.length) {
      this.selectedSectionIndex = -1;
    } else if (wasSelected) {
      this.selectedSectionIndex = Math.min(index, this.config.sections.length - 1);
    } else if (index < this.selectedSectionIndex) {
      this.selectedSectionIndex -= 1;
    }
  }

  removeField(section: OverviewSection, index: number): void {
    this.selectSection(this.config.sections.indexOf(section));
    section.fields.splice(index, 1);
  }
  addColumn(field: OverviewField): void { field.columns = [...(field.columns ?? []), { label: 'Column', path: '' }]; }
  removeColumn(field: OverviewField, index: number): void { field.columns?.splice(index, 1); }
  /**
   * Adds a badge value with the default outlined style.
   *
   * @param field Field whose badge mapping is being edited.
   */
  addBadgeMap(field: OverviewField): void {
    field.badgeMap = { ...(field.badgeMap ?? {}), 'New value': '' };
  }
  renameBadge(field: OverviewField, oldKey: string, newKey: string): void {
    field.badgeMap = Object.fromEntries(
      Object.entries(field.badgeMap ?? {}).map(([key, value]) => [
        key === oldKey ? newKey : key,
        value
      ])
    );
  }
  removeBadgeMap(field: OverviewField, key: string): void {
    const map = { ...(field.badgeMap ?? {}) };
    delete map[key];
    field.badgeMap = map;
  }

  /** Returns whether the style is part of the supported badge style list. */
  isKnownBadgeStyle(style: string | null | undefined): boolean {
    return isBadgeStyle(style);
  }

  /**
   * Selects the style used to display a badge preview.
   *
   * @param style Configured badge style, if present.
   * @returns The outlined default, a supported style, or neutral for an unknown style.
   */
  badgePreviewStyle(style: string | null | undefined): string {
    if (!style) {
      return 'default';
    }

    return isBadgeStyle(style) ? style : 'neutral';
  }

  /**
   * Finds a current resource value without a badge mapping.
   *
   * @param field Badge field to check against the current resource.
   * @returns The unmapped value, or null when no warning is needed.
   */
  unmappedBadgeValue(field: OverviewField): string | null {
    const value = resolveOverviewPath(this.resource, field);
    if (value === null || value === undefined || value === '') {
      return null;
    }

    const key = String(value);
    return Object.hasOwn(field.badgeMap ?? {}, key) ? null : key;
  }
  save(): void { this.configs.saveOverride(this.resource.type, this.config); this.refreshOverrideTypes(); this.saved.emit(this.config); }
  resetToDefault(): void { this.configs.removeOverride(this.resource.type); this.refreshOverrideTypes(); this.reset.emit(this.configs.getConfig(this.resource.type)); }
  removeOverride(type: string): void { this.configs.removeOverride(type); this.refreshOverrideTypes(); }
  clearAllOverrides(): void { this.configs.clearAllOverrides(); this.refreshOverrideTypes(); this.reset.emit(this.configs.getConfig(this.resource.type)); }
  cancel(): void { this.cancelled.emit(); }
  async copyJson(): Promise<void> {
    await navigator.clipboard.writeText(this.configs.exportConfigJson(this.resource.type, this.config));
    this.copied = true;
    setTimeout(() => this.copied = false, 1500);
  }
  async copyAllOverridesJson(): Promise<void> {
    const all: Record<string, ResourceOverviewConfig> = {};
    for (const type of this.overrideTypes) {
      const config = this.configs.getConfig(type);
      if (config) all[type] = config;
    }
    await navigator.clipboard.writeText(JSON.stringify(all, null, 2));
  }

  private move<T>(items: T[], index: number, direction: number): void {
    const target = index + direction;
    if (target < 0 || target >= items.length) return;
    [items[index], items[target]] = [items[target], items[index]];
  }
}
