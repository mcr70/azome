import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '@environments/environment';
import {
  AzureTaggedAppResource,
  NetworkTopology,
  ResourceGraphQueryResult,
  ResourceGraphService
} from './resource-graph.service';

describe('ResourceGraphService', () => {
  let service: ResourceGraphService;
  let http: HttpTestingController;
  const url = `${environment.azure.resourceManagerUrl}/providers/Microsoft.ResourceGraph/resources?api-version=2021-03-01`;
  const resource: AzureTaggedAppResource = {
    id: '/subscriptions/test/resourceGroups/data/providers/Microsoft.DocumentDB/databaseAccounts/orders',
    name: 'orders',
    type: 'microsoft.documentdb/databaseaccounts',
    tags: { 'azome-apps': 'Orders, Reporting' }
  };

  describe('network topology', () => {
    const vnetId = '/subscriptions/test/resourceGroups/network/providers/Microsoft.Network/virtualNetworks/hub';
    const subnetId = `${vnetId}/subnets/app`;
    const network = {
      id: vnetId,
      name: 'hub',
      type: 'microsoft.network/virtualnetworks',
      resourceGroup: 'network',
      location: 'westeurope',
      properties: {
        subnets: [{
          id: subnetId,
          name: 'app',
          properties: {
            addressPrefix: '10.0.1.0/24',
            natGateway: {
              id: '/subscriptions/test/resourceGroups/network/providers/Microsoft.Network/natGateways/nat'
            },
            delegations: [{ properties: { serviceName: 'Microsoft.Web/serverFarms' } }],
            serviceEndpoints: [{ service: 'Microsoft.Storage' }]
          }
        }]
      }
    };

    it('paginates both inventories and matches subnet attachments by case-insensitive ID', () => {
      let result: NetworkTopology[] | undefined;
      service.getNetworkTopologies().subscribe((topologies) => result = topologies);

      const requests = http.match(url);
      expect(requests.length).toBe(2);
      const networksRequest = requests.find((request) => request.request.body.query.includes('virtualnetworks'));
      const attachmentsRequest = requests.find((request) => request.request.body.query.includes('privateendpoints'));
      expect(networksRequest).toBeDefined();
      expect(attachmentsRequest).toBeDefined();
      networksRequest!.flush({ data: [network], $skipToken: 'networks-page-2' });
      attachmentsRequest!.flush({
        data: [{
          id: '/pe/storage',
          name: 'storage-pe',
          type: 'Microsoft.Network/privateEndpoints',
          properties: { subnet: { id: subnetId.toUpperCase() } }
        }],
        $skipToken: 'attachments-page-2'
      });
      expect(result).toBeUndefined();

      const secondPages = http.match(url);
      const networkPage = secondPages.find((request) => request.request.body.options.$skipToken === 'networks-page-2');
      const attachmentPage = secondPages.find(
        (request) => request.request.body.options.$skipToken === 'attachments-page-2'
      );
      networkPage!.flush({ data: [] });
      attachmentPage!.flush({
        data: [{
          id: '/nic/app',
          name: 'app-nic',
          type: 'Microsoft.Network/networkInterfaces',
          properties: {
            ipConfigurations: [
              { properties: { subnet: { id: subnetId } } },
              { properties: { subnet: { id: subnetId.toUpperCase() } } }
            ],
            virtualMachine: {
              id: '/subscriptions/other/resourceGroups/apps/providers/Microsoft.Compute/virtualMachines/vm'
            }
          }
        }, {
          id: '/pe/other',
          name: 'unmatched',
          type: 'Microsoft.Network/privateEndpoints',
          properties: { subnet: { id: '/different/subnet' } }
        }]
      });

      const subnet = result?.[0].subnets[0];
      expect(subnet?.natGateway?.name).toBe('nat');
      expect(subnet?.delegations).toEqual(['Microsoft.Web/serverFarms']);
      expect(subnet?.serviceEndpoints).toEqual(['Microsoft.Storage']);
      expect(subnet?.privateEndpoints).toEqual([{ id: '/pe/storage', name: 'storage-pe' }]);
      expect(subnet?.networkInterfaces.length).toBe(1);
      expect(subnet?.networkInterfaces[0].virtualMachine?.name).toBe('vm');
    });

    it('rejects truncated data without a continuation token instead of showing an empty topology', () => {
      const next = jasmine.createSpy('next');
      const error = jasmine.createSpy('error');
      service.getNetworkTopologies().subscribe({ next, error });

      const requests = http.match(url);
      requests[0].flush({ data: [network], resultTruncated: 'true' });
      if (!requests[1].cancelled) {
        requests[1].flush({ data: [] });
      }

      expect(next).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalled();
    });

    it('does not emit partial topology when an attachment page fails', () => {
      const next = jasmine.createSpy('next');
      const error = jasmine.createSpy('error');
      service.getNetworkTopologies().subscribe({ next, error });

      const requests = http.match(url);
      const networksRequest = requests.find((request) => request.request.body.query.includes('virtualnetworks'));
      const attachmentsRequest = requests.find((request) => request.request.body.query.includes('privateendpoints'));
      networksRequest!.flush({ data: [network] });
      attachmentsRequest!.flush({ data: [], $skipToken: 'next-page' });
      http.expectOne(url).flush('Forbidden', { status: 403, statusText: 'Forbidden' });

      expect(next).not.toHaveBeenCalled();
      expect(error).toHaveBeenCalled();
    });
  });

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(ResourceGraphService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('queries tagged resources without restricting resource types', () => {
    let resources: AzureTaggedAppResource[] | undefined;
    service.getTaggedApplicationResources().subscribe((result) => resources = result);

    const request = http.expectOne(url);
    expect(request.request.method).toBe('POST');
    expect(request.request.body.subscriptions).toEqual([environment.azure.subscriptionId]);
    expect(request.request.body.query).toContain("where isnotempty(tags['azome-apps'])");
    expect(request.request.body.query).not.toMatch(/where type/i);
    expect(request.request.body.options.resultFormat).toBe('objectArray');
    request.flush({ data: [resource] });

    expect(resources).toEqual([resource]);
  });

  it('collects every page before emitting the result', () => {
    const results: AzureTaggedAppResource[][] = [];
    service.getTaggedApplicationResources().subscribe((result) => results.push(result));

    http.expectOne(url).flush({ data: [resource], $skipToken: 'next-page' });
    expect(results).toEqual([]);

    const secondPage = http.expectOne(url);
    expect(secondPage.request.body.options.$skipToken).toBe('next-page');
    const otherResource = { ...resource, id: 'second', name: 'second' };
    secondPage.flush({ data: [otherResource] });

    expect(results).toEqual([[resource, otherResource]]);
  });

  it('returns an empty list when there are no tagged resources', () => {
    let resources: AzureTaggedAppResource[] | undefined;
    service.getTaggedApplicationResources().subscribe((result) => resources = result);
    http.expectOne(url).flush({ data: [] });
    expect(resources).toEqual([]);
  });

  it('executes a custom query and returns its result rows', () => {
    const query = 'Resources | limit 5';
    const results = [{ name: 'storage-one', type: 'microsoft.storage/storageaccounts' }];
    const columns = [{ name: 'name', type: 'string' }, { name: 'type', type: 'string' }];
    let response: ResourceGraphQueryResult | undefined;

    service.executeQuery(query).subscribe((result) => response = result);

    const request = http.expectOne(url);
    expect(request.request.method).toBe('POST');
    expect(request.request.body.subscriptions).toEqual([environment.azure.subscriptionId]);
    expect(request.request.body.query).toBe(query);
    expect(request.request.body.options.resultFormat).toBe('table');
    request.flush({
      data: { columns, rows: [['storage-one', 'microsoft.storage/storageaccounts']] },
      totalRecords: 20,
      resultTruncated: 'true',
      $skipToken: 'next-page'
    });

    expect(response).toEqual({
      columns,
      rows: results,
      totalRecords: 20,
      resultTruncated: 'true',
      $skipToken: 'next-page'
    });
  });

  it('preserves projected column names, nulls and nested values in query rows', () => {
    let response: ResourceGraphQueryResult | undefined;
    service.executeQuery('Resources | project name1 = name, properties')
      .subscribe((result) => response = result);
    http.expectOne(url).flush({
      data: {
        columns: [{ name: 'name1', type: 'string' }, { name: 'properties', type: 'dynamic' }],
        rows: [[null, { enabled: false, addresses: ['one', 'two'] }]]
      },
      totalRecords: 1,
      resultTruncated: 'false'
    });

    expect(response?.rows).toEqual([
      { name1: null, properties: { enabled: false, addresses: ['one', 'two'] } }
    ]);
  });

  it('preserves the schema of an empty custom query result', () => {
    let response: ResourceGraphQueryResult | undefined;
    service.executeQuery('Resources | where false | project name')
      .subscribe((result) => response = result);
    const columns = [{ name: 'name', type: 'string' }];
    http.expectOne(url).flush({
      data: { columns, rows: [] },
      totalRecords: 0,
      resultTruncated: 'false'
    });

    expect(response?.columns).toEqual(columns);
    expect(response?.rows).toEqual([]);
  });

  it('propagates page errors rather than returning partial results', () => {
    const next = jasmine.createSpy('next');
    const error = jasmine.createSpy('error');
    service.getTaggedApplicationResources().subscribe({ next, error });
    http.expectOne(url).flush({ data: [resource], $skipToken: 'next-page' });
    http.expectOne(url).flush('Forbidden', { status: 403, statusText: 'Forbidden' });

    expect(next).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it('escapes quotes in resource IDs before adding them to a Resource Graph query', () => {
    const resourceId = "/subscriptions/sub/resourceGroups/apps/providers/Microsoft.Web/sites/o'brien";
    service.getResourceDetails(resourceId).subscribe();

    const request = http.expectOne(url);
    const expectedFilter = "where id =~ '/subscriptions/sub/resourceGroups/apps/"
      + "providers/Microsoft.Web/sites/o''brien'";
    expect(request.request.body.query).toContain(expectedFilter);
    request.flush({ data: [] });
  });

});
