import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ResourceDetailsActionComponent } from '@components/resource-card/actions/resource-details-action.component';
import type {
  VnetGraphPrivateEndpointGroupPosition,
  VnetGraphPrivateEndpointItem
} from './vnet-graph-layout';

/** Compact private endpoint group card with a bounded scrollable endpoint list. */
@Component({
  selector: 'app-vnet-graph-endpoint-group',
  standalone: true,
  imports: [ResourceDetailsActionComponent],
  templateUrl: './vnet-graph-endpoint-group.component.html',
  styleUrl: './vnet-graph-endpoint-group.component.scss'
})
export class VnetGraphEndpointGroupComponent {
  @Input({ required: true }) public group!: VnetGraphPrivateEndpointGroupPosition;
  @Input({ required: true }) public subnetLabel!: string;
  @Input() public expanded = false;
  @Input() public highlighted = false;
  @Input() public dimmed = false;
  @Input() public highlightedEndpointNodeId: string | null = null;

  @Output() public toggle = new EventEmitter<string>();
  @Output() public selectEndpoint = new EventEmitter<VnetGraphPrivateEndpointItem>();
  @Output() public openDetails = new EventEmitter<string>();
}
