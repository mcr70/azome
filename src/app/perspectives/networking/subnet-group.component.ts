import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ResourceCardComponent } from '@components/resource-card/resource-card.component';
import {
  ResourceDetailsActionComponent,
  ResourceNsgActionComponent,
  ResourceRouteTableActionComponent
} from '@components/resource-card/actions';
import { ResourceTypeIconComponent } from '@components/resource-card/resource-type-icon.component';
import {
  AzureResource,
  NetworkResourceReference,
  NetworkSubnet,
  NetworkTopology
} from '@services/azure/resource-graph.service';
import { ResourceSelectionService } from '@services/azome/resource-selection.service';
import { PerspectiveTypeComponent } from '../perspective-type.component';

@Component({
  selector: 'app-subnet-group',
  standalone: true,
  imports: [
    PerspectiveTypeComponent,
    ResourceCardComponent,
    ResourceDetailsActionComponent,
    ResourceNsgActionComponent,
    ResourceRouteTableActionComponent,
    ResourceTypeIconComponent
  ],
  templateUrl: './subnet-group.component.html',
  styleUrl: './subnet-group.component.scss'
})
export class SubnetGroupComponent {
  private static nextContentId = 0;

  @Input({ required: true }) topology!: NetworkTopology;
  @Input({ required: true }) subnet!: NetworkSubnet;
  @Input() forceExpanded = false;
  @Output() details = new EventEmitter<string>();

  public expanded = false;
  public readonly contentId = `subnet-content-${SubnetGroupComponent.nextContentId++}`;

  constructor(public readonly selection: ResourceSelectionService) {}

  /** @returns Private endpoints formatted for the shared group selection control. */
  public get privateEndpointResources(): AzureResource[] {
    return this.toResources(this.subnet.privateEndpoints, 'Microsoft.Network/privateEndpoints');
  }

  /** @returns Network interfaces formatted for the shared group selection control. */
  public get networkInterfaceResources(): AzureResource[] {
    return this.toResources(this.subnet.networkInterfaces, 'Microsoft.Network/networkInterfaces');
  }

  /** Toggles the subnet's attached-resource groups. */
  public toggle(): void {
    this.expanded = !this.expanded;
  }

  /**
   * Formats attached resource references for shared selection controls.
   *
   * @param references Attached resource references.
   * @param type Resource type for the group.
   * @returns Selectable resources.
   */
  private toResources(references: NetworkResourceReference[], type: string): AzureResource[] {
    return references.map((reference) => ({
      id: reference.id,
      name: reference.name,
      type,
      resourceGroup: reference.resourceGroup ?? ''
    }));
  }
}
