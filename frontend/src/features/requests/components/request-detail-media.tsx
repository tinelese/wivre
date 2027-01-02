import { useEffect, useRef, useState } from 'react';
import { Download, LoaderCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { appPath } from '@/lib/app-path';
import { ensureFreshAccessToken } from '@/lib/auth-session';
import { extractNumberID } from '@/lib/utils';
import type { Request } from '../data';
import { getVideoLastFrameURL } from '../utils/video-display';

type StoredFile = { url: string; filename: string };

async function loadFile(id: string, projectId: string, audio: boolean, signal: AbortSignal): Promise<StoredFile> {
  const token = await ensureFreshAccessToken();
  if (!token) throw new Error('session');
  const response = await fetch(appPath(`/admin/requests/${encodeURIComponent(id)}/content`), {
    headers: { Authorization: `Bearer ${token}`, 'X-Project-ID': projectId },
    signal,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const name = disposition.match(/filename="?([^";]+)"?/i)?.[1]?.split(/[\\/]/).at(-1);
  const filename = name || (audio ? `audio-${id}.mp3` : `video-${id}.mp4`);
  const blob = await response.blob();
  signal.throwIfAborted();
  return { url: URL.createObjectURL(blob), filename };
}

// Mounted only after the response disclosure opens. Audio playback and download
// share one object URL. A video is fetched only on an explicit download.
export function RequestDetailMedia({ request, projectId }: { request: Request; projectId?: string | null }) {
  const { t } = useTranslation();
  const id = extractNumberID(request.id);
  const audio = request.format === 'openai/audio_speech';
  const stored = !!(request.contentSaved && request.contentStorageKey);
  const owner = projectId ?? request.projectID;
  const [file, setFile] = useState<StoredFile>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const downloadController = useRef<AbortController | null>(null);
  const frame = audio ? undefined : getVideoLastFrameURL(request.responseBody);

  useEffect(() => {
    const controller = new AbortController();
    let current: StoredFile | undefined;
    if (audio && stored && owner && id) {
      setBusy(true);
      setFailed(false);
      void loadFile(id, owner, true, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) {
            URL.revokeObjectURL(result.url);
            return;
          }
          current = result;
          setFile(result);
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailed(true);
        })
        .finally(() => {
          if (!controller.signal.aborted) setBusy(false);
        });
    }
    return () => {
      controller.abort();
      downloadController.current?.abort();
      if (current) URL.revokeObjectURL(current.url);
    };
  }, [audio, id, owner, stored]);

  const action = t(audio ? 'requests.actions.downloadAudio' : 'requests.actions.downloadVideo');
  const download = async () => {
    if (!owner || !id || busy) return;
    const controller = new AbortController();
    downloadController.current = controller;
    setBusy(true);
    try {
      const result = file ?? (await loadFile(id, owner, audio, controller.signal));
      try {
        if (controller.signal.aborted) return;
        const link = document.createElement('a');
        link.href = result.url;
        link.download = result.filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        toast.success(t('requests.actions.download'));
      } finally {
        if (!file) window.setTimeout(() => URL.revokeObjectURL(result.url), 1000);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        toast.error(error instanceof Error && error.message === 'session'
          ? t('common.errors.sessionExpiredSignIn')
          : t('common.errors.operationFailed', { operation: action }));
      }
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return (
    <div className='wivre-detail-media'>
      {frame && (
        <img src={frame} alt={t('requests.detail.videoLastFrame')} referrerPolicy='no-referrer'
          className='max-h-[55dvh] rounded-lg object-contain' data-testid='video-last-frame' />
      )}
      {audio && file && <audio controls src={file.url} className='w-full max-w-xl'>{t('requests.detail.audioNotSupported')}</audio>}
      {audio && !stored && <p>{t('requests.detail.audioNotStored')}</p>}
      {failed && <p role='alert'>{t('requests.detail.audioLoadFailed')}</p>}
      {stored && (!owner || !id) && <p role='alert'>{t('common.errors.loadFailed')}</p>}
      {stored && owner && id && (
        <Button variant='outline' onClick={() => void download()} disabled={busy}>
          {busy ? <LoaderCircle className='animate-spin' aria-hidden /> : <Download aria-hidden />}
          {action}
        </Button>
      )}
    </div>
  );
}
