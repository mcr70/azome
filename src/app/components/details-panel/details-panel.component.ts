import { Component, ElementRef, EventEmitter, HostBinding, Input, Output, ViewChild } from '@angular/core';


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
  @Input() overlay = false;
  @Input() showPanelActions = false;

  @Output() close = new EventEmitter<void>();
  @Output() togglePin = new EventEmitter<void>();

  @ViewChild('closeButton') private closeButton?: ElementRef<HTMLButtonElement>;

  /** Whether the panel is laid out in a pinned workspace slot. */
  @HostBinding('class.pinned')
  public get pinnedLayout(): boolean {
    return this.pinned && !this.overlay;
  }

  /** Moves keyboard focus to the panel's close button. */
  public focusCloseButton(): void {
    this.closeButton?.nativeElement.focus();
  }
}
