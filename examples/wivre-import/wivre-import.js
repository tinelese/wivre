// Load with a classic <script> for file:// demos, or import the named export
// from Node. All operations use the host's Web Crypto implementation.
(function () {
  'use strict';

  const FORMAT = 'wivre.channels';
  const MAX_FILE_BYTES = 5 * 1024 * 1024;
  const MAX_URL_BYTES = 24 * 1024;
  const APP_PREFIX = 'wivre://import#';
  const ROW_FIELDS = [
    'type', 'name', 'baseURL', 'supportedModels', 'defaultTestModel',
    'status', 'tags', 'orderingWeight', 'credentials',
  ];
  const CREDENTIAL_FIELDS = [
    'apiKey', 'apiKeys', 'oauth', 'azure', 'gcp', 'managementApiKey',
    'vertexApiKeys', 'vertexServiceAccounts',
  ];
  // These fields are visible in the destination preview. Follow Wivre's
  // public channel settings checks for both endpoints and workspace URLs.
  const PRIVATE_TEXT = /(?:\b(?:bearer|basic)\s+|(?:api[_-]?key|secret|password|token|authorization)\s*[:=]|(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AIza)[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/i;
  const PRIVATE_URL = /(?:^|[./_-])(?:api[_-]?key|key|password|secret|token|auth|authorization|bearer)(?:[./_-]|$)|[A-Za-z0-9]{32,}/i;

  // Errors must never echo a URL, payload, code or credential.
  function fail(code) {
    const error = new Error('Wivre import failed (' + code + ')');
    error.code = code;
    throw error;
  }

  function record(value, keys) {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      && Object.keys(value).every(key => keys.includes(key));
  }

  function base64url(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 16384) {
      binary += String.fromCharCode(...bytes.subarray(i, i + 16384));
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function address(value, workspace) {
    const problem = workspace ? 'workspace' : 'document';
    if (typeof value !== 'string' || !/^https?:\/\/(?:[a-z0-9._-]+|\[[a-f0-9:.]+\])(?::\d+)?(?:\/|$)/i.test(value)
        || /[\s\\%?#@{}$\p{Cc}]/u.test(value) || PRIVATE_TEXT.test(value) || PRIVATE_URL.test(value)
        || /(?:^|\/)\.{1,2}(?:\/|$)/.test(value)) fail(problem);
    let url;
    try {
      url = new URL(value);
    } catch {
      fail(problem);
    }
    if (!url.hostname || url.username || url.password || url.search || url.hash
        || !/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(url.pathname)) {
      fail(problem);
    }
    const local = url.hostname === 'localhost' || url.hostname === '[::1]' || /^127(?:\.\d+){3}$/.test(url.hostname);
    if (workspace && ((url.protocol !== 'https:' && !local) || /\/(v1|channels)\/?$/i.test(url.pathname))) fail(problem);
    return url.href.replace(/\/$/, '');
  }

  function publicText(value) {
    return typeof value === 'string' && value.length > 0 && value.length <= 510
      && value === value.trim() && [...value].length <= 255
      && !/[\p{Cc}\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ud800-\udfff<>]/u.test(value)
      && !PRIVATE_TEXT.test(value);
  }

  function unmasked(value) {
    return typeof value === 'string' && value.trim() !== '' && !/[*•]{4}/.test(value);
  }

  // Validate the same snapshot that will be encrypted, before the first await.
  // Provider-specific credential checks still belong to the receiving gateway.
  function serialize(input) {
    let text, data;
    try {
      text = JSON.stringify(input);
      if (typeof text !== 'string') fail('document');
      data = JSON.parse(text);
    } catch {
      fail('document');
    }
    if (!record(data, ['channels']) || !Array.isArray(data.channels)
        || !data.channels.length || data.channels.length > 1000) fail('document');
    const names = new Set();
    for (const row of data.channels) {
      if (!record(row, ROW_FIELDS) || !publicText(row.name) || !publicText(row.type)
          || !publicText(row.baseURL) || !['enabled', 'disabled', 'archived'].includes(row.status)
          || !Array.isArray(row.supportedModels) || !row.supportedModels.every(publicText)
          || !row.supportedModels.includes(row.defaultTestModel)
          || (row.tags !== undefined && (!Array.isArray(row.tags) || !row.tags.every(publicText)))
          || (row.orderingWeight !== undefined && (!Number.isInteger(row.orderingWeight)
            || row.orderingWeight < 0 || row.orderingWeight > 100))) fail('document');
      address(row.baseURL, false);
      const name = row.name.normalize('NFKC').toLowerCase();
      if (names.has(name)) fail('duplicate');
      names.add(name);
      const credentials = row.credentials === undefined ? {} : row.credentials;
      if (!record(credentials, CREDENTIAL_FIELDS)
          || (credentials.apiKey !== undefined && !unmasked(credentials.apiKey))
          || (credentials.managementApiKey !== undefined && !unmasked(credentials.managementApiKey))
          || (credentials.apiKeys !== undefined && (!Array.isArray(credentials.apiKeys) || !credentials.apiKeys.every(unmasked)))
          || (credentials.vertexApiKeys !== undefined && (!Array.isArray(credentials.vertexApiKeys)
            || !credentials.vertexApiKeys.every(item => unmasked(item?.apiKey))))
          || (credentials.oauth !== undefined && !unmasked(credentials.oauth?.access_token))) fail('document');
    }
    return text;
  }

  async function recipientKey(text, subtle) {
    if (typeof text !== 'string' || text.length > 4096 || !/^[A-Za-z0-9_-]+$/.test(text)) fail('publicKey');
    try {
      const bytes = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
      if (base64url(bytes) !== text) fail('publicKey');
      const key = await subtle.importKey('spki', bytes, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
      if (key.algorithm.modulusLength !== 3072) fail('publicKey');
      return key;
    } catch {
      fail('publicKey');
    }
  }

  function links(json, root) {
    // The envelope, prefixes and URL serialization are ASCII. Check before
    // allocating a second base64url copy of a multi-megabyte download.
    const size = Math.ceil(json.length * 4 / 3);
    if (size + APP_PREFIX.length > MAX_URL_BYTES) return { appURL: null, webURL: null };
    const payload = base64url(new TextEncoder().encode(json));
    const web = root ? root + '/channels#wivre-import=' + payload : null;
    return {
      appURL: APP_PREFIX + payload,
      webURL: web && web.length <= MAX_URL_BYTES ? web : null,
    };
  }

  /**
   * @param {{channels: object[]}} input Selected channels only.
   * @param {{publicKey?: string, workspace?: string} | string} [options]
   *   The recipient's base64url SPKI, or options with an optional console root.
   * @returns {Promise<{document: object, json: string, appURL: string|null,
   *   webURL: string|null, code?: string}>} Save only json. Send code separately.
   */
  async function generateWivreImport(input, options = {}) {
    if (typeof options === 'string') options = { publicKey: options };
    if (!record(options, ['publicKey', 'workspace'])) fail('options');
    const { publicKey, workspace } = options;
    const root = workspace === undefined ? null : address(workspace, true);
    const crypto = globalThis.crypto;
    if (!crypto?.subtle || globalThis.isSecureContext === false) fail('crypto');

    const encoder = new TextEncoder();
    const plain = encoder.encode(serialize(input));
    let raw;
    try {
      if (Math.ceil((plain.byteLength + 16) * 4 / 3) > MAX_FILE_BYTES) fail('size');
      // An invalid recipient must never silently turn into a code-based export.
      const recipient = publicKey === undefined ? null : await recipientKey(publicKey, crypto.subtle);
      const label = encoder.encode(FORMAT);
      raw = crypto.getRandomValues(new Uint8Array(32));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
      const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: label, tagLength: 128 }, key, plain);
      const document = { format: FORMAT, nonce: base64url(iv), sealed: base64url(new Uint8Array(encrypted)) };
      if (recipient) {
        const wrapped = await crypto.subtle.encrypt({ name: 'RSA-OAEP', label }, recipient, raw);
        document.wrappedKey = base64url(new Uint8Array(wrapped));
      }
      const json = JSON.stringify(document);
      if (json.length > MAX_FILE_BYTES) fail('size');
      const result = { document: Object.freeze(document), json, ...links(json, root) };
      // Keep the key out of Object.keys, spreads and accidental JSON.stringify.
      if (!recipient) Object.defineProperty(result, 'code', { value: base64url(raw), enumerable: false });
      return Object.freeze(result);
    } catch (error) {
      if (error?.code === 'publicKey' || error?.code === 'size') throw error;
      fail('crypto');
    } finally {
      raw?.fill(0);
      plain.fill(0);
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports.generateWivreImport = generateWivreImport;
  } else {
    globalThis.WivreImport = Object.freeze({ generateWivreImport });
  }
})();
