import { destinationLabels, taskOrder, taskSection } from './task-map';
import { useId, useMemo } from 'react';
import { IconEye, IconEyeOff, IconRotate } from '@tabler/icons-react';
import { useRawNavModules } from '@/sidebar';
import { useTranslation } from 'react-i18next';
import { visibleNavItems } from '@/config/nav-items';
import { useWorkspaceModeStore } from '@/stores/workspaceModeStore';
import { useSidebarPrefsStore } from '@/stores/sidebarPrefsStore';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { type NavLink, type NavModule } from '@/components/layout/types';

interface MenuCustomizeDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MenuCustomizeDialog({ open, onOpenChange }: MenuCustomizeDialogProps) {
  const { t } = useTranslation();
  const hiddenItems = useSidebarPrefsStore(state => state.hiddenItems);
  const reset = useSidebarPrefsStore(state => state.reset);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('sidebar.menuCustomize.title')}</DialogTitle>
          <DialogDescription>{t('sidebar.menuCustomize.description')}</DialogDescription>
        </DialogHeader>

        <div className='max-h-[55dvh] overflow-y-auto pr-2'>
          <NavigationChoices />
        </div>
        <DialogFooter layout='inline' align='between'>
          <Button type='button' variant='ghost' size='sm' onClick={reset} disabled={hiddenItems.length === 0}>
            <IconRotate className='mr-1 size-4' />
            {t('sidebar.menuCustomize.reset')}
          </Button>
          <Button type='button' size='sm' onClick={() => onOpenChange(false)}>
            {t('sidebar.menuCustomize.done')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function NavigationChoices() {
  const { t } = useTranslation();
  const prefix = useId();
  const rawNavModules = useRawNavModules();
  const { filterNavGroups } = useRoutePermissions();
  const hiddenItems = useSidebarPrefsStore((state) => state.hiddenItems);
  const toggleItem = useSidebarPrefsStore((state) => state.toggleItem);
  const workspaceMode = useWorkspaceModeStore((state) => state.mode);

  // Only offer items the current user can actually reach.
  const modules = useMemo<NavModule[]>(
    () =>
      rawNavModules
        .map((module) => ({
          ...module,
          groups: filterNavGroups(
            workspaceMode === 'personal'
              ? module.groups.map((group) => ({ ...group, items: visibleNavItems(group.items, workspaceMode) })).filter((group) => group.items.length > 0)
              : module.groups
          )
            .map((group) => ({ ...group, items: group.items.filter((item) => !item.isDisabled) }))
            .filter((group) => group.items.length > 0),
        }))
        .filter((module) => module.groups.length > 0),
    [filterNavGroups, rawNavModules, workspaceMode]
  );

  const unique = new Map<string, NavLink>();
  for (const module of modules) {
    for (const group of module.groups) {
      for (const item of group.items) {
        if (item.url) unique.set(String(item.url), item as NavLink);
      }
    }
  }
  const links = [...unique.entries()].sort(([a], [b]) => taskOrder(a) - taskOrder(b));
  if (!links.length) return <p role='status'>{t('sidebar.menuCustomize.empty')}</p>;

  return <div className='space-y-5' data-testid='navigation-choices'>
    {['workspace', 'gateway', 'teamSpace'].map(section => {
      const items = links.filter(([url]) => taskSection(url) === section);
      if (!items.length) return null;
      return <fieldset className='min-w-0' key={section}>
        <legend className='mb-2 font-semibold'>{t('wivre.navigation.' + section)}</legend>
        <div className='grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr))]'>
          {items.map(([url, link]) => {
            const visible = !hiddenItems.includes(url);
            const Icon = link.icon;
            const State = visible ? IconEye : IconEyeOff;
            return <Label key={url} htmlFor={prefix + url}
              className='flex min-h-12 min-w-0 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2 hover:bg-accent has-focus-visible:ring-2'>
              <Checkbox id={prefix + url} checked={visible} onCheckedChange={() => toggleItem(url)} />
              {Icon && <Icon aria-hidden className='size-4 shrink-0' />}
              <span className='min-w-0 flex-1 text-sm wrap-anywhere'>{destinationLabels[url] ? t(destinationLabels[url]) : link.title}</span>
              <State aria-hidden className='size-4 shrink-0 text-muted-foreground' />
            </Label>;
          })}
        </div>
      </fieldset>;
    })}
  </div>;
}
