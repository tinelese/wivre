import { useMemo, useState } from 'react';
import { Copy, Terminal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useRequestBodyActions } from '../utils/request-conversation-export';
import { nonStreamingCurl } from '../utils/request-conversation-file';
import './request-viewer.css';

interface CurlPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  curlCommand: string | null;
  title?: string;
}

const previewLimit = 16 * 1024;

export function CurlPreviewDialog({ open, onOpenChange, curlCommand, title }: CurlPreviewDialogProps) {
  const { t } = useTranslation();
  const { copyBody } = useRequestBodyActions();
  const [expanded, setExpanded] = useState(false);
  const nonStream = useMemo(() => open && curlCommand ? nonStreamingCurl(curlCommand) : null, [open, curlCommand]);
  const defaultTitle = curlCommand?.startsWith('npx wscat -c ') ? 'WebSocket · wscat' : t('requests.dialogs.curlPreview.title');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='wivre-peek-curl'
        data-native-titlebar={(window as Window & { __WIVRE_VIEW__?: boolean }).__WIVRE_VIEW__ || undefined}>
        <DialogHeader>
          <DialogTitle className='flex items-center gap-2 text-start leading-snug'>
            <Terminal className='size-5 shrink-0' aria-hidden />{title || defaultTitle}
          </DialogTitle>
          <DialogDescription className='text-start'>
            {t(curlCommand === null ? 'requests.dialogs.curlPreview.discardedMedia' : 'requests.dialogs.curlPreview.credentials')}
          </DialogDescription>
        </DialogHeader>
        {curlCommand !== null && (
          <>
            <div className='bg-muted/40 min-h-0 overflow-auto rounded-xl p-3' tabIndex={0}>
              <pre className='font-mono text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]'>
                {!expanded && curlCommand.length > previewLimit ? curlCommand.slice(0, previewLimit) + '…' : curlCommand}
              </pre>
              {curlCommand.length > previewLimit && (
                <button type='button' className='wivre-conversation-link' aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                  {expanded ? t('requests.conversation.collapse') :
                    t('requests.conversation.expandAllChars', { count: curlCommand.length })}
                </button>
              )}
            </div>
            <div className='flex flex-wrap justify-end gap-2'>
              {nonStream && (
                <Button variant='outline' onClick={() => void copyBody(nonStream)}>
                  {t('requests.dialogs.curlPreview.copyNonStream')}
                </Button>
              )}
              <Button onClick={() => void copyBody(curlCommand)}><Copy aria-hidden />{t('requests.actions.copy')}</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
