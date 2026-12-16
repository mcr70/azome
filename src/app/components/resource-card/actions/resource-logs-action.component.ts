import { Component, Input } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Action button that opens logs for the specified Azure resource. */
@Component({
  selector: 'app-resource-logs-action',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './resource-logs-action.component.html',
  styleUrl: './resource-action-common.scss'
})
export class ResourceLogsActionComponent {
  /** The ARM resource ID. */
  @Input({ required: true }) resourceId!: string;

  /** Display name used by the action's accessible label. */
  @Input({ required: true }) resourceName!: string;

  /** Returns the accessible label for the logs action. */
  get computedAriaLabel(): string {
    return `View logs for ${this.resourceName}`;
  }

  /** Prevents the click event from bubbling up to the card container. */
  onClick(event: MouseEvent): void {
    event.stopPropagation();
  }
}
