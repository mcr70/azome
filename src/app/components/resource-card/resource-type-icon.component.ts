import { Component, Input, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ReplaySubject, startWith, switchMap } from 'rxjs';
import {
  LucideActivity,
  LucideBell,
  LucideBellPlus,
  LucideBellRing,
  LucideBookOpen,
  LucideBookmark,
  LucideBrickWallShield,
  LucideBox,
  LucideChevronsLeftRightEllipsis,
  LucideCloudCog,
  LucideContainer,
  LucideDatabase,
  LucideDatabaseZap,
  LucideEthernetPort,
  LucideFileText,
  LucideFolder,
  LucideGauge,
  LucideGlobe,
  LucideHardDrive,
  LucideIconData,
  LucideKey,
  LucideLayers,
  LucideLayoutDashboard,
  LucideListTree,
  LucideNetwork,
  LucidePlug,
  LucideRadioTower,
  LucideRoute,
  LucideRouter,
  LucideSearchCode,
  LucideSearchAlert,
  LucideServer,
  LucideShare,
  LucideShield,
  LucideShieldCheck,
  LucideSlidersHorizontal,
  LucideSparkles,
  LucideWorkflow,
  LucideCircleQuestionMark,
  LucideDynamicIcon
} from '@lucide/angular';
import { ResourceCatalogService } from '@services/azome/resource-catalog.service';

const ICONS: Record<string, LucideIconData> = {
  activity: LucideActivity.icon,
  bell: LucideBell.icon,
  'bell-plus': LucideBellPlus.icon,
  'bell-ring': LucideBellRing.icon,
  'book-open': LucideBookOpen.icon,
  bookmark: LucideBookmark.icon,
  'brick-wall-shield': LucideBrickWallShield.icon,
  box: LucideBox.icon,
  'chevrons-left-right-ellipsis': LucideChevronsLeftRightEllipsis.icon,
  'cloud-cog': LucideCloudCog.icon,
  container: LucideContainer.icon,
  database: LucideDatabase.icon,
  'database-zap': LucideDatabaseZap.icon,
  'ethernet-port': LucideEthernetPort.icon,
  'file-text': LucideFileText.icon,
  folder: LucideFolder.icon,
  gauge: LucideGauge.icon,
  globe: LucideGlobe.icon,
  'hard-drive': LucideHardDrive.icon,
  key: LucideKey.icon,
  layers: LucideLayers.icon,
  'layout-dashboard': LucideLayoutDashboard.icon,
  'list-tree': LucideListTree.icon,
  network: LucideNetwork.icon,
  plug: LucidePlug.icon,
  'radio-tower': LucideRadioTower.icon,
  route: LucideRoute.icon,
  router: LucideRouter.icon,
  'search-code': LucideSearchCode.icon,
  'search-alert': LucideSearchAlert.icon,
  server: LucideServer.icon,
  share: LucideShare.icon,
  shield: LucideShield.icon,
  'shield-check': LucideShieldCheck.icon,
  'sliders-horizontal': LucideSlidersHorizontal.icon,
  sparkles: LucideSparkles.icon,
  workflow: LucideWorkflow.icon,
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
    if (catalogIcon && catalogIcon !== 'circle-question-mark' && ICONS[catalogIcon]) {
      return ICONS[catalogIcon];
    }

    return this.legacyIcon(this.iconName);
  }

  private legacyIcon(resourceType: string): LucideIconData {
    const normalized = resourceType.trim().toLowerCase();
    if (normalized.includes('dnszones')) {
      return LucideGlobe.icon;
    }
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
