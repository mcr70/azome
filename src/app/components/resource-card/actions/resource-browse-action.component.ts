import { Component, EventEmitter, Input, Output } from '@angular/core';

/** Action button that opens the supported data browser for a resource. */
@Component({
  selector: 'app-resource-browse-action',
  standalone: true,
  template: `
    <button
      type="button"
      class="resource-action browse-action"
      [attr.aria-label]="'Browse data for ' + resourceName"
      title="Browse data"
      (click)="onClick($event)">
      <span aria-hidden="true">⌕</span>
    </button>
  `
})
export class ResourceBrowseActionComponent {
  @Input({ required: true }) resourceId!: string;
  @Input({ required: true }) resourceName!: string;

  @Output() browseClick = new EventEmitter<MouseEvent>();

  /** Stops card selection and emits the click event to the perspective host. */
  public onClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.browseClick.emit(event);
  }
}
