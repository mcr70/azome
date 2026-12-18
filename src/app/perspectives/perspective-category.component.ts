import { Component, Input, OnInit } from '@angular/core';

/** Shared category heading and section wrapper for perspective resource grids. */
@Component({
  selector: 'app-perspective-category',
  standalone: true,
  templateUrl: './perspective-category.component.html',
  styleUrls: ['./perspective-category.component.scss']
})
export class PerspectiveCategoryComponent implements OnInit {
  private static nextContentId = 0;

  @Input({ required: true }) public title = '';
  @Input({ required: true }) public kind = '';
  @Input() public resourceTypeCount = 0;
  @Input() public resourceCount: number | null = null;
  @Input() public ariaLabel = '';
  @Input() public collapsible = true;
  @Input() public defaultCollapsed = false;
  @Input() public forceExpanded = false;

  public collapsed = false;
  public readonly contentId = `perspective-category-content-${PerspectiveCategoryComponent.nextContentId++}`;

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
