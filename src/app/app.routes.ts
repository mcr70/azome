import { inject } from '@angular/core';
import { CanActivateFn, Routes } from '@angular/router';
import { LoginComponent } from './components/login/login.component';
import { ResourcesPerspectiveComponent } from './perspectives/resources/resources-perspective.component';
import { NetworkingPerspectiveComponent } from './perspectives/networking/networking-perspective.component';
import { SubnetDetailComponent } from './perspectives/networking/subnet-detail.component';
import { MonitoringPerspectiveComponent } from './perspectives/monitoring/monitoring-perspective.component';
import { DataPerspectiveComponent } from './perspectives/data/data-perspective.component';
import { AppPerspectiveComponent } from './perspectives/app/app-perspective.component';
import { MsalGuard } from '@azure/msal-angular';
import { GovernanceViewComponent } from './perspectives/governance/governance-view.component';
import { environment } from '../environments/environment';

const authGuard: CanActivateFn = (route, state) => {
  if (environment.authMode === 'azureCli') {
    return true;
  }

  return inject(MsalGuard).canActivate(route, state);
};

export const routes: Routes = [
  { path: '', component: LoginComponent },
  { path: 'rg', component: ResourcesPerspectiveComponent, canActivate: [authGuard] },
  { path: 'networking', component: NetworkingPerspectiveComponent, canActivate: [authGuard] },
  { path: 'monitoring/metrics', component: MonitoringPerspectiveComponent, canActivate: [authGuard] },
  { path: 'monitoring', component: MonitoringPerspectiveComponent, canActivate: [authGuard] },
  { path: 'data', component: DataPerspectiveComponent, canActivate: [authGuard] },
  { path: 'app', component: AppPerspectiveComponent, canActivate: [authGuard] },
  // Keep governance data behind the same sign-in guard as the other perspectives.
  { path: 'governance', component: GovernanceViewComponent, canActivate: [authGuard] },
  { path: 'networking/subnets/:subnetId', component: SubnetDetailComponent, canActivate: [authGuard] },
  { path: '**', redirectTo: '' } // Any undefined route redirects to login
];
