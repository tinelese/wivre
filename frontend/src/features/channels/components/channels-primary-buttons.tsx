import { useIsMobile } from '@/hooks/use-mobile';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { IconDots, IconPlus, IconUpload, IconArrowsSort, IconSettings, IconScale, IconTemplate } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { PermissionGuard } from '@/components/permission-guard';
import { useState, type Ref } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from '@/components/ui/dialog';
import { useChannels } from '../context/channels-context';

interface ChannelsPrimaryButtonsProps {
  toolsRef: Ref<HTMLButtonElement>;
  onOpenRouting: () => void;
}

export function ChannelsPrimaryButtons({ toolsRef, onOpenRouting }: ChannelsPrimaryButtonsProps) {
  const { t } = useTranslation();
  const { setOpen, setupVisible } = useChannels();
  const [tools, setTools] = useState(false);

  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <div className='flex w-full min-w-0 gap-2' data-testid='channel-actions'>
        <PermissionGuard requiredSystemScope='write_channels'>
          {setupVisible ? (
            <Button className='h-auto min-h-11 min-w-0 flex-1 whitespace-normal' variant='outline'
              onClick={() => setOpen('bulkImport')} data-testid='channel-setup-import'>
              <IconUpload size={18} aria-hidden /> <span className='min-w-0 break-words'>{t('channels.importChannels')}</span>
            </Button>
          ) : (
            <Button className='h-11 min-w-0 flex-1' onClick={() => setOpen('add')} data-testid='add-channel-button'>
              <IconPlus size={18} aria-hidden /> {t('channels.addChannel')}
            </Button>
          )}
        </PermissionGuard>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button ref={toolsRef} variant='outline' className='h-11 px-4' data-testid='channel-more'>
              <IconDots size={18} /> {t('wivre.more')}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align='end' className='max-w-[calc(100vw-2rem)] [&_[role=menuitem]]:min-h-11'>
            <PermissionGuard requiredSystemScope='write_channels'>
              <>
                {!setupVisible && (
                  <DropdownMenuItem onSelect={() => setOpen('bulkImport')}>
                    <IconUpload /> {t('channels.importChannels')}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => setOpen('bulkOrdering')}>
                  <IconArrowsSort /> {t('channels.orderChannels')}
                </DropdownMenuItem>
              </>
            </PermissionGuard>
            <DropdownMenuItem onSelect={() => setOpen('templates')} data-testid='manage-templates-button'>
              <IconTemplate /> {t('channels.templates.manager.button')}
            </DropdownMenuItem>
            <PermissionGuard requiredSystemScope='read_settings'>
              <>
                <DropdownMenuItem onSelect={() => setOpen('channelSettings')}>
                  <IconSettings /> {t('channels.actions.settings')}
                </DropdownMenuItem>
                <DropdownMenuItem data-testid='channel-routing-button' onSelect={onOpenRouting}>
                  <IconScale /> {t('channels.loadBalancingStrategy')}
                </DropdownMenuItem>
              </>
            </PermissionGuard>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  }

  return (
    <div className='wivre-channel-actions' data-testid='channel-actions'>
      <Dialog open={tools} onOpenChange={setTools}>
        <DialogTrigger asChild>
          <Button ref={toolsRef} variant='outline' data-testid='channel-tools'>
            <IconSettings aria-hidden='true' /> {t('channels.tools.title')}
          </Button>
        </DialogTrigger>
        <DialogContent className='sm:max-w-xl'>
          <DialogHeader>
            <DialogTitle>{t('channels.tools.title')}</DialogTitle>
            <DialogDescription>{t('channels.tools.description')}</DialogDescription>
          </DialogHeader>
          <div className='wivre-tool-grid'>
            <Button variant='outline' onClick={() => { setTools(false); setOpen('templates'); }} data-testid='manage-templates-button'>
              <IconTemplate /> {t('channels.templates.manager.button')}
            </Button>
            <PermissionGuard requiredSystemScope='write_channels'>
              <Button variant='outline' onClick={() => { setTools(false); setOpen('bulkOrdering'); }}>
                <IconArrowsSort /> {t('channels.orderChannels')}
              </Button>
            </PermissionGuard>
            <PermissionGuard requiredSystemScope='read_settings'>
              <>
                <Button variant='outline' onClick={() => { setTools(false); setOpen('channelSettings'); }}>
                  <IconSettings /> {t('channels.actions.settings')}
                </Button>
                <Button variant='outline' data-testid='channel-routing-button' onClick={() => { setTools(false); onOpenRouting(); }}>
                  <IconScale /> {t('channels.loadBalancingStrategy')}
                </Button>
              </>
            </PermissionGuard>
          </div>
        </DialogContent>
      </Dialog>
      <PermissionGuard requiredSystemScope='write_channels'>
        <>
          <Button variant='outline' onClick={() => setOpen('bulkImport')}>
            <IconUpload aria-hidden='true' /> {t('channels.importChannels')}
          </Button>
          <Button onClick={() => setOpen('add')} data-testid='add-channel-button'>
            <IconPlus aria-hidden='true' /> {t('channels.addChannel')}
          </Button>
        </>
      </PermissionGuard>
    </div>
  );
}
