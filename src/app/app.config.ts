import { ApplicationConfig, provideZoneChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptorsFromDi, HTTP_INTERCEPTORS } from '@angular/common/http';

import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';

import {
  MSAL_INSTANCE,
  MSAL_GUARD_CONFIG,
  MsalService,
  MsalGuard,
  MsalBroadcastService
} from '@azure/msal-angular';
import { PublicClientApplication, InteractionType } from '@azure/msal-browser';
import { routes } from './app.routes';
import {
  LucideActivity,
  LucideBoxes,
  LucideDatabase,
  LucideDatabaseZap,
  LucideFolder,
  LucideHardDrive,
  LucideNetwork,
  LucideRadioTower,
  LucideRoute,
  LucideRouter,
  LucideServer,
  LucideShield,
  provideLucideIcons
} from '@lucide/angular';

import { environment } from '../environments/environment';

import { AuthInterceptor } from './interceptors/auth.interceptor';

import { HttpInterceptor, HttpRequest, HttpHandler, HttpEvent } from '@angular/common/http';
import { Observable } from 'rxjs';
import { provideAppInitializer, inject } from '@angular/core';
import { ResourceOverviewConfigService } from '@services/azome/resource-overview-config.service';


class DebugInterceptor implements HttpInterceptor {
  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    console.log('[DEBUG] Intercepting request to:', req.url);
    return next.handle(req);
  }
}


// Factory for MSAL Instance - initialize is now handled internally by msal-angular packaging
export function MSALInstanceFactory() {
  const msalInstance = new PublicClientApplication({
    auth: {
      clientId: environment.azure.clientId,
      authority: `https://login.microsoftonline.com/${environment.azure.tenantId}`,
      redirectUri: `${window.location.origin}/`,
      postLogoutRedirectUri: `${window.location.origin}/`
    },
    cache: {
      cacheLocation: 'sessionStorage'
    }
  });

  return msalInstance;
}

/**
 * Creates providers for the configured authentication mode.
 *
 * @returns The Angular application configuration.
 */
export function createAppConfig(): ApplicationConfig {
  const providers: ApplicationConfig['providers'] = [
    provideAnimationsAsync(),
    provideLucideIcons(
      LucideActivity,
      LucideBoxes,
      LucideDatabase,
      LucideDatabaseZap,
      LucideFolder,
      LucideHardDrive,
      LucideNetwork,
      LucideRadioTower,
      LucideRoute,
      LucideRouter,
      LucideServer,
      LucideShield
    ),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideHttpClient(withInterceptorsFromDi()),
    provideAppInitializer(() => inject(ResourceOverviewConfigService).load()),
    { provide: HTTP_INTERCEPTORS, useClass: DebugInterceptor, multi: true },
    { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true }
  ];

  if (environment.authMode === 'msal') {
    providers.push(
      MsalService,
      MsalGuard,
      MsalBroadcastService,
      { provide: MSAL_INSTANCE, useFactory: MSALInstanceFactory },
      {
        provide: MSAL_GUARD_CONFIG,
        useValue: {
          interactionType: InteractionType.Redirect,
          authRequest: {
            scopes: [
              'user.read',
              'https://management.azure.com/user_impersonation'
            ]
          }
        }
      }
    );
  }

  return { providers };
}
