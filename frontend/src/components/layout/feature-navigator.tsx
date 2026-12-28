import { IconLayoutGrid, IconSearch } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useSearch } from '@/context/search-context';
import { cn } from '@/lib/utils';

export function FeatureNavigator({ mobile = false }: { mobile?: boolean }) {
  const { t } = useTranslation();
  const { open, setOpen } = useSearch();
  return (
    <button
      type='button'
      aria-haspopup='dialog'
      aria-expanded={open}
      aria-label={t(mobile ? 'wivre.more' : 'sidebar.allFeatures')}
      aria-keyshortcuts='Control+K Meta+K'
      title={t('wivre.navigation.search')}
      data-testid='feature-navigator'
      onClick={() => setOpen(true)}
      className={cn(
        'hover:bg-accent/60 focus-visible:ring-ring flex min-w-0 items-center rounded-2xl font-medium focus-visible:ring-2',
        mobile ? 'min-h-12 flex-col justify-center gap-0.5 text-[11px]' :
          'wivre-find h-10 shrink-0 gap-2 rounded-full border px-3 text-sm'
      )}
    >
      {mobile ? <IconLayoutGrid className='size-5' aria-hidden='true' /> : <IconSearch className='size-[1.15rem] shrink-0' aria-hidden='true' />}
      <span className={cn('truncate', mobile ? 'max-w-full px-0.5' : 'hidden lg:inline')}>
        {t(mobile ? 'wivre.more' : 'sidebar.allFeatures')}
      </span>
      {!mobile && <kbd aria-hidden='true' data-shortcut={/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'} />}
    </button>
  );
}
