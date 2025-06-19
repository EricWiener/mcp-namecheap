#!/usr/bin/env node

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { NamecheapClient } from './namecheap-client.js';
import { NamecheapConfig, EnabledTools } from './types.js';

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
      setCustom: process.env.NAMECHEAP_ENABLE_SETCUSTOM !== 'false',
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

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('Namecheap MCP server running on stdio');
  }
}

const server = new NamecheapMCPServer();
server.run().catch(console.error); 