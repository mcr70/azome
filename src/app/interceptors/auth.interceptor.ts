import { Injectable, Optional } from '@angular/core';
import { HttpInterceptor, HttpRequest, HttpHandler, HttpEvent } from '@angular/common/http';
import { MsalService } from '@azure/msal-angular';
import { InteractionRequiredAuthError } from '@azure/msal-browser';
import { EMPTY, Observable, from, throwError } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { environment } from '../../environments/environment';

@Injectable()
export class AuthInterceptor implements HttpInterceptor {
  private loginRedirectStarted = false;
  private consentRedirectStarted = false;

  constructor(@Optional() private authService: MsalService | null) {}

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    if (environment.authMode === 'azureCli') {
      return this.handleAzureCliRequest(req, next);
    }

    const authService = this.authService;
    if (!authService) {
      return throwError(() => new Error('MSAL is not configured for the selected authentication mode.'));
    }

    let scope: string[] = [];
    if (req.url.includes('management.azure.com')) { // Azure Resource Management API
      scope = ['https://management.azure.com/user_impersonation'];
    } 
    else if (req.url.includes('graph.microsoft.com')) { // Microsoft Graph API
      scope = ['User.Read'];
    } else if (req.url.includes('/cosmos-proxy/')) {
      scope = ['https://cosmos.azure.com/user_impersonation'];
    } else if (req.url.includes('/log-analytics-proxy/')) {
      scope = ['https://api.loganalytics.io/Data.Read'];
    } else if (req.url.includes('/governance-proxy/')) {
      // Governance proxy calls carry the same delegated ARM scope as direct ARM requests.
      scope = ['https://management.azure.com/user_impersonation'];
    } 
    else {
      return next.handle(req); // An API request that doesn't match known patterns, skip token acquisition
    }

    return from(authService.acquireTokenSilent({ scopes: scope })).pipe(
      switchMap(result => {
        const isCosmosRequest = req.url.includes('/cosmos-proxy/');
        const authorization = isCosmosRequest
          ? encodeURIComponent(`type=aad&ver=1.0&sig=${result.accessToken}`)
          : `Bearer ${result.accessToken}`;
        const authReq = req.clone({
          setHeaders: { Authorization: authorization }
        });
        return next.handle(authReq);
      }),
      catchError((error) => {
        const errorCode = error?.errorCode || error?.code;
        const subError = error?.subError || error?.suberror;
        const errorMessage = String(error?.message || '');
        const refreshTokenExpired = [errorCode, subError, errorMessage]
          .some((value) => String(value || '').toLowerCase().includes('refresh_token_expired'));

        if (refreshTokenExpired) {
          if (!this.loginRedirectStarted) {
            this.loginRedirectStarted = true;
            authService.loginRedirect({
              scopes: scope,
              prompt: 'login'
            }).subscribe({
              error: (redirectError: unknown) => {
                console.error('Failed to start sign-in after refresh token expiry:', redirectError);
                this.loginRedirectStarted = false;
              }
            });
          }
          return EMPTY;
        }

        const interactionRequired = error instanceof InteractionRequiredAuthError
          || [errorCode, subError].some((code) =>
            code === 'interaction_required' || code === 'consent_required'
          )
          || /\bAADSTS65001\b/.test(errorMessage);

        if ((scope[0].startsWith('https://cosmos.azure.com/')
          || scope[0].startsWith('https://api.loganalytics.io/'))
          && interactionRequired) {
          if (this.consentRedirectStarted) {
            return EMPTY;
          }
          this.consentRedirectStarted = true;
          return authService.acquireTokenRedirect({
            scopes: scope,
            prompt: 'consent'
          }).pipe(
            switchMap(() => EMPTY),
            catchError((redirectError: unknown) => {
              this.consentRedirectStarted = false;
              return throwError(() => redirectError);
            })
          );
        }
        return throwError(() => error);
      })
    );
  }

  /**
   * Routes authenticated Azure requests through the local proxy in Azure CLI mode.
   *
   * @param req The outgoing HTTP request.
   * @param next The next interceptor or HTTP backend.
   * @returns The proxied HTTP response stream.
   */
  private handleAzureCliRequest(
    req: HttpRequest<any>,
    next: HttpHandler
  ): Observable<HttpEvent<any>> {
    const armProxyUrl = this.rewriteUrl(
      req.url,
      environment.azure.resourceManagerUrl,
      '/arm-proxy'
    );
    const graphProxyUrl = this.rewriteUrl(
      req.url,
      'https://graph.microsoft.com',
      '/graph-proxy'
    );
    const proxyRequest = armProxyUrl !== null
      || graphProxyUrl !== null
      || /\/(?:governance|log-analytics|cosmos)-proxy\//.test(req.url);

    if (!proxyRequest) {
      return next.handle(req);
    }

    return next.handle(req.clone({
      url: armProxyUrl ?? graphProxyUrl ?? req.url,
      headers: req.headers.delete('Authorization')
    }));
  }

  /**
   * Rewrites an absolute Azure API URL to its local proxy route.
   *
   * @param url The request URL to inspect.
   * @param origin The expected API origin.
   * @param proxyPath The local proxy prefix.
   * @returns The rewritten URL, or null when the URL does not match.
   */
  private rewriteUrl(url: string, origin: string, proxyPath: string): string | null {
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(url, window.location.origin);
    } catch {
      return null;
    }

    if (parsedUrl.origin !== origin) {
      return null;
    }

    return `${proxyPath}${parsedUrl.pathname}${parsedUrl.search}`;
  }

}
