import { z } from 'zod';
import { isAndroidWebView } from '../../../lib/browser-renderer.ts';
import { saveAndroidBackup } from '../../../lib/save-backup.ts';
import { channelStatusSchema } from './schema.ts';

export const channelTransferMaxBytes = 5 * 1024 * 1024;
export const channelTransferMaxRows = 1000;
export const transferCode = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const envelopeOverhead = JSON.stringify({ format: 'wivre.channels', nonce: '', sealed: '' }).length + 16;
const encryptedFile = z.object({
  format: z.literal('wivre.channels'),
  nonce: z.string().regex(/^[A-Za-z0-9_-]{16}$/),
  sealed: z.string().min(22).max(channelTransferMaxBytes - envelopeOverhead).regex(/^[A-Za-z0-9_-]+$/),
}).strict();

// Codes and recipient keys are mutually exclusive. Old, code-protected
// documents keep their version field on the way to the gateway.
export const channelEnvelope = encryptedFile.extend({
  version: z.literal(2).optional(),
  wrappedKey: z.string().regex(/^[A-Za-z0-9_-]{512}$/).optional(),
}).refine(file => file.version === undefined || file.wrappedKey === undefined);
export type ChannelEnvelope = z.infer<typeof channelEnvelope>;

export const transferPreview = z.object({
  revision: z.string().length(64),
  created: z.number().int().nonnegative(),
  rows: z.array(z.object({
    name: z.string(), type: z.string(), baseURL: z.string(), status: channelStatusSchema,
    keyCount: z.number().int().nonnegative(), hasOAuth: z.boolean(), hasServiceAccount: z.boolean(),
    supportedModels: z.array(z.string()), defaultTestModel: z.string(),
    tags: z.array(z.string()), orderingWeight: z.number(),
  }).strict()).min(1).max(channelTransferMaxRows),
}).strict();
export type TransferPreview = z.infer<typeof transferPreview>;

export const transferRecipient = z.object({
  publicKey: z.string().min(1).max(4096).regex(/^[A-Za-z0-9_-]+$/),
}).strict();

export const transferExport = z.object({
  document: encryptedFile,
  code: transferCode,
  count: z.number().int().min(1).max(channelTransferMaxRows),
}).strict();
export type TransferExport = z.infer<typeof transferExport>;

// Validate the exact wire shape again at the file boundary. In particular,
// never serialize the enclosing response, which also contains the code.
export function encryptedChannelJSON(file: TransferExport['document']) {
  return JSON.stringify(encryptedFile.parse(file));
}

export async function saveChannelTransfer(file: TransferExport['document']) {
  const text = encryptedChannelJSON(file);
  if (isAndroidWebView(navigator.userAgent)) {
    const port = (window as Window & { WivreChannelTransfer?: Parameters<typeof saveAndroidBackup>[0] }).WivreChannelTransfer;
    if (!port?.postMessage) return 'unavailable' as const;
    return saveAndroidBackup(port, text);
  }

  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = 'wivre-channels-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
    document.body.appendChild(link);
    link.click();
    return 'requested' as const;
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}
