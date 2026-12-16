import { Component, Input, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ReplaySubject, startWith, switchMap } from 'rxjs';
import {
  LucideActivity,
  LucideCloudCog,
  LucideDatabase,
  LucideDatabaseZap,
  LucideFileText,
  LucideFolder,
  LucideGlobe,
  LucideHardDrive,
  LucideIconData,
  LucideKey,
  LucideListTree,
  LucideNetwork,
  LucideRadioTower,
  LucideRoute,
  LucideRouter,
  LucideSearchCode,
  LucideServer,
  LucideShield,
  LucideCircleQuestionMark,
  LucideDynamicIcon
} from '@lucide/angular';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';

const ICONS: Record<string, LucideIconData> = {
  activity: LucideActivity.icon,
  'cloud-cog': LucideCloudCog.icon,
  database: LucideDatabase.icon,
  'database-zap': LucideDatabaseZap.icon,
  'file-text': LucideFileText.icon,
  folder: LucideFolder.icon,
  globe: LucideGlobe.icon,
  'hard-drive': LucideHardDrive.icon,
  key: LucideKey.icon,
  'list-tree': LucideListTree.icon,
  network: LucideNetwork.icon,
  'radio-tower': LucideRadioTower.icon,
  route: LucideRoute.icon,
  router: LucideRouter.icon,
  'search-code': LucideSearchCode.icon,
  server: LucideServer.icon,
  shield: LucideShield.icon,
  'circle-question-mark': LucideCircleQuestionMark.icon
};

@Component({
  selector: 'app-resource-type-icon',
  standalone: true,
  imports: [LucideDynamicIcon],
  templateUrl: './resource-type-icon.component.html',
  styleUrl: './resource-type-icon.component.scss'
})
export class ResourceTypeIconComponent {
  private readonly catalog = inject(ResourceCatalogService);
  private iconName = '';
  private readonly type$ = new ReplaySubject<string>(1);
  private readonly catalogEntry = toSignal(
    this.type$.pipe(
      startWith(''),
      switchMap((resourceType) => this.catalog.getEntry(resourceType))
    ),
    { initialValue: null }
  );

  @Input()
  set type(value: string) {
    this.iconName = value;
    this.type$.next(value);
  }

  get type(): string {
    return this.iconName;
  }

  @Input() size = 20;

  get icon(): LucideIconData {
    const catalogIcon = this.catalogEntry()?.icon;
    if (catalogIcon && ICONS[catalogIcon]) {
      return ICONS[catalogIcon];
    }

    return this.legacyIcon(this.iconName);
  }

  private legacyIcon(resourceType: string): LucideIconData {
    const normalized = resourceType.trim().toLowerCase();
    if (normalized.includes('resourcegroups') || normalized === 'resourcegroup') {
      return LucideFolder.icon;
    }
    if (normalized.includes('/subnets') || normalized === 'subnet') {
      return LucideRouter.icon;
    }
    if (normalized === 'vnet') {
      return LucideNetwork.icon;
    }
    if (normalized === 'routetable') {
      return LucideRoute.icon;
    }
    return LucideCircleQuestionMark.icon;
  }
}
