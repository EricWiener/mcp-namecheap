import axios from 'axios';
import { parseString } from 'xml2js';
import { promisify } from 'util';
import {
  NamecheapConfig,
  NamecheapResponse,
  DomainInfo,
  DomainCheckResult,
  DnsHostRecord,
  DnsHostsResult,
} from './types.js';

const parseXML = promisify(parseString);
const DNS_RECORD_TYPES = new Set(['A', 'AAAA', 'ALIAS', 'CAA', 'CNAME', 'MX', 'MXE', 'NS', 'TXT', 'URL', 'URL301', 'FRAME']);

export class NamecheapClient {
  private config: NamecheapConfig;
  private baseUrl: string;

  constructor(config: NamecheapConfig) {
    this.config = config;
    this.baseUrl = config.sandbox
      ? 'https://api.sandbox.namecheap.com/xml.response'
      : 'https://api.namecheap.com/xml.response';
  }

  private splitDomain(domainName: string): { sld: string; tld: string } {
    const parts = domainName.trim().toLowerCase().split('.').filter(Boolean);
    if (parts.length < 2) {
      throw new Error('domain must include both SLD and TLD, e.g. example.com');
    }

    return {
      sld: parts[0],
      tld: parts.slice(1).join('.')
    };
  }

  private normalizeHostRecord(record: DnsHostRecord): DnsHostRecord {
    const type = String(record.type || '').toUpperCase();
    if (!DNS_RECORD_TYPES.has(type)) {
      throw new Error(`Unsupported DNS record type: ${record.type}`);
    }

    if (!record.name || typeof record.name !== 'string') {
      throw new Error('DNS record name is required');
    }

    if (!record.address || typeof record.address !== 'string') {
      throw new Error('DNS record address is required');
    }

    const normalized: DnsHostRecord = {
      name: record.name,
      type: type as DnsHostRecord['type'],
      address: record.address,
    };

    if (record.hostId) normalized.hostId = String(record.hostId);
    if (record.mxPref !== undefined && record.mxPref !== '') normalized.mxPref = String(record.mxPref);
    if (record.ttl !== undefined && record.ttl !== '') normalized.ttl = String(record.ttl);
    if (record.emailType !== undefined && record.emailType !== '') normalized.emailType = String(record.emailType);
    if (record.flag !== undefined && record.flag !== '') normalized.flag = String(record.flag);
    if (record.tag !== undefined && record.tag !== '') normalized.tag = String(record.tag);

    return normalized;
  }

  private recordsToSetHostsParams(records: DnsHostRecord[]): Record<string, string> {
    return records.reduce<Record<string, string>>((params, rawRecord, index) => {
      const record = this.normalizeHostRecord(rawRecord);
      const position = index + 1;

      params[`HostName${position}`] = record.name;
      params[`RecordType${position}`] = record.type;
      params[`Address${position}`] = record.address;

      if (record.mxPref !== undefined) params[`MXPref${position}`] = record.mxPref;
      if (record.ttl !== undefined) params[`TTL${position}`] = record.ttl;
      if (record.emailType !== undefined) params[`EmailType${position}`] = record.emailType;
      if (record.flag !== undefined) params[`Flag${position}`] = record.flag;
      if (record.tag !== undefined) params[`Tag${position}`] = record.tag;

      return params;
    }, {});
  }

  private async makeRequest(command: string, additionalParams: Record<string, string> = {}): Promise<any> {
    const params = new URLSearchParams({
      ApiUser: this.config.apiUser,
      ApiKey: this.config.apiKey,
      UserName: this.config.userName,
      ClientIp: this.config.clientIp,
      Command: command,
      ...additionalParams
    });

    try {
      const response = await axios.get(`${this.baseUrl}?${params.toString()}`);
      const parsed = await parseXML(response.data) as NamecheapResponse;

      if (parsed.ApiResponse.$.Status !== 'OK') {
        const errors = parsed.ApiResponse.Errors;
        if (errors && errors.length > 0) {
          throw new Error(`Namecheap API Error: ${errors[0].Error[0]._}`);
        }
        throw new Error('Unknown Namecheap API error');
      }

      return parsed.ApiResponse.CommandResponse[0];
    } catch (error: any) {
      if (axios.isAxiosError(error)) {
        throw new Error(`HTTP Error: ${error.message}`);
      }
      throw error;
    }
  }

  async getList(): Promise<DomainInfo[]> {
    const response = await this.makeRequest('namecheap.domains.getList');

    if (!response.DomainGetListResult || !response.DomainGetListResult[0] || !response.DomainGetListResult[0].Domain) {
      return [];
    }

    const domains = response.DomainGetListResult[0].Domain;
    return domains.map((domain: any) => ({
      id: domain.$.ID,
      name: domain.$.Name,
      user: domain.$.User,
      created: domain.$.Created,
      expires: domain.$.Expires,
      isExpired: domain.$.IsExpired === 'true',
      isLocked: domain.$.IsLocked === 'true',
      autoRenew: domain.$.AutoRenew === 'true',
      whoisGuard: domain.$.WhoisGuard,
      isPremium: domain.$.IsPremium === 'true',
      isOurDns: domain.$.IsOurDNS === 'true'
    }));
  }

  async check(domainList: string[]): Promise<DomainCheckResult[]> {
    const domainListParam = domainList.join(',');
    const response = await this.makeRequest('namecheap.domains.check', {
      DomainList: domainListParam
    });

    if (!response.DomainCheckResult) {
      return [];
    }

    const results = Array.isArray(response.DomainCheckResult)
      ? response.DomainCheckResult
      : [response.DomainCheckResult];

    return results.map((result: any) => ({
      domain: result.$.Domain,
      available: result.$.Available === 'true',
      errorCode: result.$.ErrorCode,
      description: result.$.Description,
      isPremiumName: result.$.IsPremiumName === 'true',
      premiumRegistrationPrice: result.$.PremiumRegistrationPrice,
      premiumRenewalPrice: result.$.PremiumRenewalPrice,
      premiumRestorePrice: result.$.PremiumRestorePrice,
      premiumTransferPrice: result.$.PremiumTransferPrice,
      icannFee: result.$.IcannFee,
      eapFee: result.$.EapFee
    }));
  }

  async setCustom(domainName: string, nameservers: string[]): Promise<boolean> {
    const { sld, tld } = this.splitDomain(domainName);

    const response = await this.makeRequest('namecheap.domains.dns.setCustom', {
      SLD: sld,
      TLD: tld,
      Nameservers: nameservers.join(',')
    });

    return response.DomainDNSSetCustomResult &&
           response.DomainDNSSetCustomResult[0] &&
           response.DomainDNSSetCustomResult[0].$.Updated === 'true';
  }

  async getHosts(domainName: string): Promise<DnsHostsResult> {
    const { sld, tld } = this.splitDomain(domainName);
    const response = await this.makeRequest('namecheap.domains.dns.getHosts', {
      SLD: sld,
      TLD: tld
    });

    const result = response.DomainDNSGetHostsResult?.[0];
    if (!result) {
      return {
        domain: domainName,
        emailType: undefined,
        isUsingOurDns: false,
        hosts: []
      };
    }

    const hosts = result.Host || result.host || [];

    return {
      domain: result.$.Domain,
      emailType: result.$.EmailType,
      isUsingOurDns: result.$.IsUsingOurDNS === 'true',
      hosts: hosts.map((host: any) => ({
        hostId: host.$.HostId,
        name: host.$.Name,
        type: host.$.Type,
        address: host.$.Address,
        mxPref: host.$.MXPref,
        ttl: host.$.TTL,
        emailType: host.$.EmailType,
        flag: host.$.Flag,
        tag: host.$.Tag
      }))
    };
  }

  async setHosts(domainName: string, records: DnsHostRecord[], emailType?: string): Promise<boolean> {
    const { sld, tld } = this.splitDomain(domainName);
    const response = await this.makeRequest('namecheap.domains.dns.setHosts', {
      SLD: sld,
      TLD: tld,
      ...(emailType ? { EmailType: emailType } : {}),
      ...this.recordsToSetHostsParams(records)
    });

    return response.DomainDNSSetHostsResult &&
           response.DomainDNSSetHostsResult[0] &&
           response.DomainDNSSetHostsResult[0].$.IsSuccess === 'true';
  }

  async upsertHost(domainName: string, record: DnsHostRecord, replaceExisting = false): Promise<DnsHostRecord[]> {
    const current = await this.getHosts(domainName);
    const normalized = this.normalizeHostRecord(record);
    const keptHosts = replaceExisting
      ? current.hosts.filter((host) => !(host.name === normalized.name && host.type === normalized.type))
      : current.hosts.filter((host) => !(host.name === normalized.name && host.type === normalized.type && host.address === normalized.address));
    const nextHosts = [...keptHosts, normalized];

    const success = await this.setHosts(domainName, nextHosts, current.emailType);
    if (!success) {
      throw new Error(`Failed to upsert DNS host record for ${domainName}`);
    }

    return nextHosts;
  }

  async deleteHosts(domainName: string, filter: Partial<Pick<DnsHostRecord, 'name' | 'type' | 'address'>>): Promise<DnsHostRecord[]> {
    if (!filter.name && !filter.type && !filter.address) {
      throw new Error('At least one delete filter is required');
    }

    const current = await this.getHosts(domainName);
    const nextHosts = current.hosts.filter((host) => {
      if (filter.name && host.name !== filter.name) return true;
      if (filter.type && host.type !== String(filter.type).toUpperCase()) return true;
      if (filter.address && host.address !== filter.address) return true;
      return false;
    });

    if (nextHosts.length === current.hosts.length) {
      throw new Error('No DNS host records matched the delete filter');
    }

    const success = await this.setHosts(domainName, nextHosts, current.emailType);
    if (!success) {
      throw new Error(`Failed to delete DNS host records for ${domainName}`);
    }

    return nextHosts;
  }
}
