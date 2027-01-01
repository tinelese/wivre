export const MAX_CHANNELS = 1000;
export const MAX_BYTES = 5 * 1024 * 1024;

// Query only the fields needed for the local preview. Never request entire
// settings objects, credentials, notes, error messages or request metadata.
const QUERY = `query WivreChannelExport($first: Int!, $after: Cursor) {
  channels(first: $first, after: $after) {
    totalCount
    edges {
      node {
        type
        name
        baseURL
        supportedModels
        defaultTestModel
        status
        tags
        orderingWeight
      }
    }
    pageInfo { hasNextPage endCursor }
  }
}`;

const unsafeText = /[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ud800-\udfff<>]/u;
const sensitiveText = /(?:\b(?:bearer|basic)\s+|(?:api[_-]?key|secret|password|token|authorization)\s*[:=]|(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AIza)[A-Za-z0-9_-]{8,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/i;
const sensitiveAddress = /(?:^|[./_-])(?:api[_-]?key|key|password|secret|token|auth|authorization|bearer)(?:[./_-]|$)|[A-Za-z0-9]{32,}/i;

function field(value) {
  if (typeof value !== "string" || unsafeText.test(value) || sensitiveText.test(value)) return null;
  const clean = value.trim();
  return clean && clean.length <= 510 && [...clean].length <= 255 ? clean : null;
}

function values(items) {
  if (!Array.isArray(items)) return null;
  const clean = items.map(field);
  return clean.includes(null) ? null : [...new Set(clean)];
}

function address(value, type) {
  const raw = field(value);
  if (!raw || /[\s\\%?#@{}$]/u.test(raw) || sensitiveAddress.test(raw)) return null;
  // Inspect the original path before URL parsing can normalize dot segments.
  const parts = /^https?:\/\/([^/]+)(\/.*)?$/i.exec(raw);
  if (!parts || !/^(?:[a-z0-9._-]+|\[[a-f0-9:.]+\])(?::\d+)?$/i.test(parts[1])) return null;
  const path = parts[2] || "/";
  if (!/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(path) ||
      path.split("/").some((segment) => segment === "." || segment === "..")) return null;
  try {
    const url = new URL(raw);
    if (!url.hostname || url.username || url.password || url.search || url.hash) return null;
    if (["commandcode", "commandcode_anthropic"].includes(type) && url.protocol !== "https:") return null;
    if (type === "xai_subscription" && raw !== "https://cli-chat-proxy.grok.com/v1") return null;
    return raw;
  } catch {
    return null;
  }
}

// Return a new allowlisted object. Invalid values never reach the preview,
// error text, output file or another channel's settings.
export function inspectChannel(node) {
  const name = field(node?.name);
  const type = field(node?.type);
  if (!name || !type || !/^[a-z][a-z0-9_]*$/.test(type)) return { reason: "identity" };
  const baseURL = address(node.baseURL, type);
  if (!baseURL) return { name, reason: "address" };
  const supportedModels = values(node.supportedModels);
  if (!supportedModels?.length) return { name, reason: "models" };
  const tags = values(node.tags ?? []);
  const { status, orderingWeight } = node;
  if (!tags || !["enabled", "disabled", "archived"].includes(status) ||
      !Number.isInteger(orderingWeight) || orderingWeight < 0 || orderingWeight > 100) {
    return { name, reason: "metadata" };
  }
  const preferred = field(node.defaultTestModel);
  const defaultTestModel = supportedModels.includes(preferred) ? preferred : supportedModels[0];
  return { channel: { type, name, baseURL, supportedModels, defaultTestModel, status, tags, orderingWeight } };
}

export async function readBatch(bridge, previous = null, progress = () => {}) {
  const offset = previous?.offset ?? 0;
  let after = previous?.after ?? null;
  let total = previous?.total;
  const seen = new Set([after]);
  const rows = [];

  for (;;) {
    const first = Math.min(50, MAX_CHANNELS - rows.length);
    const result = await bridge.graphql(QUERY, { first, after });
    const page = result?.data?.channels;
    if (result?.errors?.length || !Array.isArray(page?.edges) || page.edges.length > first ||
        !Number.isSafeInteger(page.totalCount) || page.totalCount < 0 ||
        typeof page.pageInfo?.hasNextPage !== "boolean") throw new Error("read");

    total ??= page.totalCount;
    if (page.totalCount !== total || page.edges.some((edge) => !edge?.node)) throw new Error("changed");
    for (const edge of page.edges) rows.push(inspectChannel(edge.node));

    const count = offset + rows.length;
    const { hasNextPage, endCursor } = page.pageInfo;
    if (count > total || hasNextPage !== (count < total)) throw new Error("changed");
    progress(count, total);
    if (!hasNextPage) return { rows, offset, total, next: null };
    if (!page.edges.length || typeof endCursor !== "string" || !endCursor || seen.has(endCursor)) {
      throw new Error("cursor");
    }
    if (rows.length === MAX_CHANNELS) return { rows, offset, total, next: { after: endCursor, offset: count, total } };
    seen.add(endCursor);
    after = endCursor;
  }
}

export function duplicateNames(channels) {
  return new Set(channels.map(({ name }) => name.normalize("NFKC").toLowerCase())).size !== channels.length;
}

export function channelFile(selected) {
  if (!selected.length || selected.length > MAX_CHANNELS) throw new RangeError("count");
  const channels = selected.map((row) => {
    // Project a second time at the serialization boundary, even if a caller
    // passed a host object instead of the result of inspectChannel.
    const { channel } = inspectChannel(row);
    if (!channel) throw new Error("invalid");
    return channel;
  });
  if (duplicateNames(channels)) throw new Error("duplicate");
  const file = new Blob([JSON.stringify({ format: "wivre.channels", version: 1, channels })], {
    type: "application/json;charset=utf-8",
  });
  if (file.size > MAX_BYTES) throw new RangeError("size");
  return file;
}

// A credential-bearing transfer starts only from an owner-selected native
// backup. The page bridge never requests a credential, even for an owner.
// Project keys, settings, logs, overrides and account configuration never
// enter a transfer. Keep the channel backup's credential object opaque.
const object = value => value && typeof value === "object" && !Array.isArray(value);
export const MAX_BACKUP_BYTES = 32 * 1024 * 1024;

export function backupBatch(data, offset = 0) {
  if (!object(data) || !/^1\.[0-4]$/.test(data.version) || typeof data.timestamp !== "string" ||
      !Number.isFinite(Date.parse(data.timestamp)) || !Array.isArray(data.channels) || !data.channels.length ||
      Object.keys(data).some(key => !["channels", "timestamp", "version"].includes(key) &&
        data[key] != null && !(Array.isArray(data[key]) && data[key].length === 0))) {
    throw new Error("channel backup required");
  }
  const rows = data.channels.slice(offset, offset + MAX_CHANNELS).map(record => {
    if (!object(record) || !object(record.credentials)) return { reason: "backupRow" };
    const result = inspectChannel({
      name: record.name, type: record.type, status: record.status, baseURL: record.base_url,
      tags: record.tags, supportedModels: record.supported_models, defaultTestModel: record.default_test_model,
      orderingWeight: record.ordering_weight ?? 0,
    });
    if (result.reason) return result;
    // Never place the original payload on the public preview object.
    return { ...result, backup: record.credentials };
  });
  const total = data.channels.length;
  return { rows, total, offset, next: offset + rows.length < total ? offset + rows.length : null };
}

function base64url(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

// Each selection gets a new random 256-bit code, kept out of the file.
// Wivre opens this package only in its native, authenticated restore path.
export async function sealBackup(selection) {
  if (!selection.length || selection.length > MAX_CHANNELS || selection.some(row => !object(row.backup))) {
    throw new Error("invalid selection");
  }
  const channels = selection.map(({channel, backup}) => {
    const checked = inspectChannel(channel);
    if (!checked.channel) throw new Error("invalid preview");
    return { ...checked.channel, credentials: backup };
  });
  if (duplicateNames(channels)) throw new Error("duplicate");
  const encoder = new TextEncoder();
  const bytes = encoder.encode(JSON.stringify({ channels }));
  const code = crypto.getRandomValues(new Uint8Array(32));
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  try {
    if (bytes.length > MAX_BYTES) throw new RangeError("size");
    const key = await crypto.subtle.importKey("raw", code, "AES-GCM", false, ["encrypt"]);
    const ciphertext = await crypto.subtle.encrypt({
      name: "AES-GCM", iv: nonce, additionalData: encoder.encode("wivre.channels:2"), tagLength: 128,
    }, key, bytes);
    const file = new Blob([JSON.stringify({
      format: "wivre.channels", version: 2,
      nonce: base64url(nonce), sealed: base64url(new Uint8Array(ciphertext)),
    })], { type: "application/json;charset=utf-8" });
    if (file.size > MAX_BYTES) throw new RangeError("size");
    return { file, code: base64url(code) };
  } finally {
    bytes.fill(0);
    code.fill(0);
  }
}
