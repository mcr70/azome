export type OverviewFieldType =
  | 'text'
  | 'number'
  | 'date'
  | 'boolean'
  | 'badge'
  | 'link'
  | 'copyable'
  | 'resource-id'
  | 'list'
  | 'split-list'
  | 'json'
  | 'table';
export type OverviewVariant = 'default' | 'wide' | 'content';

export const BADGE_STYLES = ['neutral', 'success', 'warning', 'danger'] as const;
export type BadgeStyle = (typeof BADGE_STYLES)[number];

export function isBadgeStyle(style: string | null | undefined): style is BadgeStyle {
  return BADGE_STYLES.some(badgeStyle => badgeStyle === style);
}

export interface OverviewField {
  label: string;
  path: string;
  fallbackPath?: string;
  type?: OverviewFieldType;
  prefix?: string;
  trueLabel?: string;
  falseLabel?: string;
  badgeMap?: Record<string, string>;
  separator?: string;
  hideIfEmpty?: boolean;
  emptyText?: string;
  when?: { path: string; equals?: unknown; notEquals?: unknown };
  columns?: OverviewTableColumn[];
}

export interface OverviewTableColumn {
  label: string;
  path: string;
  fallbackPath?: string;
  type?: 'text' | 'number' | 'date' | 'boolean' | 'badge' | 'link' | 'copyable' | 'resource-id';
  prefix?: string;
  trueLabel?: string;
  falseLabel?: string;
  badgeMap?: Record<string, string>;
  emptyText?: string;
}

export interface OverviewSection {
  title?: string;
  fields: OverviewField[];
}

export interface ResourceOverviewConfig {
  title: string;
  variant?: OverviewVariant;
  sections: OverviewSection[];
}
