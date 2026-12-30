import type { ReactNode } from 'react';
import { Boxes, Cable, Network, RotateCcw, Route } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const pages = [
  { key: 'connection', icon: Cable },
  { key: 'models', icon: Boxes },
  { key: 'routing', icon: Route },
  { key: 'runtime', icon: Network },
  { key: 'reliability', icon: RotateCcw },
] as const;

export type ChannelEditorPage = (typeof pages)[number]['key'];

export function ChannelEditorNavigation({
  page,
  count,
  onSelect,
}: {
  page: ChannelEditorPage;
  count: number;
  onSelect: (page: ChannelEditorPage) => void;
}) {
  const { t } = useTranslation();
  return (
    <div role='group' aria-label={t('channels.editor.sections')} className='wivre-editor-jump'>
      {pages.map(({ key, icon: Icon }) => (
        <button
          key={key}
          type='button'
          data-testid={'channel-jump-' + key}
          aria-controls={'channel-panel-' + key}
          aria-pressed={page === key}
          onClick={() => onSelect(key)}
        >
          <Icon aria-hidden />
          {t(`channels.editor.${key}`)}
          {key === 'models' && <small>{count}</small>}
        </button>
      ))}
    </div>
  );
}

// Leave the controls mounted when switching pages. Draft inputs, field arrays
// and in-progress account authorization all belong to the same channel form.
export function ChannelEditorSection({
  name,
  title,
  action,
  children,
}: {
  name: string;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const heading = 'channel-heading-' + name;
  return (
    <section data-editor-section={name} aria-labelledby={heading}>
      <div className='wivre-editor-section-header'>
        <h3 id={heading} tabIndex={-1}>{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
