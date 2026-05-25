export interface NamecheapConfig {
  apiUser: string;
  apiKey: string;
  userName: string;
  clientIp: string;
  sandbox?: boolean;
}

export interface DomainInfo {
  id: string;
  name: string;
  user: string;
  created: string;
  expires: string;
  isExpired: boolean;
  isLocked: boolean;
  autoRenew: boolean;
  whoisGuard: string;
  isPremium: boolean;
  isOurDns: boolean;
}

export interface DomainCheckResult {
  domain: string;
  available: boolean;
  errorCode?: string;
  description?: string;
  isPremiumName?: boolean;
  premiumRegistrationPrice?: string;
  premiumRenewalPrice?: string;
  premiumRestorePrice?: string;
  premiumTransferPrice?: string;
  icannFee?: string;
  eapFee?: string;
}

export type DnsRecordType =
  | 'A'
  | 'AAAA'
  | 'ALIAS'
  | 'CAA'
  | 'CNAME'
  | 'MX'
  | 'MXE'
  | 'NS'
  | 'TXT'
  | 'URL'
  | 'URL301'
  | 'FRAME';

export interface DnsHostRecord {
  hostId?: string;
  name: string;
  type: DnsRecordType;
  address: string;
  mxPref?: string;
  ttl?: string;
  emailType?: string;
  flag?: string;
  tag?: string;
}

export interface DnsHostsResult {
  domain: string;
  emailType?: string;
  isUsingOurDns: boolean;
  hosts: DnsHostRecord[];
}

export interface NamecheapResponse<T = any> {
  ApiResponse: {
    $: {
      Status: string;
      xmlns: string;
    };
    Errors?: Array<{
      Error: Array<{
        $: {
          Number: string;
        };
        _: string;
      }>;
    }>;
    Warnings?: any;
    RequestedCommand: string[];
    CommandResponse: T[];
    Server: string[];
    GMTTimeDifference: string[];
    ExecutionTime: string[];
  };
}

export interface EnabledTools {
  getList: boolean;
  check: boolean;
  setCustom: boolean;
  getHosts: boolean;
  setHosts: boolean;
  upsertHost: boolean;
  deleteHost: boolean;
}
