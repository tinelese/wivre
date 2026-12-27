import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { IconSearch } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { SidebarData } from './types';

type Props = {
  sidebarData: SidebarData;
  mobile?: boolean;
  triggerClassName?: string;
};

export function FeatureNavigator({ sidebarData, mobile = false, triggerClassName }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  return (
    <>
      <Button
        type='button'
        variant='ghost'
        size={mobile ? 'default' : 'icon'}
        aria-label={t('sidebar.openNavigator')}
        aria-keyshortcuts='Control+K Meta+K'
        title={mobile ? undefined : t('sidebar.openNavigator')}
        onClick={() => setOpen(true)}
        className={cn(
          mobile
            ? 'flex h-auto min-h-12 flex-col gap-0.5 rounded-2xl px-1 text-[11px] text-muted-foreground'
            : 'size-9 shrink-0 rounded-full text-muted-foreground hover:text-foreground',
          triggerClassName
        )}
      >
        <IconSearch className='size-5' aria-hidden='true' />
        {mobile && <span className='max-w-full truncate px-0.5'>{t('sidebar.allFeatures')}</span>}
        {!mobile && <span className='sr-only'>{t('sidebar.openNavigator')}</span>}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className='w-[calc(100%-1rem)] max-w-2xl overflow-hidden p-0' showCloseButton>
          <DialogHeader className='sr-only'>
            <DialogTitle>{t('sidebar.openNavigator')}</DialogTitle>
            <DialogDescription>{t('sidebar.featureSearch')}</DialogDescription>
          </DialogHeader>
          <Command className='bg-popover text-popover-foreground flex max-h-[84svh] w-full flex-col overflow-hidden rounded-2xl'>
            <CommandInput placeholder={t('sidebar.featureSearch')} autoFocus />
            <CommandList className='max-h-[min(68svh,38rem)] px-2 pb-2'>
              <CommandEmpty>{t('sidebar.featureNoResults')}</CommandEmpty>
              {sidebarData.modules.map((module) =>
                module.groups.map((group, groupIndex) => {
                  const items = group.items.filter((item) => 'url' in item && item.url && !item.isDisabled);
                  if (items.length === 0) return null;
                  return (
                    <CommandGroup
                      key={module.id + '-' + (group.id ?? String(groupIndex))}
                      heading={group.title ? module.title + ' · ' + group.title : module.title}
                    >
                      {items.map((item, itemIndex) => {
                        if (!('url' in item) || !item.url) return null;
                        const ItemIcon = item.icon;
                        const value = [module.title, group.title, item.title, String(item.url)].join(' ');
                        return (
                          <CommandItem
                            key={String(item.url) + '-' + itemIndex}
                            value={value}
                            onSelect={() => {
                              void navigate({ to: item.url as never, params: item.params as never } as never);
                              setOpen(false);
                            }}
                            className='min-h-11 rounded-xl'
                          >
                            {ItemIcon && <ItemIcon className='size-4' aria-hidden='true' />}
                            <span className='min-w-0 truncate'>{item.title}</span>
                          </CommandItem>
                        );
                      })}
                    </CommandGroup>
                  );
                })
              )}
            </CommandList>
            <div className='text-muted-foreground border-t px-4 py-2 text-xs'>
              <span>{t('sidebar.navigatorShortcut')}</span>
            </div>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}
