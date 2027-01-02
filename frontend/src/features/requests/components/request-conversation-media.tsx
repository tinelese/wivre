import { useState } from 'react';
import { File, Image, Music, Video } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ConversationAttachment } from '../utils/request-conversation';

const icons = { image: Image, audio: Music, video: Video, file: File };

export function ConversationMedia({ media }: { media: ConversationAttachment }) {
  const { t, i18n } = useTranslation();
  const [source, setSource] = useState<string>();
  const [failed, setFailed] = useState(false);
  const Icon = icons[media.kind];
  const label = media.label || t('requests.conversation.attachment');
  const size = media.bytes != null && (media.bytes < 1024 ? media.bytes + ' B' :
    (media.bytes / 1024).toLocaleString(i18n.language, { maximumFractionDigits: 1 }) + ' KiB');
  const name = (
    <>
      <Icon aria-hidden />
      <span>{label}</span>
      {media.discarded ? <span>{t('common.media.base64Discarded')}</span> : size && <small>{size}</small>}
    </>
  );
  if (!media.localSource) return <span className='wivre-conversation-attachment'>{name}</span>;

  function onError() {
    setFailed(true);
    setSource(undefined);
  }

  return (
    <div className='wivre-inspector-media'>
      <button type='button' className='wivre-conversation-attachment' aria-expanded={!!source}
        onClick={() => { setFailed(false); setSource(source ? undefined : media.localSource?.()); }}>
        {name}<strong>{t(source ? 'requests.conversation.collapse' : 'requests.actions.preview')}</strong>
      </button>
      {source && media.kind === 'image' && <img alt={label} src={source} decoding='async' onError={onError} />}
      {source && media.kind === 'audio' && <audio src={source} controls preload='metadata' onError={onError} />}
      {source && media.kind === 'video' && <video src={source} controls preload='metadata' playsInline onError={onError} />}
      {failed && <span role='status' className='text-muted-foreground text-sm'>{t('common.errors.loadFailed')}</span>}
    </div>
  );
}
