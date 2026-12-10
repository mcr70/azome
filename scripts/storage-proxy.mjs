import http from 'node:http';
import https from 'node:https';
import { execFile } from 'node:child_process';

const port = Number(process.env.STORAGE_PROXY_PORT || process.env.PORT || 8080);
const allowedOrigin = process.env.ALLOWED_ORIGIN || 'http://localhost:4100';
const allowedServices = new Set(['blob', 'file', 'queue', 'table']);
const authMode = process.env.AZOME_AUTH_MODE || 'msal';
const tenantId = process.env.AZOME_TENANT_ID || '';
const subscriptionId = process.env.AZOME_SUBSCRIPTION_ID || '';
const tokenCache = new Map();
const pendingTokens = new Map();
const resourceScopes = {
  arm: 'https://management.azure.com/',
  cosmos: 'https://cosmos.azure.com/',
  graph: 'https://graph.microsoft.com/',
  logAnalytics: 'https://api.loganalytics.io/'
};

if (authMode !== 'msal' && authMode !== 'azureCli') {
  throw new Error('AZOME_AUTH_MODE must be "msal" or "azureCli".');
}
if (authMode === 'azureCli'
  && (process.env.AZOME_LOCAL_PROXY !== 'true' || process.env.WEBSITES_PORT)) {
  throw new Error('Azure CLI authentication is only supported by the local development proxy.');
}
if (authMode === 'azureCli'
  && (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenantId)
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(subscriptionId))) {
  throw new Error('Azure CLI mode requires valid tenantId and subscriptionId values in app-config.json.');
}

function getAzureCliToken(resource) {
  const cachedToken = tokenCache.get(resource);
  if (cachedToken && cachedToken.expiresAt > Date.now() + 120000) {
    return Promise.resolve(cachedToken.accessToken);
  }

  const pendingToken = pendingTokens.get(resource);
  if (pendingToken) {
    return pendingToken;
  }

  if (!tenantId || !subscriptionId) {
    return Promise.reject(new Error(
      'Azure CLI authentication requires azure.tenantId and azure.subscriptionId in app-config.json.'
    ));
  }

  const tokenRequest = new Promise((resolve, reject) => {
    execFile('az', [
      'account',
      'get-access-token',
      '--subscription',
      subscriptionId,
      '--resource',
      resource,
      '--output',
      'json',
      '--only-show-errors'
    ], {
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
      windowsHide: true
    }, (error, stdout, stderr) => {
      if (error) {
        reject(new Error(
          `Azure CLI token acquisition failed. Run az login for tenant ${tenantId}. `
          + (stderr.trim() || error.message)
        ));
        return;
      }

      try {
        const tokenResult = JSON.parse(stdout);
        const expiresAt = Number(tokenResult.expires_on) * 1000;
        if (typeof tokenResult.accessToken !== 'string'
          || !tokenResult.accessToken
          || !Number.isFinite(expiresAt)) {
          throw new Error('Azure CLI returned a token without a valid expiry time.');
        }
        if (String(tokenResult.tenant).toLowerCase() !== tenantId.toLowerCase()
          || String(tokenResult.subscription).toLowerCase() !== subscriptionId.toLowerCase()) {
          throw new Error(
            'Azure CLI returned a token for a different tenant or subscription. '
            + 'Check the local app configuration and Azure CLI account context.'
          );
        }

        tokenCache.set(resource, {
          accessToken: tokenResult.accessToken,
          expiresAt
        });
        resolve(tokenResult.accessToken);
      } catch (parseError) {
        reject(parseError);
      }
    });
  });

  pendingTokens.set(resource, tokenRequest);
  tokenRequest.then(
    () => pendingTokens.delete(resource),
    () => pendingTokens.delete(resource)
  );
  return tokenRequest;
}

async function forwardAzureRequest(request, response, options) {
  const {
    hostname,
    path,
    method,
    resource,
    cosmosAuthorization = false,
    requireAuthorization = false,
    timeoutMessage = 'Azure request timed out.',
    plainTextErrors = false
  } = options;
  const headers = { ...request.headers };
  delete headers.host;
  delete headers.origin;
  delete headers.connection;
  delete headers['proxy-authorization'];

  if (authMode === 'azureCli') {
    const token = await getAzureCliToken(resource);
    headers.authorization = cosmosAuthorization
      ? encodeURIComponent(`type=aad&ver=1.0&sig=${token}`)
      : `Bearer ${token}`;
  } else if (requireAuthorization && !headers.authorization?.startsWith('Bearer ')) {
    response.writeHead(401, corsHeaders(request, { 'content-type': 'application/json' }));
    response.end(JSON.stringify({
      error: {
        code: 'AuthorizationRequired',
        message: 'Sign in through Azome and retry this request.'
      }
    }));
    return;
  }

  headers.host = hostname;
  const upstream = https.request({
    hostname,
    path,
    method,
    headers
  }, upstreamResponse => {
    const upstreamHeaders = { ...upstreamResponse.headers };
    delete upstreamHeaders['access-control-allow-origin'];
    response.writeHead(
      upstreamResponse.statusCode || 502,
      corsHeaders(request, upstreamHeaders)
    );
    upstreamResponse.pipe(response);
  });

  if (timeoutMessage) {
    upstream.setTimeout(90000, () => upstream.destroy(new Error(timeoutMessage)));
  }

  upstream.on('error', error => {
    if (!response.headersSent) {
      response.writeHead(502, corsHeaders(request, {
        'content-type': plainTextErrors
          ? 'text/plain; charset=utf-8'
          : 'application/json'
      }));
    }
    response.end(plainTextErrors
      ? error.message
      : JSON.stringify({ error: { message: error.message } }));
  });
  upstream.on('close', () => upstream.destroy());
  request.pipe(upstream);
}

function corsHeaders(request, headers = {}) {
  const responseHeaders = { ...headers, Vary: 'Origin' };
  if (request.headers.origin === allowedOrigin) {
    responseHeaders['Access-Control-Allow-Origin'] = allowedOrigin;
    responseHeaders['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
    responseHeaders['Access-Control-Allow-Headers'] =
      request.headers['access-control-request-headers'] ||
      'authorization, content-type, x-ms-version, x-ms-date';
    responseHeaders['Access-Control-Max-Age'] = '600';
  }
  return responseHeaders;
}

const server = http.createServer((request, response) => {
  if (request.method === 'OPTIONS') {
    response.writeHead(204, corsHeaders(request));
    response.end();
    return;
  }

  const requestUrl = new URL(request.url || '/', 'http://127.0.0.1');
  if (request.method === 'GET' && requestUrl.pathname === '/health') {
    response.writeHead(200, corsHeaders(request, { 'content-type': 'application/json' }));
    response.end(JSON.stringify({ status: 'Healthy' }));
    return;
  }

  // Handle Log Analytics proxy requests
  const logsMatch = requestUrl.pathname.match(
    /^\/log-analytics-proxy(\/v1\/workspaces\/[a-z0-9-]+\/(metadata|query))$/i
  );
  if (logsMatch) {
    const expectedMethod = logsMatch[2].toLowerCase() === 'metadata' ? 'GET' : 'POST';
    if (request.method !== expectedMethod) {
      response.writeHead(405, corsHeaders(request, { 'content-type': 'text/plain; charset=utf-8' }));
      response.end(`Only ${expectedMethod} requests are allowed for this route.`);
      return;
    }

    void forwardAzureRequest(request, response, {
      hostname: 'api.loganalytics.azure.com',
      path: logsMatch[1] + requestUrl.search,
      method: request.method,
      resource: resourceScopes.logAnalytics,
      timeoutMessage: 'Log Analytics request timed out.'
    }).catch(error => {
      if (!response.headersSent) {
        response.writeHead(502, corsHeaders(request, { 'content-type': 'application/json' }));
      }
      response.end(JSON.stringify({ error: { message: error.message } }));
    });
    return;
  }

  const armMatch = requestUrl.pathname.match(
    /^\/arm-proxy(\/(?:subscriptions|providers)(?:\/[^?#]*)?)$/i
  );
  if (armMatch) {
    if (!['GET', 'POST'].includes(request.method || '')) {
      response.writeHead(405, corsHeaders(request, { 'content-type': 'text/plain; charset=utf-8' }));
      response.end('Only GET and POST requests are allowed for ARM routes.');
      return;
    }

    void forwardAzureRequest(request, response, {
      hostname: 'management.azure.com',
      path: armMatch[1] + requestUrl.search,
      method: request.method,
      resource: resourceScopes.arm,
      requireAuthorization: true,
      timeoutMessage: 'Azure ARM request timed out.'
    }).catch(error => {
      if (!response.headersSent) {
        response.writeHead(502, corsHeaders(request, { 'content-type': 'application/json' }));
      }
      response.end(JSON.stringify({ error: { message: error.message } }));
    });
    return;
  }

  const graphMatch = requestUrl.pathname.match(/^\/graph-proxy\/v1\.0\/me$/i);
  if (graphMatch) {
    if (request.method !== 'GET') {
      response.writeHead(405, corsHeaders(request, { 'content-type': 'text/plain; charset=utf-8' }));
      response.end('Only GET requests are allowed for this Graph route.');
      return;
    }

    void forwardAzureRequest(request, response, {
      hostname: 'graph.microsoft.com',
      path: requestUrl.pathname.replace(/^\/graph-proxy/, '') + requestUrl.search,
      method: request.method,
      resource: resourceScopes.graph,
      requireAuthorization: true
    }).catch(error => {
      if (!response.headersSent) {
        response.writeHead(502, corsHeaders(request, { 'content-type': 'application/json' }));
      }
      response.end(JSON.stringify({ error: { message: error.message } }));
    });
    return;
  }

  // Handle Azure Governance proxy requests
  const governanceMatch = requestUrl.pathname.match(
    /^\/governance-proxy(\/(?:subscriptions|providers)(?:\/[^?#]*)?)$/i
  );
  if (governanceMatch) {
    const allowedGovernanceMethods = new Set(['GET', 'POST']);
    if (!allowedGovernanceMethods.has(request.method || '')) {
      response.writeHead(405, corsHeaders(request, { 'content-type': 'text/plain; charset=utf-8' }));
      response.end('Only GET and POST requests are allowed for governance routes.');
      return;
    }
    if (authMode === 'msal' && !request.headers.authorization?.startsWith('Bearer ')) {
      response.writeHead(401, corsHeaders(request, { 'content-type': 'application/json' }));
      response.end(JSON.stringify({
        error: {
          code: 'AuthorizationRequired',
          message: 'Sign in through Azome and retry this governance request.'
        }
      }));
      return;
    }

    void forwardAzureRequest(request, response, {
      hostname: 'management.azure.com',
      path: governanceMatch[1] + requestUrl.search,
      method: request.method,
      resource: resourceScopes.arm,
      timeoutMessage: 'Azure governance request timed out.'
    }).catch(error => {
      if (!response.headersSent) {
        response.writeHead(502, corsHeaders(request, { 'content-type': 'application/json' }));
      }
      response.end(JSON.stringify({ error: { message: error.message } }));
    });
    return;
  }

  // Handle Cosmos DB data-plane proxy requests
  const cosmosMatch = requestUrl.pathname.match(/^\/cosmos-proxy\/([a-z0-9-]{3,44})(\/.*)?$/i);
  if (cosmosMatch) {
    const allowedCosmosMethods = new Set(['GET', 'POST', 'PUT', 'DELETE']);
    if (!allowedCosmosMethods.has(request.method || '')) {
      response.writeHead(405, corsHeaders(request, { 'content-type': 'text/plain; charset=utf-8' }));
      response.end('Only GET, POST, PUT, and DELETE requests are allowed.');
      return;
    }

    const account = cosmosMatch[1].toLowerCase();
    void forwardAzureRequest(request, response, {
      hostname: account + '.documents.azure.com',
      path: (cosmosMatch[2] || '/') + requestUrl.search,
      method: request.method,
      resource: resourceScopes.cosmos,
      cosmosAuthorization: true,
      timeoutMessage: null,
      plainTextErrors: true
    }).catch(error => {
      if (!response.headersSent) {
        response.writeHead(
          502,
          corsHeaders(request, { 'content-type': 'text/plain; charset=utf-8' })
        );
      }
      response.end(error.message);
    });
    return;
  }

  if (request.method !== 'GET') {
    response.writeHead(405, corsHeaders(request, { 'content-type': 'text/plain; charset=utf-8' }));
    response.end('Only GET requests are allowed.');
    return;
  }

  // Handle Azure Storage data-plane proxy requests
  const match = requestUrl.pathname.match(/^\/storage-proxy\/([a-z0-9]{3,24})\/(blob|file|queue|table)(\/.*)?$/i);
  if (!match || !allowedServices.has(match[2].toLowerCase())) {
    response.writeHead(404, corsHeaders(request, { 'content-type': 'text/plain; charset=utf-8' }));
    response.end('Unknown Storage proxy route.');
    return;
  }

  const account = match[1].toLowerCase();
  const service = match[2].toLowerCase();
  const upstreamPath = (match[3] || '/') + requestUrl.search;
  const headers = { ...request.headers };
  delete headers.host;
  delete headers.origin;
  delete headers.connection;
  delete headers.authorization;
  delete headers['proxy-authorization'];
  headers.host = account + '.' + service + '.core.windows.net';

  const upstream = https.request({
    hostname: account + '.' + service + '.core.windows.net',
    path: upstreamPath,
    method: 'GET',
    headers
  }, upstreamResponse => {
    // Remove upstream CORS headers to prevent duplicate header conflicts
    const upstreamHeaders = { ...upstreamResponse.headers };
    delete upstreamHeaders['access-control-allow-origin'];

    response.writeHead(
      upstreamResponse.statusCode || 502,
      corsHeaders(request, upstreamHeaders)
    );
    upstreamResponse.pipe(response);
  });

  upstream.on('error', error => {
    if (!response.headersSent) {
        response.writeHead(
          502,
          corsHeaders(request, { 'content-type': 'text/plain; charset=utf-8' })
        );
    }
    response.end(error.message);
  });

  request.pipe(upstream);
});

const host = process.env.WEBSITES_PORT ? '0.0.0.0' : '127.0.0.1';
server.listen(port, host);