import { Component, EventEmitter, Input, Output } from '@angular/core';
import { LucideChartNetwork, LucideDynamicIcon } from '@lucide/angular';

/** Action button that opens the canonical VNet graph for a virtual network resource. */
@Component({
  selector: 'app-resource-vnet-graph-action',
  standalone: true,
  imports: [LucideDynamicIcon],
  template: `
    <button
      type="button"
      class="resource-action vnet-graph-action"
      [attr.aria-label]="'Open graph for ' + resourceName"
      [title]="'Open graph for ' + resourceName"
      (click)="onClick($event)">
      <svg [lucideIcon]="vnetGraphIcon" [size]="18" aria-hidden="true"></svg>
    </button>
  `
})
export class ResourceVnetGraphActionComponent {
  /** ARM resource ID of the virtual network. */
  @Input({ required: true }) public resourceId!: string;

  /** Display name used in the accessible button label and tooltip. */
  @Input({ required: true }) public resourceName!: string;

  /** Emitted when the graph action button is clicked. */
  @Output() public graphClick = new EventEmitter<{ resourceId: string; event: MouseEvent }>();

  public readonly vnetGraphIcon = LucideChartNetwork.icon;

  /**
   * Stops card selection and emits the graph open request to the host view.
   *
   * @param event Click event from the action button.
   */
  public onClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.graphClick.emit({ resourceId: this.resourceId, event });
  }
}
