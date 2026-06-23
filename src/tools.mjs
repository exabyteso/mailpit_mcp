import { z } from 'zod';
import {
  createMailpitClient,
  extractOtp,
  messagePlainText,
} from './client.mjs';

/** @param {unknown} data */
function textResult(data) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  };
}

/** @param {string} message */
function errorResult(message) {
  return {
    isError: true,
    content: [{ type: 'text', text: message }],
  };
}

function client() {
  return createMailpitClient();
}

/**
 * @param {import('@modelcontextprotocol/sdk/server/mcp.js').McpServer} server
 */
export function registerMailpitTools(server) {
  server.registerTool(
    'mailpit_health',
    {
      description: 'Check Mailpit server health via GET /api/v1/info',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => {
      try {
        const info = await client().getInfo();
        return textResult({ ok: true, info });
      } catch (error) {
        return errorResult(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    'mailpit_list_messages',
    {
      description: 'List recent captured messages (newest first)',
      inputSchema: {
        start: z.number().int().min(0).optional().describe('Pagination offset'),
        limit: z.number().int().min(1).max(100).optional().describe('Max messages to return'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ start, limit }) => {
      try {
        const result = await client().listMessages({ start, limit });
        return textResult({
          total: result.total ?? result.messages?.length ?? 0,
          messages: summarizeMessages(result.messages ?? []),
        });
      } catch (error) {
        return errorResult(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    'mailpit_search',
    {
      description: 'Search messages using Mailpit query syntax (e.g. to:user@example.test subject:welcome)',
      inputSchema: {
        query: z.string().min(1).describe('Mailpit search query'),
        limit: z.number().int().min(1).max(100).optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ query, limit }) => {
      try {
        const result = await client().searchMessages(query, { limit });
        return textResult({
          query,
          total: result.total ?? result.messages?.length ?? 0,
          messages: summarizeMessages(result.messages ?? []),
        });
      } catch (error) {
        return errorResult(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    'mailpit_get_message',
    {
      description: 'Get full message content by ID (or "latest")',
      inputSchema: {
        id: z.string().min(1).describe('Message ID or "latest"'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ id }) => {
      try {
        const message = await client().getMessage(id);
        return textResult(formatMessageDetail(message));
      } catch (error) {
        return errorResult(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    'mailpit_get_latest_for_recipient',
    {
      description: 'Get the most recent message sent to a recipient email address',
      inputSchema: {
        recipient: z.string().email().describe('Recipient email address'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ recipient }) => {
      try {
        const message = await client().getLatestForRecipient(recipient);
        if (!message) {
          return textResult({ found: false, recipient, message: null });
        }
        return textResult({ found: true, recipient, message: formatMessageDetail(message) });
      } catch (error) {
        return errorResult(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    'mailpit_wait_for_message',
    {
      description: 'Poll Mailpit until a matching message arrives or timeout',
      inputSchema: {
        to: z.string().email().optional(),
        from: z.string().optional(),
        subject_contains: z.string().optional(),
        query: z.string().optional(),
        timeout_ms: z.number().int().min(1000).max(120_000).optional(),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ to, from, subject_contains, query, timeout_ms }) => {
      try {
        const message = await client().waitForMessage({
          to,
          from,
          subjectContains: subject_contains,
          query,
          timeoutMs: timeout_ms,
        });
        return textResult({ found: true, message: formatMessageDetail(message) });
      } catch (error) {
        return errorResult(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    'mailpit_extract_otp',
    {
      description: 'Extract a numeric verification code from message plain text or HTML',
      inputSchema: {
        text: z.string().optional().describe('Raw text to parse'),
        message_id: z.string().optional().describe('Fetch body from this message ID instead'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ text, message_id }) => {
      try {
        let source = text ?? '';
        if (message_id) {
          const message = await client().getMessage(message_id);
          source = messagePlainText(message);
        }
        if (!source.trim()) {
          return errorResult('Provide text or message_id');
        }
        const code = extractOtp(source);
        return textResult({ code, found: Boolean(code) });
      } catch (error) {
        return errorResult(error instanceof Error ? error.message : String(error));
      }
    },
  );

  server.registerTool(
    'mailpit_delete_all',
    {
      description: 'Delete all messages in the Mailpit mailbox (test reset)',
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async () => {
      try {
        await client().deleteAll();
        return textResult({ ok: true, deleted: 'all' });
      } catch (error) {
        return errorResult(error instanceof Error ? error.message : String(error));
      }
    },
  );
}

/**
 * @param {import('./client.mjs').MessageSummary[]} messages
 */
function summarizeMessages(messages) {
  return messages.map((message) => ({
    id: message.ID,
    from: message.From?.Address ?? null,
    to: (message.To ?? []).map((entry) => entry.Address).filter(Boolean),
    subject: message.Subject ?? null,
    snippet: message.Snippet ?? null,
    created: message.Created ?? null,
  }));
}

/**
 * @param {import('./client.mjs').MessageDetail} message
 */
function formatMessageDetail(message) {
  const plain = messagePlainText(message);
  return {
    id: message.ID,
    from: message.From?.Address ?? null,
    to: (message.To ?? []).map((entry) => entry.Address).filter(Boolean),
    subject: message.Subject ?? null,
    text: message.Text ?? null,
    html: message.HTML ?? null,
    plain,
    otp: extractOtp(plain),
    created: message.Created ?? null,
  };
}
