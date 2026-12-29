/**
 * Security sanitization and encoding helpers for untrusted chain/API/route data.
 */

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;
const NUMERIC_ID_RE = /^\d+$/;

/**
 * Validate and normalize an external URL before using it in an anchor href.
 * Strictly allows only http: and https: URLs without embedded credentials
 * or control characters. Returns null for unsafe or malformed URLs
 * (e.g., javascript:, data:, vbscript:, protocol-relative //evil.com).
 *
 * @param {string} rawUrl
 * @returns {string|null}
 */
export function sanitizeExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return null;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) {
    return null;
  }
  // Reject protocol-relative URLs (//example.com) and relative paths without explicit scheme
  if (trimmed.indexOf('//') === 0 || !/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.username || parsed.password) {
      return null;
    }
    if (!parsed.hostname || parsed.hostname.indexOf('.') === -1) {
      return null;
    }
    return parsed.href;
  } catch (err) {
    return null;
  }
}

/**
 * Encode a value for safe interpolation as a single URL path segment.
 * Neutralizes path traversal dot-segments ('.', '..') that encodeURIComponent
 * leaves unencoded, as well as slashes, query delimiters, and fragments.
 *
 * @param {string|number} value
 * @returns {string}
 */
export function encodePathSegment(value) {
  if (value === null || value === undefined) {
    return '';
  }
  const trimmed = String(value).trim();
  if (!trimmed) {
    return '';
  }
  if (trimmed === '.') {
    return '%2E';
  }
  if (trimmed === '..') {
    return '%2E%2E';
  }
  return encodeURIComponent(trimmed);
}

/**
 * Validate a non-negative integer identifier (property ID, block height, page).
 * Returns the canonical digit string or null if invalid.
 *
 * @param {string|number} value
 * @returns {string|null}
 */
export function sanitizeNumericId(value) {
  if (value === null || value === undefined) {
    return null;
  }
  const trimmed = String(value).trim();
  if (!NUMERIC_ID_RE.test(trimmed)) {
    return null;
  }
  return trimmed;
}

/**
 * Safe own-property check to prevent prototype property lookup on untrusted keys.
 *
 * @param {object} obj
 * @param {string} key
 * @returns {boolean}
 */
export function hasOwn(obj, key) {
  return Boolean(obj && Object.prototype.hasOwnProperty.call(obj, key));
}
