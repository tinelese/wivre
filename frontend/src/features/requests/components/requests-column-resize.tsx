import { useRef, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_REQUEST_COLUMN_WIDTH, clampRequestWidth, minimumRequestWidth } from './requests-layout';

interface ColumnResizeProps {
  id: string;
  label: string;
  width: number;
  active: boolean;
  preview: (width?: number) => void;
  commit: (width?: number) => void;
}

// Pointer capture keeps the drag active if the handle passes under another
// column. Preview locally, then write the final width once on release.
export function RequestColumnResize({ id, label, width, active, preview, commit }: ColumnResizeProps) {
  const { t } = useTranslation();
  const start = useRef<{ x: number; width: number; pointer: number } | null>(null);

  const targetWidth = (event: PointerEvent) => {
    const current = start.current;
    if (!current || current.pointer !== event.pointerId) return;
    return clampRequestWidth(id, current.width + event.clientX - current.x);
  };
  const stop = () => {
    start.current = null;
    preview();
  };

  return (
    <span
      role='separator'
      tabIndex={0}
      className='request-resize'
      data-testid={'request-resize-' + id}
      data-active={active}
      aria-orientation='vertical'
      aria-label={t('requests.layout.width', { field: label })}
      aria-valuemin={minimumRequestWidth(id)}
      aria-valuemax={Math.max(MAX_REQUEST_COLUMN_WIDTH, width)}
      aria-valuenow={width}
      aria-valuetext={width + ' px'}
      aria-keyshortcuts='ArrowLeft ArrowRight Home End Enter'
      title={t('requests.layout.resize')}
      onDoubleClick={() => commit()}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { x: event.clientX, width, pointer: event.pointerId };
      }}
      onPointerMove={(event) => {
        const next = targetWidth(event);
        if (next !== undefined) preview(next);
      }}
      onPointerUp={(event) => {
        const next = targetWidth(event);
        if (next === undefined) return;
        if (next !== start.current?.width) commit(next);
        stop();
      }}
      onPointerCancel={stop}
      onLostPointerCapture={() => { if (start.current) stop(); }}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === 'Escape' && start.current) {
          event.currentTarget.releasePointerCapture(start.current.pointer);
          stop();
          return;
        }
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter'].includes(event.key)) return;
        event.preventDefault();
        if (event.key === 'Enter') commit();
        else if (event.key === 'Home') commit(minimumRequestWidth(id));
        else if (event.key === 'End') commit(MAX_REQUEST_COLUMN_WIDTH);
        else commit(clampRequestWidth(id, width + (event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 32 : 8)));
      }}
    />
  );
}
