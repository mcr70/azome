import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucideCopy, LucideDynamicIcon } from '@lucide/angular';
import {
  isBadgeStyle,
  ResourceOverviewConfig,
  OverviewField,
  OverviewSection,
  OverviewTableColumn
} from '@app/models/overview-config.model';
import { ResourceDetailItem } from '@services/azome/resource-detail.registry';
import { resolveOverviewPath } from './resolve-overview-path';
import { OverviewBuilderComponent } from './overview-builder.component';
import { ResourceOverviewConfigService } from '@services/azome/resource-overview-config.service';

@Component({
  selector: 'app-generic-overview',
  standalone: true,
  imports: [CommonModule, LucideDynamicIcon, OverviewBuilderComponent],
  templateUrl: './generic-overview.component.html',
  styleUrl: './generic-overview.component.scss'
})
export class GenericOverviewComponent implements ResourceDetailItem {
  @Input() resource: any;
  @Input() config: ResourceOverviewConfig | null = null;
  public isEditing = false;
  constructor(private readonly resourceOverviewConfigService: ResourceOverviewConfigService) {}

  public hasOverride(): boolean {
    return this.resourceOverviewConfigService.hasOverride(this.resource?.type ?? '');
  }

  /** Removes the current browser override and immediately restores the static config. */
  public resetOverride(): void {
    this.resourceOverviewConfigService.removeOverride(this.resource.type);
    this.config = this.resourceOverviewConfigService.getConfig(this.resource.type);
    this.isEditing = false;
  }

  /** Applies a saved overview and closes the builder. */
  public onConfigSaved(config: ResourceOverviewConfig): void {
    this.config = config;
    this.isEditing = false;
  }
  public readonly copyIcon = LucideCopy.icon;

  value(field: OverviewField): unknown { return resolveOverviewPath(this.resource, field); }
  dateValue(field: OverviewField): string | number | Date | null | undefined {
    const value = this.value(field);
    if (value === null || value === undefined || typeof value === 'string' || typeof value === 'number' || value instanceof Date) {
      return value;
    }
    return String(value);
  }
  tableRows(field: OverviewField): any[] {
    const value = this.value(field);
    return Array.isArray(value) ? value : [];
  }
  cellValue(row: any, column: OverviewTableColumn): unknown {
    return resolveOverviewPath(row, column);
  }
  cellBadgeClass(row: any, column: OverviewTableColumn): string {
    return this.validBadgeStyle(column.badgeMap?.[String(this.cellValue(row, column))]);
  }
  cellDateValue(row: any, column: OverviewTableColumn): string | number | Date | null | undefined {
    const value = this.cellValue(row, column);
    if (value === null || value === undefined || typeof value === 'string' || typeof value === 'number' || value instanceof Date) {
      return value;
    }
    return String(value);
  }
  visible(field: OverviewField): boolean {
    if (field.when) {
      const actual = resolveOverviewPath(this.resource, field.when);
      if (field.when.equals !== undefined && actual !== field.when.equals) return false;
      if (field.when.notEquals !== undefined && actual === field.when.notEquals) return false;
    }
    const value = this.value(field);
    return field.hideIfEmpty === false
      || !this.isEmptyValue(value)
      || Boolean(field.emptyText);
  }
  sectionVisible(section: OverviewSection): boolean { return section.fields.some(field => this.visible(field)); }
  display(value: unknown): string { return value instanceof Date ? value.toLocaleString() : String(value ?? ''); }
  /**
   * Determines whether an overview value is empty.
   *
   * @param value Value to check.
   * @returns Whether the value is null, undefined, empty text, or an empty array.
   */
  isEmptyValue(value: unknown): boolean {
    return value === null
      || value === undefined
      || value === ''
      || (Array.isArray(value) && value.length === 0);
  }

  /**
   * Gets the final path segment of a resource ID for concise display.
   *
   * @param value Full resource ID or another value to display.
   * @returns The last non-empty path segment, or the original display value.
   */
  resourceIdName(value: unknown): string {
    const fullValue = this.display(value);
    const segments = fullValue.split('/').filter(Boolean);
    return segments[segments.length - 1] ?? fullValue;
  }

  items(value: unknown, field: OverviewField): unknown[] {
    if (Array.isArray(value)) return value;
    return String(value ?? '').split(field.separator ?? ',').map(item => item.trim()).filter(Boolean);
  }
  badgeClass(field: OverviewField): string {
    return this.validBadgeStyle(field.badgeMap?.[String(this.value(field))]);
  }

  /**
   * Selects the display style for a configured or unmapped badge value.
   *
   * @param style Configured badge style, if present.
   * @returns The outlined default, a supported style, or neutral for an unknown style.
   */
  private validBadgeStyle(style: string | undefined): string {
    if (!style) {
      return 'default';
    }

    return isBadgeStyle(style) ? style : 'neutral';
  }
  json(value: unknown): string { return JSON.stringify(value, null, 2); }
  copy(value: unknown): void { void navigator.clipboard.writeText(String(value ?? '')); }
}
