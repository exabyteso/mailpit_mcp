#!/usr/bin/env node
/**
 * Stdio MCP server for Mailpit — browse and assert local test email.
 * @module
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerMailpitTools } from './tools.mjs';

const server = new McpServer(
  {
    name: 'mailpit-mcp',
    version: '0.1.0',
  },
  {
    capabilities: {
      tools: {},
    },
  },
);

registerMailpitTools(server);

const transport = new StdioServerTransport();
await server.connect(transport);
