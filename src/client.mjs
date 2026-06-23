/**
 * Mailpit HTTP API client for local email testing.
 * @see https://mailpit.axllent.org/docs/api-v1/
 */

const DEFAULT_BASE_URL = 'http://127.0.0.1:8025';
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_POLL_MS = 500;

/**
 * @param {string | undefined} raw
 */
function normalizeBaseUrl(raw) {
  const value = (raw ?? DEFAULT_BASE_URL).trim().replace(/\/+$/, '');
  return value || DEFAULT_BASE_URL;
}

/**
 * @param {number | undefined} raw
 */
function timeoutMs(raw) {
  const parsed = Number(raw ?? DEFAULT_TIMEOUT_MS);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_TIMEOUT_MS;
}

/**
 * @param {Record<string, string | undefined>} [options]
 */
export function createMailpitClient(options = {}) {
  const baseUrl = normalizeBaseUrl(options.baseUrl ?? process.env.MAILPIT_URL);
  const authUser = options.authUser ?? process.env.MAILPIT_AUTH_USER;
  const authPass = options.authPass ?? process.env.MAILPIT_AUTH_PASS;
  const requestTimeoutMs = timeoutMs(options.timeoutMs ?? process.env.MAILPIT_TIMEOUT_MS);

  /**
   * @param {string} path
   * @param {RequestInit} [init]
   */
  async function request(path, init = {}) {
    const url = `${baseUrl}${path.startsWith('/') ? path : `/${path}`}`;
    const headers = new Headers(init.headers ?? {});

    if (authUser && authPass) {
      const token = Buffer.from(`${authUser}:${authPass}`).toString('base64');
      headers.set('Authorization', `Basic ${token}`);
    }

    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), requestTimeoutMs);

    try {
      const response = await fetch(url, {
        ...init,
        headers,
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') ?? '';
      const isJson = contentType.includes('application/json');
      const body = isJson ? await response.json() : await response.text();

      if (!response.ok) {
        const detail =
          typeof body === 'object' && body && 'Error' in body
            ? String(body.Error)
            : typeof body === 'string'
              ? body
              : JSON.stringify(body);
        throw new Error(`Mailpit ${init.method ?? 'GET'} ${path} failed (${response.status}): ${detail}`);
      }

      return body;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    baseUrl,

    async getInfo() {
      return /** @type {Promise<Record<string, unknown>>} */ (request('/api/v1/info'));
    },

    /**
     * @param {{ start?: number, limit?: number }} [params]
     */
    async listMessages(params = {}) {
      const search = new URLSearchParams();
      if (params.start != null) search.set('start', String(params.start));
      if (params.limit != null) search.set('limit', String(params.limit));
      const qs = search.toString();
      return /** @type {Promise<{ messages?: MessageSummary[], total?: number }>} */ (
        request(`/api/v1/messages${qs ? `?${qs}` : ''}`)
      );
    },

    /**
     * @param {string} query
     * @param {{ start?: number, limit?: number }} [params]
     */
    async searchMessages(query, params = {}) {
      const search = new URLSearchParams({ query });
      if (params.start != null) search.set('start', String(params.start));
      if (params.limit != null) search.set('limit', String(params.limit));
      return /** @type {Promise<{ messages?: MessageSummary[], total?: number }>} */ (
        request(`/api/v1/search?${search.toString()}`)
      );
    },

    /**
     * @param {string} id
     */
    async getMessage(id) {
      return /** @type {Promise<MessageDetail>} */ (request(`/api/v1/message/${encodeURIComponent(id)}`));
    },

    async deleteAll() {
      await request('/api/v1/messages', { method: 'DELETE' });
      return { ok: true };
    },

    /**
     * @param {string} recipientEmail
     */
    async getLatestForRecipient(recipientEmail) {
      const result = await this.searchMessages(`to:${recipientEmail}`, { limit: 1 });
      const latest = result.messages?.[0];
      if (!latest?.ID) {
        return null;
      }
      return this.getMessage(latest.ID);
    },

    /**
     * @param {{
     *   to?: string,
     *   from?: string,
     *   subjectContains?: string,
     *   query?: string,
     *   timeoutMs?: number,
     *   pollIntervalMs?: number,
     * }} options
     */
    async waitForMessage(options) {
      const deadline = Date.now() + (options.timeoutMs ?? 15_000);
      const pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_MS;

      const queryParts = [];
      if (options.query) {
        queryParts.push(options.query);
      } else {
        if (options.to) queryParts.push(`to:${options.to}`);
        if (options.from) queryParts.push(`from:${options.from}`);
        if (options.subjectContains) {
          queryParts.push(`subject:"${options.subjectContains.replace(/"/g, '\\"')}"`);
        }
      }

      if (queryParts.length === 0) {
        throw new Error('waitForMessage requires query, to, from, or subjectContains');
      }

      const query = queryParts.join(' ');

      while (Date.now() < deadline) {
        const result = await this.searchMessages(query, { limit: 1 });
        const summary = result.messages?.[0];
        if (summary?.ID) {
          return this.getMessage(summary.ID);
        }
        await sleep(pollIntervalMs);
      }

      throw new Error(`Timed out waiting for Mailpit message matching: ${query}`);
    },
  };
}

/**
 * Extract a numeric OTP/verification code from plain text or HTML email bodies.
 * @param {string} text
 * @param {{ pattern?: RegExp }} [options]
 */
export function extractOtp(text, options = {}) {
  const pattern =
    options.pattern ??
    /\b(?:verification|confirm(?:ation)?|security|auth(?:entication)?|one[- ]time|otp|code)[^\d]{0,40}(\d{4,8})\b/i;

  const match = text.match(pattern);
  if (match?.[1]) {
    return match[1];
  }

  const fallback = text.match(/\b(\d{6})\b/);
  return fallback?.[1] ?? null;
}

/**
 * @param {MessageDetail} message
 */
export function messagePlainText(message) {
  if (message.Text) return message.Text;
  if (message.HTML) return stripHtml(message.HTML);
  return message.Snippet ?? '';
}

/**
 * @param {string} html
 */
function stripHtml(html) {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * @param {number} ms
 */
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * @typedef {{ ID?: string, MessageID?: string, From?: { Address?: string, Name?: string }, To?: { Address?: string, Name?: string }[], Subject?: string, Snippet?: string, Created?: string }} MessageSummary
 * @typedef {MessageSummary & { Text?: string, HTML?: string }} MessageDetail
 */

export const defaultClient = createMailpitClient();
