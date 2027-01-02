import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { Columns2, Maximize2, Minimize2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { instanceKey } from '@/lib/app-path';
import { useMediaMatch } from '@/hooks/use-mobile';
import { Button } from '@/components/ui/button';

const widthKey = 'request-inspector-width';

function initialWidth() {
  try {
    const saved = Number(localStorage.getItem(instanceKey(widthKey)));
    if (Number.isFinite(saved) && saved >= 520 && saved <= 10000) return saved;
  } catch {
    // Locked-down WebViews can still resize for this session.
  }
  return undefined;
}

export function useInspectorLayout() {
  const { t } = useTranslation();
  const canResize = useMediaMatch('(min-width: 48rem)');
  const canCompare = useMediaMatch('(min-width: 64rem)');
  const [width, setWidth] = useState(initialWidth);
  const [mode, setMode] = useState<'drawer' | 'full' | 'split'>('drawer');
  const split = mode === 'split' && canCompare;
  const full = (mode === 'full' && canResize) || split;
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; width: number; id: number } | undefined>(undefined);
  const clamp = (value: number) => Math.min(window.innerWidth, Math.max(520, Math.round(value)));

  function remember(next?: number) {
    setWidth(next);
    try {
      if (next == null) localStorage.removeItem(instanceKey(widthKey));
      else localStorage.setItem(instanceKey(widthKey), String(next));
    } catch {
      // Keep the in-memory value.
    }
  }

  function resize(event: PointerEvent<HTMLDivElement>, done = false) {
    if (drag.current?.id !== event.pointerId) return;
    const next = clamp(drag.current.width + drag.current.x - event.clientX);
    if (done) {
      stopDrag();
      remember(next);
    } else {
      // Keep pointer motion out of the render path for large conversations.
      root.current?.style.setProperty('--peek-drag-width', next + 'px');
    }
  }

  function stopDrag() {
    drag.current = undefined;
    root.current?.style.removeProperty('--peek-drag-width');
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.shiftKey ? 128 : 48;
    const current = root.current?.getBoundingClientRect().width ?? 0;
    if (event.key === 'ArrowLeft') remember(clamp(current + step));
    else if (event.key === 'ArrowRight') remember(clamp(current - step));
    else if (event.key === 'Home') remember(520);
    else if (event.key === 'End') remember(window.innerWidth);
    else if (event.key === 'Enter') remember();
    else return;
    event.preventDefault();
  }

  const sizeLabel = t(full ? 'requests.inspector.restore' : 'requests.inspector.expand');
  return {
    root,
    split,
    style: { '--peek-width': full || !canResize ? '100vw' : width ? width + 'px' : undefined } as CSSProperties,
    controls: (
      <>
        {canCompare && (
          <Button variant='ghost' size='icon' data-testid='request-inspector-split' aria-pressed={split}
            title={t('requests.inspector.compare')} aria-label={t('requests.inspector.compare')}
            onClick={() => setMode(split ? 'drawer' : 'split')}>
            <Columns2 aria-hidden />
          </Button>
        )}
        {canResize && (
          <Button variant='ghost' size='icon' data-testid='request-inspector-expand'
            aria-label={sizeLabel} title={sizeLabel} onClick={() => setMode(full ? 'drawer' : 'full')}>
            {full ? <Minimize2 aria-hidden /> : <Maximize2 aria-hidden />}
          </Button>
        )}
      </>
    ),
    handle: canResize && !full && (
      <div className='wivre-peek-resize' data-testid='request-inspector-resize' role='separator' tabIndex={0}
        aria-orientation='vertical' title={t('requests.inspector.resize')} aria-label={t('requests.inspector.resize')}
        aria-valuemin={520} aria-valuemax={window.innerWidth} aria-valuenow={clamp(width ?? Math.min(1120, Math.max(688, window.innerWidth * .66)))}
        onDoubleClick={() => remember()} onKeyDown={keyboard}
        onPointerDown={(event) => {
          if (event.button !== 0 || !event.isPrimary || !root.current) return;
          event.preventDefault();
          drag.current = { id: event.pointerId, x: event.clientX, width: root.current.getBoundingClientRect().width };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => resize(event)} onPointerUp={(event) => resize(event, true)}
        onPointerCancel={stopDrag} onLostPointerCapture={stopDrag} />
    ),
  };
}
