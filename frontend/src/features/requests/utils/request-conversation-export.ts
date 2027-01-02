import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { copyTextToClipboard } from '@/lib/clipboard';
import { saveRequestJson } from './request-conversation-file';

export { safeRequestHeaders } from './request-conversation-file';

export function useRequestBodyActions() {
  const { t } = useTranslation();
  const copyBody = useCallback(async (body: unknown) => {
    try {
      const text = typeof body === 'string' ? body : JSON.stringify(body, null, 2);
      if (text === undefined) throw new Error('Missing request log data');
      await copyTextToClipboard(text);
      toast.success(t('requests.actions.copied'));
    } catch {
      toast.error(t('common.errors.copyFailed'));
    }
  }, [t]);

  const downloadBody = useCallback(async (body: unknown, filename: string) => {
    try {
      const result = await saveRequestJson(body, filename);
      if (result === 'cancelled') return;
      if (result === 'saved') toast.success(t('requests.export.saved'));
      else if (result === 'requested') toast.info(t('requests.export.requested'));
      else if (result === 'unavailable') toast.error(t('requests.export.unavailable'));
      else if (result === 'tooLarge') toast.error(t('requests.export.tooLarge'));
      else toast.error(t('requests.export.failed'));
    } catch {
      toast.error(t('requests.export.failed'));
    }
  }, [t]);

  return { copyBody, downloadBody };
}
