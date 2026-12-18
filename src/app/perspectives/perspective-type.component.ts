import { Component, Input, OnInit } from '@angular/core';
import { AzureResource } from '@services/azure/resource-graph.service';
import { ResourceGridSelectionComponent } from '@components/resource-grid-selection/resource-grid-selection.component';

/** Shared resource type heading, selection control, and card grid wrapper. */
@Component({
  selector: 'app-perspective-type',
  standalone: true,
  imports: [ResourceGridSelectionComponent],
  templateUrl: './perspective-type.component.html',
  styleUrls: ['./perspective-type.component.scss']
})
export class PerspectiveTypeComponent implements OnInit {
  private static nextContentId = 0;

  @Input({ required: true }) public label = '';
  @Input({ required: true }) public resources: AzureResource[] = [];
  @Input() public selectionEnabled = true;
  @Input() public collapsible = true;
  @Input() public defaultCollapsed = false;
  @Input() public forceExpanded = false;

  public collapsed = false;
  public readonly contentId = `perspective-type-content-${PerspectiveTypeComponent.nextContentId++}`;

  public ngOnInit(): void {
    this.collapsed = this.defaultCollapsed;
  }

  public get isCollapsed(): boolean {
    return this.collapsible && !this.forceExpanded && this.collapsed;
  }

  public toggle(): void {
    if (this.collapsible) {
      this.collapsed = !this.collapsed;
    }
  }
}
