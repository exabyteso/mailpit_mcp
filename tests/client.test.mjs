import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it } from 'node:test';
import {
  createMailpitClient,
  extractOtp,
  messagePlainText,
} from '../src/client.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const fixtures = join(__dirname, 'fixtures');

describe('extractOtp', () => {
  it('extracts code from verification template text', () => {
    const code = extractOtp('Your verification code is 123456. Expires soon.');
    assert.equal(code, '123456');
  });

  it('returns null when no code is present', () => {
    assert.equal(extractOtp('No codes here'), null);
  });
});

describe('messagePlainText', () => {
  it('prefers Text over HTML', () => {
    const plain = messagePlainText({
      Text: 'plain body',
      HTML: '<p>html body</p>',
    });
    assert.equal(plain, 'plain body');
  });

  it('strips HTML when Text is missing', () => {
    const plain = messagePlainText({
      HTML: '<p>Hello <strong>world</strong></p>',
    });
    assert.equal(plain, 'Hello world');
  });
});

describe('createMailpitClient', () => {
  it('normalizes base URL trailing slashes', () => {
    const client = createMailpitClient({ baseUrl: 'http://127.0.0.1:8025/' });
    assert.equal(client.baseUrl, 'http://127.0.0.1:8025');
  });

  it('parses fixture message detail shape', () => {
    const detail = JSON.parse(readFileSync(join(fixtures, 'message-detail.json'), 'utf8'));
    assert.equal(extractOtp(messagePlainText(detail)), '123456');
  });

  it('parses fixture search response shape', () => {
    const search = JSON.parse(readFileSync(join(fixtures, 'search-response.json'), 'utf8'));
    assert.equal(search.messages?.[0]?.To?.[0]?.Address, 'user@example.test');
  });
});
