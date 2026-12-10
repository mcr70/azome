import { firstValueFrom } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../../environments/environment';

describe('AuthService with Azure CLI authentication', () => {
  let originalAuthMode: typeof environment.authMode;

  beforeEach(() => {
    originalAuthMode = environment.authMode;
    environment.authMode = 'azureCli';
  });

  afterEach(() => {
    environment.authMode = originalAuthMode;
  });

  it('starts authenticated without initializing MSAL', async () => {
    const auth = new AuthService(null, null);

    expect(await firstValueFrom(auth.isAuthenticated$)).toBeTrue();
    expect(auth.authMode).toBe('azureCli');

    auth.login();
    auth.logout();
    expect(await firstValueFrom(auth.isAuthenticated$)).toBeTrue();
  });
});
