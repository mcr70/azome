import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { OverviewField, OverviewFieldType, OverviewSection, ResourceOverviewConfig } from '@app/models/overview-config.model';
import { ResourceOverviewConfigService } from '@services/azome/resource-overview-config.service';
import { ExtractedFieldCandidate, extractResourcePaths } from './extract-resource-paths';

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

  public readonly types: OverviewFieldType[] = ['text', 'number', 'date', 'boolean', 'badge', 'link', 'copyable', 'list', 'split-list', 'table', 'json'];
  public search = '';
  public copied = false;
  public config: ResourceOverviewConfig = { title: 'Overview', sections: [] };
  public overrideTypes: string[] = [];

  constructor(private readonly configs: ResourceOverviewConfigService) {}

  ngOnInit(): void {
    this.config = structuredClone(this.initialConfig ?? { title: 'Overview', sections: [] });
  }

  hasSavedOverride(): boolean { return this.configs.hasOverride(this.resource?.type ?? ''); }
  refreshOverrideTypes(): void { this.overrideTypes = this.configs.getOverriddenTypes(); }

  get candidates(): ExtractedFieldCandidate[] {
    const query = this.search.toLowerCase();
    return extractResourcePaths(this.resource).filter(candidate => `${candidate.path} ${String(candidate.sampleValue)}`.toLowerCase().includes(query));
  }

  hasField(path: string): boolean { return this.config.sections.some(section => section.fields.some(field => field.path === path)); }
  addSection(): void { this.config.sections.push({ title: 'New section', fields: [] }); }
  addField(candidate: ExtractedFieldCandidate): void {
    if (!this.config.sections.length) this.config.sections.push({ title: 'General', fields: [] });
    this.config.sections[this.config.sections.length - 1].fields.push({ label: candidate.suggestedLabel, path: candidate.path, type: candidate.suggestedType, columns: candidate.suggestedColumns });
  }
  moveSection(index: number, direction: number): void { this.move(this.config.sections, index, direction); }
  moveField(section: OverviewSection, index: number, direction: number): void { this.move(section.fields, index, direction); }
  removeSection(index: number): void { this.config.sections.splice(index, 1); }
  removeField(section: OverviewSection, index: number): void { section.fields.splice(index, 1); }
  addColumn(field: OverviewField): void { field.columns = [...(field.columns ?? []), { label: 'Column', path: '' }]; }
  removeColumn(field: OverviewField, index: number): void { field.columns?.splice(index, 1); }
  addBadgeMap(field: OverviewField): void { field.badgeMap = { ...(field.badgeMap ?? {}), 'New value': 'neutral' }; }
  renameBadge(field: OverviewField, oldKey: string, newKey: string): void {
    const map = { ...(field.badgeMap ?? {}) };
    const value = map[oldKey];
    delete map[oldKey];
    map[newKey] = value;
    field.badgeMap = map;
  }
  removeBadgeMap(field: OverviewField, key: string): void {
    const map = { ...(field.badgeMap ?? {}) };
    delete map[key];
    field.badgeMap = map;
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
