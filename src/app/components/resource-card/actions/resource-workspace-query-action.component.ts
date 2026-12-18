import { Component, EventEmitter, Input, Output } from '@angular/core';
import { LucideDynamicIcon, LucideSearch } from '@lucide/angular';

/** Action button that opens a Log Analytics workspace KQL dialog. */
@Component({
  selector: 'app-resource-workspace-query-action',
  standalone: true,
  imports: [LucideDynamicIcon],
  template: `
    <button
      type="button"
      class="resource-action kql-action"
      [attr.aria-label]="ariaLabel ?? 'Query logs for ' + resourceName"
      [disabled]="disabled"
      [title]="title"
      (click)="onClick($event)">
      <svg [lucideIcon]="searchIcon" [size]="18" aria-hidden="true"></svg>
    </button>
  `
})
export class ResourceWorkspaceQueryActionComponent {
  @Input({ required: true }) resourceName!: string;
  @Input() ariaLabel?: string;
  @Input() title = 'Query workspace logs';
  @Input() disabled = false;

  @Output() queryClick = new EventEmitter<MouseEvent>();

  public readonly searchIcon = LucideSearch.icon;

  /** Stops card selection and emits the click event to the perspective host. */
  public onClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.queryClick.emit(event);
  }
}
