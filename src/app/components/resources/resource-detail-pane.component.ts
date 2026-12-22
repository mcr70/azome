import {
  Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, ViewChild, ViewEncapsulation
} from '@angular/core';
import { CommonModule } from '@angular/common';

import { LucideCopy, LucideDynamicIcon } from '@lucide/angular';


import { AzureResourceDetail } from '@services/azure/resource-graph.service';
import { ResourcePanelConfig } from '@services/azome/resource-detail-panel.service';
import { ResourceDetailRegistryService } from '@services/azome/resource-detail.registry';
import { DetailsPanelComponent } from '../details-panel/details-panel.component';
import { ResourceDetailHostComponent } from './resource-detail-host.component';
import { ResourceOverviewConfigService } from '@services/azome/resource-overview-config.service';

@Component({
  selector: 'app-resource-detail-pane',
  standalone: true,
  imports: [CommonModule, DetailsPanelComponent, ResourceDetailHostComponent, LucideDynamicIcon],
  templateUrl: './resource-detail-pane.component.html',
  styleUrl: './resource-detail-pane.component.scss',
  encapsulation: ViewEncapsulation.None
})
export class ResourceDetailPaneComponent implements OnChanges {
  @Input({ required: true }) panel!: ResourcePanelConfig;
  @Input() pinned = false;
  @Input() overlay = false;
  @Input() canDuplicate = true;
  @Output() close = new EventEmitter<string>();
  @Output() togglePin = new EventEmitter<string>();
  @Output() duplicate = new EventEmitter<string>();

  public readonly copyIcon = LucideCopy.icon;
  public view: 'overview' | 'tags' | 'json' = 'overview';
  public jsonCopied = false;
  private copyFeedbackTimeout?: ReturnType<typeof setTimeout>;

  @ViewChild(DetailsPanelComponent) private detailsPanel?: DetailsPanelComponent;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['panel']) this.view = 'overview';
  }

  constructor(private readonly registry: ResourceDetailRegistryService, private readonly overviewConfigs: ResourceOverviewConfigService) {}

  public get resource(): AzureResourceDetail {
    return this.panel.resource;
  }

  public get title(): string {
    return this.resource.name;
  }

  public get subtitle(): string {
    const type = this.resource.type || 'Resource';
    return type.split('/').pop() || type;
  }

  /**
   * Returns the resource tags as entries for display.
   *
   * @returns Tag keys and values for the resource.
   */
  public get tags(): { key: string; value: string }[] {
    return Object.entries(this.resource.tags ?? {}).map(([key, value]) => ({ key, value }));
  }

  public get variant(): 'default' | 'wide' | 'content' {
    const component = this.registry.getComponent(this.resource.type);
    return component?.preferredVariant || this.overviewConfigs.getConfig(this.resource.type)?.variant || 'default';
  }

  /** Moves keyboard focus into the resource details panel. */
  public focusCloseButton(): void {
    this.detailsPanel?.focusCloseButton();
  }


  /**
   * Copies the resource JSON and briefly updates the button feedback.
   */
  copyJson(): void {
    const json = JSON.stringify(this.resource, null, 2);
    navigator.clipboard.writeText(json).then(() => {
      this.jsonCopied = true;
      clearTimeout(this.copyFeedbackTimeout);
      this.copyFeedbackTimeout = setTimeout(() => {
        this.jsonCopied = false;
      }, 2000);
    }).catch(err => {
      console.error('Failed to copy JSON: ', err);
    });
  }
}
