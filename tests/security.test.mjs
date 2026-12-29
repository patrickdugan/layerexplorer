import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import {
  sanitizeExternalUrl,
  encodePathSegment,
  sanitizeNumericId,
  hasOwn,
} from '../app/utils/security.js';

const require = createRequire(import.meta.url);
const securityHeaders = require('../server/middlewares/securityHeaders.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

test('sanitizeExternalUrl accepts valid http/https URLs', () => {
  assert.equal(sanitizeExternalUrl('https://tradelayer.org'), 'https://tradelayer.org/');
  assert.equal(
    sanitizeExternalUrl('  http://example.com/path?a=1#top  '),
    'http://example.com/path?a=1#top',
  );
  assert.equal(
    sanitizeExternalUrl('HTTPS://sub.domain.org/asset'),
    'https://sub.domain.org/asset',
  );
});

test('sanitizeExternalUrl rejects XSS schemes, credentials, protocol-relative, and control chars', () => {
  const unsafe = [
    'javascript:alert(document.domain)',
    '  JaVaScRiPt:alert(1.1)',
    'data:text/html,<script>alert(1.1)</script>',
    'vbscript:msgbox(1.1)',
    'file:///etc/passwd',
    '//evil.com/phish',
    'https://trusted.com@evil.com/login',
    'https://user:pass@example.com/',
    'https://example.com/\r\nInjected: header',
    'https://localhost/admin',
    'example.com',
    '',
    null,
    undefined,
    12345,
  ];
  for (const input of unsafe) {
    assert.equal(sanitizeExternalUrl(input), null, `expected null for ${String(input)}`);
  }
});

test('encodePathSegment neutralizes path traversal and URI delimiters', () => {
  assert.equal(encodePathSegment('..'), '%2E%2E');
  assert.equal(encodePathSegment('.'), '%2E');
  assert.equal(encodePathSegment('../admin?x=1#y'), '..%2Fadmin%3Fx%3D1%23y');
  assert.equal(encodePathSegment('  1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa  '), '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa');
  assert.equal(encodePathSegment(null), '');
  assert.equal(encodePathSegment(undefined), '');
  assert.equal(encodePathSegment('   '), '');
});

test('sanitizeNumericId accepts only non-negative integer strings', () => {
  assert.equal(sanitizeNumericId(0), '0');
  assert.equal(sanitizeNumericId('42'), '42');
  assert.equal(sanitizeNumericId(' 2147483651 '), '2147483651');
  assert.equal(sanitizeNumericId('../secret'), null);
  assert.equal(sanitizeNumericId('12/34'), null);
  assert.equal(sanitizeNumericId('-5'), null);
  assert.equal(sanitizeNumericId('3.14'), null);
  assert.equal(sanitizeNumericId('12abc'), null);
  assert.equal(sanitizeNumericId(null), null);
});

test('hasOwn rejects inherited prototype keys', () => {
  const obj = { addr1: { final_balance: 100 } };
  assert.equal(hasOwn(obj, 'addr1'), true);
  assert.equal(hasOwn(obj, 'constructor'), false);
  assert.equal(hasOwn(obj, '__proto__'), false);
  assert.equal(hasOwn(obj, 'toString'), false);
  assert.equal(hasOwn(null, 'addr1'), false);
});

test('securityHeaders middleware sets defensive headers and calls next', () => {
  const headers = {};
  let nextCalled = false;
  const res = {
    setHeader(name, value) {
      headers[name] = value;
    },
  };
  securityHeaders({}, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(headers['X-Content-Type-Options'], 'nosniff');
  assert.equal(headers['X-Frame-Options'], 'DENY');
  assert.equal(headers['Referrer-Policy'], 'strict-origin-when-cross-origin');
  assert.ok(headers['Permissions-Policy']);
});

test('regression: no dangerouslySetInnerHTML, debug alert, or unsafe target=_blank in app/', () => {
  const targets = [
    'app/components/AssetInfo/index.jsx',
    'app/components/AssetToken/index.js',
    'app/components/IssuerConfirmation/index.js',
    'app/components/CrowdsaleInfo/index.jsx',
    'app/components/TransactionInfo/index.jsx',
    'app/components/ExplorerLink/index.jsx',
    'app/containers/Search/index.jsx',
    'app/index.html',
    'app/containers/App/index.jsx',
  ];
  for (const rel of targets) {
    const content = fs.readFileSync(path.join(repoRoot, rel), 'utf8');
    assert.equal(
      content.includes('dangerouslySetInnerHTML'),
      false,
      `${rel} must not use dangerouslySetInnerHTML`,
    );
    assert.equal(
      content.includes('alert(this.query)'),
      false,
      `${rel} must not invoke debug alert() on URL params`,
    );
    assert.equal(
      content.includes('content="always"'),
      false,
      `${rel} must not use referrer policy "always"`,
    );
    if (content.includes('target="_blank"')) {
      assert.equal(
        content.includes('noopener') && content.includes('noreferrer'),
        true,
        `${rel} target="_blank" links must include rel="noopener noreferrer"`,
      );
    }
  }
});
