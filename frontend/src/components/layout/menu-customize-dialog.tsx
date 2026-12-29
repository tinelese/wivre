import { useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, Check, ChevronDown, ChevronUp, Plus, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useExperience } from '@/stores/experience';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { useSidebarData } from '@/sidebar';
import { useIsMobile } from '@/hooks/use-mobile';
import { Input } from '@/components/ui/input';
import { mobileSlots, usePlacement, useDestinations, sections, type Area } from './destinations';

export function NavigationChoices() {
  const { t } = useTranslation();
  const entries = useDestinations(useSidebarData(true));
  const mobile = useIsMobile();
  const prefs = useExperience();
  const [area, setArea] = useState<Area>(mobile ? 'mobile' : 'sidebar');
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const { selected, toggle, replaceMobile, move, reset } = usePlacement(entries, area);
  const full = area === 'mobile' && selected.length === mobileSlots;
  const target = entries.find(item => item.id === pending);
  useEffect(() => {
    if (pending && (!full || !target)) setPending(null);
  }, [pending, full, target]);
  const search = query.trim().toLowerCase();
  const matches = entries.filter(item =>
    [item.title, item.id, ...(item.keywords ?? [])].some(term => term.toLowerCase().includes(search))
  );

  return (
    <div className='nav-editor'>
      <div className='setting-subpages' role='group' aria-label={t('wivre.customize')}>
        {(['sidebar', 'toolbar', 'mobile'] as const).map(value => (
          <button type='button' key={value} data-testid={'area-' + value} aria-pressed={area === value}
            onClick={() => { setArea(value); setQuery(''); setPending(null); }}>
            {t('wivre.nav.' + value)}
          </button>
        ))}
      </div>
      <div className='nav-chosen'>
        <div className='flex items-center justify-between'>
          <strong aria-live='polite'>
            {area === 'mobile'
              ? t('wivre.nav.dockCount', { count: selected.length, total: mobileSlots })
              : t('wivre.nav.selected', { count: selected.length })}
          </strong>
          <button type='button' className='min-h-11 text-primary' onClick={reset}>
            {t('sidebar.menuCustomize.reset')}
          </button>
        </div>
        <ol>
          {selected.map(({ id, title, icon: Icon }, i) => (
            <li key={id}>
              <Icon aria-hidden/><span>{title}</span>
              <button type='button' disabled={!i} aria-label={t('wivre.nav.up') + ' ' + title} onClick={() => move(id, -1)}>
                <ChevronUp/>
              </button>
              <button type='button' disabled={i === selected.length - 1} aria-label={t('wivre.nav.down') + ' ' + title} onClick={() => move(id, 1)}>
                <ChevronDown/>
              </button>
              <button type='button' aria-label={t('wivre.nav.remove') + ' ' + title} onClick={() => toggle(id)}>
                <X/>
              </button>
            </li>
          ))}
        </ol>
        {full && <p className='text-muted-foreground pt-2'>{t('wivre.nav.full')}</p>}
        {area === 'toolbar' && (
          <fieldset className='nav-indicators mt-4 divide-y border-t pt-2'>
            <legend className='sr-only'>{t('wivre.topbar')}</legend>
            {(['showName', 'showQuota', 'showPlugins'] as const).map(key => (
              <label key={key} className='flex min-h-12 cursor-pointer items-center justify-between gap-3'>
                {t('wivre.' + key)}
                <Switch data-testid={'toolbar-' + key} checked={prefs[key]} onCheckedChange={value => prefs.update({ [key]: value })}/>
              </label>
            ))}
          </fieldset>
        )}
      </div>
      <fieldset data-testid='navigation-choices'>
        <legend>{t('sidebar.allFeatures')} · {entries.length}</legend>
        <Input aria-label={t('sidebar.featureSearch')} placeholder={t('sidebar.featureSearch')} type='search'
          value={query} onChange={e => setQuery(e.target.value)}/>
        <div className='nav-catalogue' key={area + ':' + query}>
          {sections.map(section => {
            const items = matches.filter(item => item.section === section);
            if (!items.length) return null;
            return (
              <div key={section}>
                <h3>{t('wivre.navigation.' + section)}</h3>
                {items.map(({ id, title, icon: Icon }) => {
                  const checked = selected.some(item => item.id === id);
                  if (area === 'mobile') {
                    const swap = full && !checked;
                    const Action = checked ? Check : swap ? ArrowLeftRight : Plus;
                    return (
                      <button key={id} type='button' className='dock-choice' data-choice={id}
                        aria-haspopup={swap ? 'dialog' : undefined}
                        aria-pressed={swap ? undefined : checked}
                        aria-label={swap ? t('wivre.nav.swapTo', { name: title }) : title}
                        onClick={e => {
                          if (!swap) return toggle(id);
                          trigger.current = e.currentTarget;
                          setPending(id);
                        }}>
                        <Icon aria-hidden/><span>{title}</span><Action aria-hidden/>
                      </button>
                    );
                  }
                  return (
                    <label key={id}>
                      <Icon aria-hidden/><span>{title}</span>
                      <input type='checkbox' value={id} checked={checked} onChange={() => toggle(id)}/>
                    </label>
                  );
                })}
              </div>
            );
          })}
          {!matches.length && <p role='status'>{t('sidebar.featureNoResults')}</p>}
        </div>
      </fieldset>
      <Dialog open={!!target && full} onOpenChange={open => { if (!open) setPending(null); }}>
        <DialogContent data-testid='dock-replace' className='dock-replace' showCloseButton={false}
          onCloseAutoFocus={event => {
            event.preventDefault();
            trigger.current?.focus({ preventScroll: true });
            trigger.current = null;
          }}>
          <DialogHeader>
            <DialogTitle>{t('wivre.nav.adding', { name: target?.title })}</DialogTitle>
            <DialogDescription>{t('wivre.nav.replaceHint')}</DialogDescription>
          </DialogHeader>
          <div className='divide-y rounded-2xl border'>
            {selected.map(({ id, title, icon: Icon }) => (
              <button key={id} type='button' data-replace={id} className='dock-replace-item'
                onClick={() => {
                  if (target) replaceMobile(id, target.id);
                  setPending(null);
                }}>
                <Icon aria-hidden/><span>{title}</span><strong>{t('wivre.nav.replace')}</strong>
              </button>
            ))}
          </div>
          <DialogClose asChild>
            <Button variant='outline' className='h-auto min-h-12' type='button'>{t('common.buttons.cancel')}</Button>
          </DialogClose>
        </DialogContent>
      </Dialog>
    </div>
  );
}
