import { Component, EventEmitter, HostBinding, Input, Output } from '@angular/core';


@Component({
  selector: 'app-details-panel',
  standalone: true,
  imports: [],
  templateUrl: './details-panel.component.html',
  styleUrl: './details-panel.component.scss'
})
export class DetailsPanelComponent {
  @Input() title: string = '';
  @Input() subtitle: string = '';
  @Input() variant: 'default' | 'wide' | 'content' = 'default';
  @Input() @HostBinding('class.open') isOpen: boolean = false;
  @Input() pinned = false;
  @Input() showPanelActions = false;

  @Output() close = new EventEmitter<void>();
  @Output() togglePin = new EventEmitter<void>();

  /** Whether the panel is laid out in a pinned workspace slot. */
  @HostBinding('class.pinned')
  public get pinnedLayout(): boolean {
    return this.pinned;
  }
}
