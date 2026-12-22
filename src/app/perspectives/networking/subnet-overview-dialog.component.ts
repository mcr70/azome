import {
  afterNextRender, AfterViewInit, Component, ElementRef, EventEmitter, Injector, Input, OnDestroy, Output, ViewChild
} from '@angular/core';
import { TextFilterComponent } from '@components/text-filter/text-filter.component';
import { NetworkInterfaceReference, NetworkResourceReference, NetworkSubnet } from '@services/azure/resource-graph.service';
import { matchesTextFilter } from '@app/utils/text-filter';

/**
 * Shows the relationships of one subnet in a searchable modal dialog.
 */
@Component({
  selector: 'app-subnet-overview-dialog',
  standalone: true,
  imports: [TextFilterComponent],
  templateUrl: './subnet-overview-dialog.component.html',
  styleUrl: './subnet-overview-dialog.component.scss'
})
export class SubnetOverviewDialogComponent implements AfterViewInit, OnDestroy {
  @Input({ required: true }) public subnet!: NetworkSubnet;
  @Input({ required: true }) public virtualNetworkName!: string;
  @Input() public loadingDetails = false;
  @Input() public detailsError: string | null = null;
  @Output() public closeOverview = new EventEmitter<void>();
  @Output() public closeResourceDetails = new EventEmitter<void>();
  @Output() public resourceSelected = new EventEmitter<string>();

  @ViewChild('dialog') private dialog?: ElementRef<HTMLDialogElement>;

  public filterQuery = '';

  public resourceDetailsOpen = false;
  private selectedResourceButton: HTMLElement | null = null;

  /**
   * Tracks whether a resource panel is covering the subnet overview.
   *
   * @param value Whether resource details are currently open.
   */
  @Input()
  public set detailsOpen(value: boolean) {
    const shouldRestoreFocus = this.resourceDetailsOpen && !value;
    this.resourceDetailsOpen = value;
    if (shouldRestoreFocus) {
      afterNextRender(() => {
        if (!this.resourceDetailsOpen && this.selectedResourceButton?.isConnected) {
          this.selectedResourceButton.focus();
        }
      }, { injector: this.injector });
    }
  }

  constructor(private readonly injector: Injector) {}

  /** Opens the dialog once its native element exists. */
  public ngAfterViewInit(): void {
    this.dialog?.nativeElement.showModal();
  }

  /** Closes the native dialog before its component is removed. */
  public ngOnDestroy(): void {
    if (this.dialog?.nativeElement.open) {
      this.dialog.nativeElement.close();
    }
  }

  /**
   * Returns private endpoints matching the overview filter.
   *
   * @returns The matching private endpoint references.
   */
  public get filteredPrivateEndpoints(): NetworkResourceReference[] {
    return this.subnet.privateEndpoints.filter((endpoint) =>
      matchesTextFilter(this.filterQuery, endpoint.name, endpoint.id)
    );
  }

  /**
   * Returns network interfaces matching the overview filter, including VM references.
   *
   * @returns The matching network interface references.
   */
  public get filteredNetworkInterfaces(): NetworkInterfaceReference[] {
    return this.subnet.networkInterfaces.filter((networkInterface) =>
      matchesTextFilter(
        this.filterQuery,
        networkInterface.name,
        networkInterface.id,
        networkInterface.virtualMachine?.name,
        networkInterface.virtualMachine?.id
      )
    );
  }

  /**
   * Updates the filter applied to attached resources.
   *
   * @param query Filter entered in the dialog.
   */
  public onFilterChange(query: string): void {
    this.filterQuery = query;
  }

  /**
   * Requests the existing resource details panel for an attached resource.
   *
   * @param resourceId Full resource ID of the selected resource.
   * @param event Click event from the resource action.
   */
  public openResource(resourceId: string, event: Event): void {
    this.selectedResourceButton = event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
    this.resourceSelected.emit(resourceId);
  }

  /**
   * Closes the topmost view when Escape is pressed.
   *
   * @param event Native dialog cancel event.
   */
  public onCancel(event: Event): void {
    event.preventDefault();
    if (this.resourceDetailsOpen) {
      this.closeResourceDetails.emit();
    } else {
      this.closeOverview.emit();
    }
  }
}
