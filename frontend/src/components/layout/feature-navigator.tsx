import { IconLayoutGrid } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useSearch } from '@/context/search-context';
import { useSidebar } from '@/components/ui/sidebar';
import { cn } from '@/lib/utils';

export function FeatureNavigator({ mobile = false, rail = false }: { mobile?: boolean; rail?: boolean }) {
  const { t } = useTranslation();
  const { open, setOpen } = useSearch();
  const { isMobile, setOpenMobile } = useSidebar();
  const showTools = () => {
    if (rail && isMobile) {
      setOpenMobile(false);
      requestAnimationFrame(() => setOpen(true));
    } else {
      setOpen(true);
    }
  };
  return (
    <button
      type='button'
      aria-haspopup='dialog'
      aria-expanded={open}
      aria-label={rail && !isMobile ? t('sidebar.allFeatures') + ' ⌘ / Ctrl K' : t('sidebar.allFeatures')}
      aria-keyshortcuts='Control+K Meta+K'
      title={t('sidebar.allFeatures')}
      onClick={showTools}
      className={cn(
        'hover:bg-accent/60 focus-visible:ring-ring flex min-w-0 items-center rounded-2xl font-medium focus-visible:ring-2',
        mobile ? 'min-h-12 flex-col justify-center gap-0.5 text-[11px]' :
          rail ? 'w-full gap-2.5 rounded-xl px-2 py-2 text-sm group-data-[collapsible=icon]:justify-center' :
          'h-9 shrink-0 justify-center gap-2 rounded-full px-2 text-sm'
      )}
    >
      <IconLayoutGrid className='size-[1.15rem] shrink-0' aria-hidden='true' />
      <span className={cn('truncate', mobile ? 'max-w-full px-0.5' : rail ? 'group-data-[collapsible=icon]:hidden' : 'hidden xl:inline')}>
        {t('sidebar.allFeatures')}
      </span>
      {rail && !isMobile && <kbd aria-hidden='true' className='text-muted-foreground ml-auto text-xs group-data-[collapsible=icon]:hidden'>⌘ / Ctrl K</kbd>}
    </button>
  );
}
