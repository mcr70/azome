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
  NetworkInterfaceReference,
  NetworkResourceReference,
  NetworkSubnet,
  NetworkTopology
} from '@services/azure/resource-graph.service';
import { ResourceSelectionService } from '@services/azome/resource-selection.service';
import { PerspectiveTypeComponent } from '../perspective-type.component';
import { resourceGroupFromId } from '../perspective-utils';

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

  /** @returns Referenced network controls formatted as selectable resources. */
  public get controlResources(): AzureResource[] {
    const resources: AzureResource[] = [];
    const subnet = this.subnet;

    if (subnet.networkSecurityGroupId && subnet.networkSecurityGroupName) {
      resources.push(this.toControlResource(
        subnet.networkSecurityGroupId,
        subnet.networkSecurityGroupName,
        'Microsoft.Network/networkSecurityGroups'
      ));
    }
    if (subnet.routeTableId && subnet.routeTableName) {
      resources.push(this.toControlResource(
        subnet.routeTableId,
        subnet.routeTableName,
        'Microsoft.Network/routeTables'
      ));
    }
    if (subnet.natGateway) {
      resources.push(this.toControlResource(
        subnet.natGateway.id,
        subnet.natGateway.name,
        'Microsoft.Network/natGateways'
      ));
    }

    return resources;
  }

  /** @returns Private endpoints formatted for the shared group selection control. */
  public get privateEndpointResources(): AzureResource[] {
    return this.toResources(this.subnet.privateEndpoints, 'Microsoft.Network/privateEndpoints');
  }

  /** @returns Network interfaces formatted for the shared group selection control. */
  public get networkInterfaceResources(): AzureResource[] {
    return this.toResources(this.subnet.networkInterfaces, 'Microsoft.Network/networkInterfaces');
  }

  /** @returns A label distinguishing standalone NICs from NICs shown under private endpoints. */
  public get networkInterfaceLabel(): string {
    return this.subnet.privateEndpoints.some((endpoint) => endpoint.networkInterfaces.length > 0)
      ? 'Other network interfaces'
      : 'Network interfaces';
  }

  /** Toggles the subnet's attached-resource groups. */
  public toggle(): void {
    this.expanded = !this.expanded;
  }

  /**
   * Toggles selection of a NIC displayed under its private endpoint.
   *
   * @param nic Network interface to select or deselect.
   */
  public toggleNetworkInterface(nic: NetworkInterfaceReference): void {
    this.selection.toggleResources([{
      id: nic.id,
      name: nic.name,
      type: 'Microsoft.Network/networkInterfaces',
      resourceGroup: nic.resourceGroup ?? ''
    }]);
  }

  /**
   * Builds a selectable control resource from its ARM reference.
   *
   * @param id Referenced ARM resource ID.
   * @param name Resource name.
   * @param type Resource type.
   * @returns Resource reference with its resource group when present in the ID.
   */
  private toControlResource(id: string, name: string, type: string): AzureResource {
    const resourceGroup = resourceGroupFromId(id);

    return { id, name, type, resourceGroup };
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
