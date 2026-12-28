import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ResourceTypeIconComponent } from '@components/resource-card/resource-type-icon.component';
import type { VnetGraphNodeKind } from './vnet-graph-metadata';

export interface VnetGraphLegendEntry {
  kind: VnetGraphNodeKind;
  label: string;
  type: string;
  count: number;
}

/** Toolbar displaying scope-aware legend filter toggles, relationship key, and zoom controls. */
@Component({
  selector: 'app-vnet-graph-toolbar',
  standalone: true,
  imports: [ResourceTypeIconComponent],
  templateUrl: './vnet-graph-toolbar.component.html',
  styleUrl: './vnet-graph-toolbar.component.scss'
})
export class VnetGraphToolbarComponent {
  @Input() public legend: VnetGraphLegendEntry[] = [];
  @Input() public hiddenKinds: ReadonlySet<VnetGraphNodeKind> = new Set();
  @Input() public zoomPercent = 100;
  @Input() public canZoomOut = true;
  @Input() public canZoomIn = true;

  @Output() public toggleKind = new EventEmitter<VnetGraphNodeKind>();
  @Output() public zoomOut = new EventEmitter<void>();
  @Output() public zoomIn = new EventEmitter<void>();
  @Output() public fitToView = new EventEmitter<void>();
  @Output() public resetZoom = new EventEmitter<void>();

  /**
   * Checks whether a resource kind is currently dimmed and hidden.
   *
   * @param kind Resource kind to inspect.
   * @returns True when the kind is inactive in the filter set.
   */
  public isKindHidden(kind: VnetGraphNodeKind): boolean {
    return this.hiddenKinds.has(kind);
  }
}
