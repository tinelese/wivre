import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';

export function ResultNavigation({ index, count, step }: { index: number; count: number; step: (by: number) => void }) {
  const { t } = useTranslation();
  return (
    <div className='wivre-inspector-results' data-testid='request-search-results'>
      <span aria-live='polite'>{count ? index + 1 : 0} / {count}</span>
      <Button size='icon' variant='ghost' disabled={count < 2} onClick={() => step(-1)}
        aria-label={t('requests.inspector.previousMatch')} title={t('requests.inspector.previousMatch')}>
        <ChevronUp aria-hidden />
      </Button>
      <Button size='icon' variant='ghost' disabled={count < 2} onClick={() => step(1)}
        aria-label={t('requests.inspector.nextMatch')} title={t('requests.inspector.nextMatch')}>
        <ChevronDown aria-hidden />
      </Button>
    </div>
  );
}
