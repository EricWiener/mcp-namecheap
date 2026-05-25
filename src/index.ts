#!/usr/bin/env node

import 'dotenv/config';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { NamecheapClient } from './namecheap-client.js';
import { NamecheapConfig, EnabledTools, DnsHostRecord } from './types.js';

class NamecheapMCPServer {
  private server: Server;
  private client: NamecheapClient;
  private enabledTools: EnabledTools;

  constructor() {
    this.server = new Server(
      {
        name: 'namecheap-server',
        version: '1.0.0',
      },
      {
        capabilities: {
          tools: {},
        },
      }
    );

    // Load configuration from environment variables
    const config: NamecheapConfig = {
      apiUser: process.env.NAMECHEAP_API_USER || '',
      apiKey: process.env.NAMECHEAP_API_KEY || '',
      userName: process.env.NAMECHEAP_USERNAME || '',
      clientIp: process.env.NAMECHEAP_CLIENT_IP || '',
      sandbox: process.env.NAMECHEAP_SANDBOX === 'true',
    };

    // Configure which tools are enabled
    this.enabledTools = {
      getList: process.env.NAMECHEAP_ENABLE_GETLIST !== 'false',
      check: process.env.NAMECHEAP_ENABLE_CHECK !== 'false',
      setCustom: process.env.NAMECHEAP_ENABLE_SETCUSTOM === 'true',
      getHosts: process.env.NAMECHEAP_ENABLE_GETHOSTS !== 'false',
      setHosts: process.env.NAMECHEAP_ENABLE_SETHOSTS === 'true',
      upsertHost: process.env.NAMECHEAP_ENABLE_UPSERTHOST === 'true',
      deleteHost: process.env.NAMECHEAP_ENABLE_DELETEHOST === 'true',
    };

    this.client = new NamecheapClient(config);
    this.setupHandlers();
  }

  private setupHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => {
      const tools: Tool[] = [];

      if (this.enabledTools.getList) {
        tools.push({
          name: 'namecheap_get_domain_list',
          description: 'Get a list of all domains in your Namecheap account',
          inputSchema: {
            type: 'object',
            properties: {},
            required: [],
          },
        });
      }

      if (this.enabledTools.check) {
        tools.push({
          name: 'namecheap_check_domain_availability',
          description: 'Check the availability of one or more domains',
          inputSchema: {
            type: 'object',
            properties: {
              domains: {
                type: 'array',
                items: {
                  type: 'string',
                },
                description: 'Array of domain names to check (e.g., ["example.com", "test.org"])',
              },
            },
            required: ['domains'],
          },
        });
      }

      if (this.enabledTools.setCustom) {
        tools.push({
          name: 'namecheap_set_custom_dns',
          description: 'Set custom DNS nameservers for a domain',
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                description: 'The domain name (e.g., "example.com")',
              },
              nameservers: {
                type: 'array',
                items: {
                  type: 'string',
                },
                description: 'Array of nameserver addresses (e.g., ["ns1.example.com", "ns2.example.com"])',
                minItems: 1,
                maxItems: 12,
              },
            },
            required: ['domain', 'nameservers'],
          },
        });
      }

      if (this.enabledTools.getHosts) {
        tools.push({
          name: 'namecheap_get_dns_hosts',
          description: 'Get Namecheap DNS host records for a domain',
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                description: 'The domain name (e.g., "example.com")',
              },
            },
            required: ['domain'],
          },
        });
      }

      if (this.enabledTools.upsertHost) {
        tools.push({
          name: 'namecheap_upsert_dns_host',
          description: 'Add or update one DNS host record while preserving existing records',
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                description: 'The domain name (e.g., "example.com")',
              },
              record: {
                type: 'object',
                properties: {
                  name: {
                    type: 'string',
                    description: 'Host name, such as "@", "www", or "api"',
                  },
                  type: {
                    type: 'string',
                    enum: ['A', 'AAAA', 'ALIAS', 'CAA', 'CNAME', 'MX', 'MXE', 'NS', 'TXT', 'URL', 'URL301', 'FRAME'],
                  },
                  address: {
                    type: 'string',
                    description: 'Record value, such as an IP address, hostname, URL, or TXT value',
                  },
                  mxPref: {
                    type: 'string',
                    description: 'MX preference. Use for MX records.',
                  },
                  ttl: {
                    type: 'string',
                    description: 'TTL in seconds. Namecheap accepts 60 through 60000.',
                  },
                  emailType: {
                    type: 'string',
                    enum: ['MXE', 'MX', 'FWD', 'OX'],
                  },
                  flag: {
                    type: 'string',
                    description: 'CAA flag. Use for CAA records.',
                  },
                  tag: {
                    type: 'string',
                    enum: ['issue', 'issuewild', 'iodef'],
                  },
                },
                required: ['name', 'type', 'address'],
              },
              replaceExisting: {
                type: 'boolean',
                description: 'When true, replace all existing records with the same name and type. Otherwise only replaces an exact name/type/address match.',
              },
            },
            required: ['domain', 'record'],
          },
        });
      }

      if (this.enabledTools.deleteHost) {
        tools.push({
          name: 'namecheap_delete_dns_hosts',
          description: 'Delete matching DNS host records while preserving non-matching records',
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                description: 'The domain name (e.g., "example.com")',
              },
              filter: {
                type: 'object',
                properties: {
                  name: {
                    type: 'string',
                    description: 'Host name to match, such as "@", "www", or "api"',
                  },
                  type: {
                    type: 'string',
                    enum: ['A', 'AAAA', 'ALIAS', 'CAA', 'CNAME', 'MX', 'MXE', 'NS', 'TXT', 'URL', 'URL301', 'FRAME'],
                  },
                  address: {
                    type: 'string',
                    description: 'Record value to match',
                  },
                },
              },
              confirmDelete: {
                type: 'boolean',
                description: 'Must be true to delete matching records.',
              },
            },
            required: ['domain', 'filter', 'confirmDelete'],
          },
        });
      }

      if (this.enabledTools.setHosts) {
        tools.push({
          name: 'namecheap_set_dns_hosts',
          description: 'Replace all DNS host records for a domain. Dangerous: omitted records are deleted.',
          inputSchema: {
            type: 'object',
            properties: {
              domain: {
                type: 'string',
                description: 'The domain name (e.g., "example.com")',
              },
              records: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    type: {
                      type: 'string',
                      enum: ['A', 'AAAA', 'ALIAS', 'CAA', 'CNAME', 'MX', 'MXE', 'NS', 'TXT', 'URL', 'URL301', 'FRAME'],
                    },
                    address: { type: 'string' },
                    mxPref: { type: 'string' },
                    ttl: { type: 'string' },
                    emailType: { type: 'string', enum: ['MXE', 'MX', 'FWD', 'OX'] },
                    flag: { type: 'string' },
                    tag: { type: 'string', enum: ['issue', 'issuewild', 'iodef'] },
                  },
                  required: ['name', 'type', 'address'],
                },
              },
              confirmOverwrite: {
                type: 'boolean',
                description: 'Must be true because Namecheap setHosts overwrites the complete zone.',
              },
            },
            required: ['domain', 'records', 'confirmOverwrite'],
          },
        });
      }

      return { tools };
    });

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      const { name, arguments: args } = request.params;

      try {
        switch (name) {
          case 'namecheap_get_domain_list':
            if (!this.enabledTools.getList) {
              throw new Error('Domain list tool is disabled');
            }
            return await this.handleGetDomainList();

          case 'namecheap_check_domain_availability':
            if (!this.enabledTools.check) {
              throw new Error('Domain check tool is disabled');
            }
            return await this.handleCheckDomainAvailability(args);

          case 'namecheap_set_custom_dns':
            if (!this.enabledTools.setCustom) {
              throw new Error('Set custom DNS tool is disabled');
            }
            return await this.handleSetCustomDns(args);

          case 'namecheap_get_dns_hosts':
            if (!this.enabledTools.getHosts) {
              throw new Error('Get DNS hosts tool is disabled');
            }
            return await this.handleGetDnsHosts(args);

          case 'namecheap_upsert_dns_host':
            if (!this.enabledTools.upsertHost) {
              throw new Error('Upsert DNS host tool is disabled');
            }
            return await this.handleUpsertDnsHost(args);

          case 'namecheap_delete_dns_hosts':
            if (!this.enabledTools.deleteHost) {
              throw new Error('Delete DNS hosts tool is disabled');
            }
            return await this.handleDeleteDnsHosts(args);

          case 'namecheap_set_dns_hosts':
            if (!this.enabledTools.setHosts) {
              throw new Error('Set DNS hosts tool is disabled');
            }
            return await this.handleSetDnsHosts(args);

          default:
            throw new Error(`Unknown tool: ${name}`);
        }
      } catch (error: any) {
        return {
          content: [
            {
              type: 'text',
              text: `Error: ${error.message}`,
            },
          ],
          isError: true,
        };
      }
    });
  }

  private async handleGetDomainList() {
    const domains = await this.client.getList();

    return {
      content: [
        {
          type: 'text',
          text: `Found ${domains.length} domains:\n\n${domains
            .map(
              (domain) =>
                `• ${domain.name}\n  - Expires: ${domain.expires}\n  - Auto-renew: ${domain.autoRenew ? 'Yes' : 'No'}\n  - Locked: ${domain.isLocked ? 'Yes' : 'No'}\n  - Using Namecheap DNS: ${domain.isOurDns ? 'Yes' : 'No'}`
            )
            .join('\n\n')}`,
        },
      ],
    };
  }

  private async handleCheckDomainAvailability(args: any) {
    if (!args.domains || !Array.isArray(args.domains)) {
      throw new Error('domains parameter must be an array of domain names');
    }

    const results = await this.client.check(args.domains);

    return {
      content: [
        {
          type: 'text',
          text: `Domain availability check results:\n\n${results
            .map(
              (result) =>
                `• ${result.domain}: ${result.available ? '✅ Available' : '❌ Not available'}${
                  result.isPremiumName ? ' (Premium)' : ''
                }${result.premiumRegistrationPrice ? ` - $${result.premiumRegistrationPrice}` : ''}`
            )
            .join('\n')}`,
        },
      ],
    };
  }

  private async handleSetCustomDns(args: any) {
    if (!args.domain || typeof args.domain !== 'string') {
      throw new Error('domain parameter must be a string');
    }

    if (!args.nameservers || !Array.isArray(args.nameservers)) {
      throw new Error('nameservers parameter must be an array of strings');
    }

    if (args.nameservers.length < 1 || args.nameservers.length > 12) {
      throw new Error('nameservers must contain between 1 and 12 nameserver addresses');
    }

    const success = await this.client.setCustom(args.domain, args.nameservers);

    return {
      content: [
        {
          type: 'text',
          text: success
            ? `✅ Successfully set custom DNS for ${args.domain}\nNameservers: ${args.nameservers.join(', ')}`
            : `❌ Failed to set custom DNS for ${args.domain}`,
        },
      ],
    };
  }

  private parseDnsHostRecord(record: any): DnsHostRecord {
    if (!record || typeof record !== 'object') {
      throw new Error('record must be an object');
    }

    if (!record.name || typeof record.name !== 'string') {
      throw new Error('record.name must be a string');
    }

    if (!record.type || typeof record.type !== 'string') {
      throw new Error('record.type must be a string');
    }

    if (!record.address || typeof record.address !== 'string') {
      throw new Error('record.address must be a string');
    }

    return {
      name: record.name,
      type: record.type.toUpperCase() as DnsHostRecord['type'],
      address: record.address,
      mxPref: record.mxPref,
      ttl: record.ttl,
      emailType: record.emailType,
      flag: record.flag,
      tag: record.tag,
    };
  }

  private formatDnsHostRecord(record: DnsHostRecord): string {
    const extras = [
      record.mxPref ? `MXPref=${record.mxPref}` : '',
      record.ttl ? `TTL=${record.ttl}` : '',
      record.emailType ? `EmailType=${record.emailType}` : '',
      record.flag ? `Flag=${record.flag}` : '',
      record.tag ? `Tag=${record.tag}` : '',
    ].filter(Boolean);

    return `- ${record.name} ${record.type} ${record.address}${extras.length ? ` (${extras.join(', ')})` : ''}`;
  }

  private async handleGetDnsHosts(args: any) {
    if (!args.domain || typeof args.domain !== 'string') {
      throw new Error('domain parameter must be a string');
    }

    const result = await this.client.getHosts(args.domain);
    const records = result.hosts.length
      ? result.hosts.map((record) => this.formatDnsHostRecord(record)).join('\n')
      : 'No DNS host records found.';

    return {
      content: [
        {
          type: 'text',
          text: `DNS host records for ${result.domain}\nUsing Namecheap DNS: ${result.isUsingOurDns ? 'Yes' : 'No'}\n\n${records}`,
        },
      ],
    };
  }

  private async handleUpsertDnsHost(args: any) {
    if (!args.domain || typeof args.domain !== 'string') {
      throw new Error('domain parameter must be a string');
    }

    const record = this.parseDnsHostRecord(args.record);
    const records = await this.client.upsertHost(args.domain, record, args.replaceExisting === true);

    return {
      content: [
        {
          type: 'text',
          text: `Updated DNS host records for ${args.domain}.\n\n${records.map((host) => this.formatDnsHostRecord(host)).join('\n')}`,
        },
      ],
    };
  }

  private async handleDeleteDnsHosts(args: any) {
    if (!args.domain || typeof args.domain !== 'string') {
      throw new Error('domain parameter must be a string');
    }

    if (args.confirmDelete !== true) {
      throw new Error('confirmDelete must be true to delete DNS host records');
    }

    if (!args.filter || typeof args.filter !== 'object') {
      throw new Error('filter must be an object');
    }

    const records = await this.client.deleteHosts(args.domain, {
      name: args.filter.name,
      type: args.filter.type,
      address: args.filter.address,
    });

    return {
      content: [
        {
          type: 'text',
          text: `Deleted matching DNS host records for ${args.domain}.\n\nRemaining records:\n${records.map((host) => this.formatDnsHostRecord(host)).join('\n')}`,
        },
      ],
    };
  }

  private async handleSetDnsHosts(args: any) {
    if (!args.domain || typeof args.domain !== 'string') {
      throw new Error('domain parameter must be a string');
    }

    if (args.confirmOverwrite !== true) {
      throw new Error('confirmOverwrite must be true because this replaces all DNS host records');
    }

    if (!Array.isArray(args.records)) {
      throw new Error('records parameter must be an array');
    }

    const records: DnsHostRecord[] = args.records.map((record: any) => this.parseDnsHostRecord(record));
    const current = await this.client.getHosts(args.domain);
    const success = await this.client.setHosts(args.domain, records, current.emailType);

    return {
      content: [
        {
          type: 'text',
          text: success
            ? `Replaced DNS host records for ${args.domain}.\n\n${records.map((host) => this.formatDnsHostRecord(host)).join('\n')}`
            : `Failed to replace DNS host records for ${args.domain}`,
        },
      ],
    };
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('Namecheap MCP server running on stdio');
  }
}

const server = new NamecheapMCPServer();
server.run().catch(console.error);
