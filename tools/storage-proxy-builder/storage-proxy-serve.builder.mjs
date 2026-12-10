import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import net from 'node:net';
import { resolve } from 'node:path';
import { createBuilder } from '@angular-devkit/architect';
import { Observable } from 'rxjs';

function waitForPort(port, child, timeoutMs = 10000) {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const attempt = () => {
      if (child.exitCode !== null) {
        reject(new Error('The Storage proxy process exited before it started listening.'));
        return;
      }
      const socket = net.connect(port, '127.0.0.1');
      socket.once('connect', () => {
        socket.destroy();
        resolve();
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - started >= timeoutMs) {
          reject(new Error('The Storage proxy did not start listening on port ' + port + '.'));
        } else {
          setTimeout(attempt, 100);
        }
      });
    };
    attempt();
  });
}

function parseTarget(specifier, defaultProject, configuration) {
  const [project = defaultProject, target = 'serve-angular', targetConfiguration = configuration] = specifier.split(':');
  return { project, target, configuration: targetConfiguration };
}

async function readProxyAuthSettings(workspaceRoot) {
  const configPath = resolve(workspaceRoot, 'config/local/app-config.json');
  let config;

  try {
    config = JSON.parse(await readFile(configPath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') {
      return { authMode: 'msal' };
    }
    throw error;
  }

  if (!config || typeof config !== 'object' || Array.isArray(config)) {
    throw new Error('config/local/app-config.json must contain a JSON object.');
  }

  const authMode = config.authMode ?? 'msal';
  if (authMode !== 'msal' && authMode !== 'azureCli') {
    throw new Error('config/local/app-config.json: authMode must be "msal" or "azureCli".');
  }
  if (config.production && authMode !== 'msal') {
    throw new Error('Azure CLI proxy authentication can only be enabled for local development.');
  }

  return {
    authMode,
    tenantId: config.azure?.tenantId || '',
    subscriptionId: config.azure?.subscriptionId || ''
  };
}

export default createBuilder((options, context) => new Observable(subscriber => {
  let proxy;
  let angularRun;
  let angularSubscription;
  let stopped = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    angularSubscription?.unsubscribe();
    void angularRun?.stop();
    proxy?.kill('SIGTERM');
  };

  const { proxyScript, proxyPort, delegateTarget, ...serveOverrides } = options;

  const start = async () => {
    const authSettings = await readProxyAuthSettings(context.workspaceRoot);
    if (stopped) return;

    proxy = spawn(process.execPath, [proxyScript], {
      stdio: 'inherit',
      env: {
        ...process.env,
        STORAGE_PROXY_PORT: String(proxyPort),
        AZOME_AUTH_MODE: authSettings.authMode,
        AZOME_TENANT_ID: authSettings.tenantId || '',
        AZOME_SUBSCRIPTION_ID: authSettings.subscriptionId || '',
        AZOME_LOCAL_PROXY: 'true'
      }
    });

    proxy.once('error', error => subscriber.error(error));
    proxy.on('exit', code => {
      if (!stopped) {
        subscriber.error(new Error('The Storage proxy exited unexpectedly with code ' + code + '.'));
      }
    });

    await waitForPort(proxyPort, proxy);
    if (stopped) return;

    angularRun = await context.scheduleTarget(
      parseTarget(delegateTarget, context.target.project, context.target.configuration),
      serveOverrides
    );
    angularSubscription = angularRun.output.subscribe({
      next: output => subscriber.next(output),
      error: error => subscriber.error(error),
      complete: () => subscriber.complete()
    });
  };

  void start().catch(error => subscriber.error(error));

  return stop;
}));
