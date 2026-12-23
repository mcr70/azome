import { Injectable } from '@angular/core';
import { Observable, map, shareReplay } from 'rxjs';
import { ArmApiService } from '@services/azure/arm-api.service';
import { AzureResourceDetail } from '@services/azure/resource-graph.service';

export type DnsGroup = 'Public DNS zones' | 'Private DNS zones' | 'DNS resolvers';

export interface DnsRecordProperties {
  ttl?: number;
  aRecords?: Array<{ ipv4Address?: string }>;
  aaaaRecords?: Array<{ ipv6Address?: string }>;
  caaRecords?: Array<{ flags?: number; tag?: string; value?: string }>;
  cnameRecord?: { cname?: string };
  txtRecords?: Array<{ value?: string[] }>;
  mxRecords?: Array<{ preference?: number; exchange?: string }>;
  nsRecords?: Array<{ nsdname?: string }>;
  ptrRecords?: Array<{ ptrdname?: string }>;
  soaRecord?: Record<string, string | number>;
  srvRecords?: Array<Record<string, string | number>>;
}

export interface DnsRecordSet {
  id?: string;
  name: string;
  type: string;
  properties: DnsRecordProperties;
}

export interface DnsRecordSelection {
  zone: DnsResource;
  record: DnsRecordSet;
}

export interface DnsVirtualNetworkLink {
  id: string;
  name: string;
  properties: {
    virtualNetwork?: { id?: string };
    virtualNetworkLinkState?: string;
    provisioningState?: string;
    registrationEnabled?: boolean;
  };
}

export interface DnsResourceProperties {
  numberOfVirtualNetworkLinks?: number;
  numberOfRecordSets?: number;
  dnsResolverState?: string;
  provisioningState?: string;
  virtualNetwork?: { id?: string };
  [key: string]: unknown;
}

export interface DnsGraphResource extends AzureResourceDetail {
  resourceGroup: string;
  subscriptionId: string;
  properties: DnsResourceProperties;
}

export type DnsResolverRelatedResource = AzureResourceDetail;

export interface DnsResource extends DnsGraphResource {
  dnsGroup: DnsGroup;
}

interface ArmList<T> {
  value?: T[];
}

@Injectable({ providedIn: 'root' })
export class DnsViewService {
  private readonly linksCache = new Map<string, Observable<DnsVirtualNetworkLink[]>>();
  private readonly recordsCache = new Map<string, Observable<DnsRecordSet[]>>();

  constructor(private readonly armApi: ArmApiService) {}

  public loadLinks(resource: DnsResource): Observable<DnsVirtualNetworkLink[]> {
    const key = resource.id.toLocaleLowerCase();
    const cached = this.linksCache.get(key);
    if (cached) {
      return cached;
    }
    const request = this.armApi.get<ArmList<DnsVirtualNetworkLink>>(
      `${resource.id}/virtualNetworkLinks`,
      { params: { 'api-version': '2018-09-01' } }
    ).pipe(
      map((response) => response.value ?? []),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    this.linksCache.set(key, request);
    return request;
  }

  public loadRecords(resource: DnsResource): Observable<DnsRecordSet[]> {
    const key = resource.id.toLocaleLowerCase();
    const cached = this.recordsCache.get(key);
    if (cached) {
      return cached;
    }
    const version = resource.dnsGroup === 'Private DNS zones' ? '2018-09-01' : '2018-05-01';
    const request = this.armApi.get<ArmList<DnsRecordSet>>(`${resource.id}/recordsets`, {
      params: { 'api-version': version }
    }).pipe(
      map((response) => response.value ?? []),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    this.recordsCache.set(key, request);
    return request;
  }
}
