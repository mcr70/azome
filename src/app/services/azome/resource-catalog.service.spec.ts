import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { forkJoin } from 'rxjs';
import catalog from '../../../../public/config/resource-catalog.json';
import { ResourceDataBrowserRegistryService } from './resource-data-browser.registry';
import { ResourceCatalogService, resolveResourceBrowseUrl } from './resource-catalog.service';

describe('ResourceCatalogService', () => {
  it('configures catalog icons for DNS inventory and resolver resources', () => {
    const dnsEntries = [
      ['microsoft.network/dnszones', 'globe'],
      ['microsoft.network/dnsresolvers', 'network'],
      ['microsoft.network/dnsresolvers/inboundendpoints', 'radio-tower'],
      ['microsoft.network/dnsresolvers/outboundendpoints', 'route'],
      ['microsoft.network/dnsforwardingrulesets', 'route'],
      ['microsoft.network/dnsforwardingrulesets/forwardingrules', 'route'],
      ['microsoft.network/dnsforwardingrulesets/virtualnetworklinks', 'share']
    ] as const;

    for (const [type, icon] of dnsEntries) {
      expect(catalog[type]?.icon).withContext(type).toBe(icon);
    }
  });

  it('uses conservative defaults for unknown types without catalog card actions', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    const service = TestBed.inject(ResourceCatalogService);
    const http = TestBed.inject(HttpTestingController);

    service.getEntry('unknown/type').subscribe((entry) => {
      expect(entry.capabilities.metrics).toBeFalse();
      expect(entry.capabilities.logs).toBeFalse();
      expect(entry.capabilities.browseData).toBeFalse();
      expect(entry.capabilities.browseUrl).toBeNull();
      expect('cardActions' in entry).toBeFalse();
    });
    http.expectOne('/config/resource-catalog.json').flush(catalog);
    http.verify();
  });

  it('keeps catalog data-browser capabilities consistent with registered components', () => {
    const registry = TestBed.inject(ResourceDataBrowserRegistryService);
    const enabled = Object.entries(catalog).filter(([, entry]) =>
      'browseData' in entry.capabilities && entry.capabilities.browseData === true
    );

    expect(enabled.length).toBeGreaterThan(0);
    for (const [type] of enabled) {
      expect(registry.getComponent(type)).withContext(type).not.toBeNull();
    }
    for (const [type, entry] of Object.entries(catalog)) {
      expect('cardActions' in entry).withContext(type).toBeFalse();
    }
  });

  it('inherits missing capabilities from the catalog defaults for known types', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    const service = TestBed.inject(ResourceCatalogService);
    const http = TestBed.inject(HttpTestingController);

    service.getEntry('Microsoft.Web/sites').subscribe((entry) => {
      expect(entry.capabilities.browseData).toBeFalse();
      expect(entry.capabilities.browseUrl).toBe('properties.defaultHostName');
    });
    service.getEntry('Microsoft.Storage/storageAccounts').subscribe((entry) => {
      expect(entry.capabilities.browseData).toBeTrue();
      expect(entry.capabilities.browseUrl).toBeNull();
    });

    http.expectOne('/config/resource-catalog.json').flush(catalog);
    http.verify();
  });

  it('uses the catalog defaults in capability and URL lookups for unknown types', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    const service = TestBed.inject(ResourceCatalogService);
    const http = TestBed.inject(HttpTestingController);
    const result = jasmine.createSpy('result');

    forkJoin({
      metrics: service.hasCapability('unknown/type', 'metrics'),
      logs: service.hasCapability('unknown/type', 'logs'),
      url: service.resolveBrowseUrl('unknown/type', { properties: { host: 'example.com' } })
    }).subscribe(result);

    http.expectOne('/config/resource-catalog.json').flush(catalog);
    expect(result).toHaveBeenCalledOnceWith({ metrics: false, logs: false, url: null });
    http.verify();
  });

  it('uses inherited and explicitly overridden values in catalog helper methods', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    const service = TestBed.inject(ResourceCatalogService);
    const http = TestBed.inject(HttpTestingController);
    const resource = { properties: { host: 'example.com' } };
    const result = jasmine.createSpy('result');

    forkJoin({
      name: service.getDisplayName(' TEST/PARTIAL '),
      metrics: service.hasCapability(' TEST/PARTIAL ', 'metrics'),
      logs: service.hasCapability(' TEST/PARTIAL ', 'logs'),
      url: service.resolveBrowseUrl(' TEST/PARTIAL ', resource),
      overriddenLogs: service.hasCapability('test/override', 'logs'),
      overriddenUrl: service.resolveBrowseUrl('test/override', resource)
    }).subscribe(result);

    http.expectOne('/config/resource-catalog.json').flush({
      '$default': {
        displayName: 'Default name',
        icon: 'globe',
        category: 'Other',
        capabilities: { metrics: false, logs: true, browseUrl: 'properties.host' }
      },
      'test/partial': { capabilities: { metrics: true } },
      'test/override': { capabilities: { logs: false, browseUrl: null } }
    });
    expect(result).toHaveBeenCalledOnceWith({
      name: 'Default name',
      metrics: true,
      logs: true,
      url: 'https://example.com/',
      overriddenLogs: false,
      overriddenUrl: null
    });
    http.verify();
  });

  it('resolves only usable HTTP(S) resource URLs', () => {
    expect(resolveResourceBrowseUrl({ host: 'example.com' }, 'host')).toBe('https://example.com/');
    expect(resolveResourceBrowseUrl({ host: 'http://example.com/path' }, 'host'))
      .toBe('http://example.com/path');
    expect(resolveResourceBrowseUrl({ host: 'ftp://example.com' }, 'host')).toBeNull();
    expect(resolveResourceBrowseUrl({ host: 'not a url' }, 'host')).toBeNull();
    expect(resolveResourceBrowseUrl({}, 'host')).toBeNull();
  });
});
