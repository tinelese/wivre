import { useEffect, useId, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { UserRound, Cable, Check, Database, Search, SlidersHorizontal, Waypoints, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { usePermissions } from '@/hooks/usePermissions';
import { Input } from '@/components/ui/input';
import { SYSTEM_PAGES, type SystemTabKey } from '../pages';

const directory = {
  ...SYSTEM_PAGES,
  personal: {titleKey:'wivre.mine',tabs:[
    {key:'profile',labelKey:'profile.title',ownerOnly:false},
    {key:'appearance',labelKey:'wivre.theme',ownerOnly:false},
    {key:'display',labelKey:'wivre.customize',ownerOnly:false},
    {key:'notifications',labelKey:'settings.nav.notifications',ownerOnly:false},
  ]},
};
const groups = [
  ['personal',UserRound],
  ['general', SlidersHorizontal], ['requests', Waypoints],
  ['integrations', Cable], ['operations', Database],
] as const;

function normalized(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[\s_-]+/gu, '');
}

export function SettingsFinder({ active }: { active: SystemTabKey | string }) {
  const { t } = useTranslation();
  const { isOwner } = usePermissions();
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState('');
  const [panel, setPanel] = useState<string | null>(null);
  const open = panel !== null;
  const selectedCategory = groups.find(([category]) => directory[category].tabs.some(tab => tab.key === active))?.[0] ?? 'general';
  const search = normalized(query);
  const { checkRouteAccess } = useRoutePermissions();
  const sections = groups.filter(([id]) => id === 'personal' || checkRouteAccess(id === 'general' ? '/system' : '/system/' + id).hasAccess).map(([category, Icon]) => {
    const group = directory[category];
    const label = category === 'general' ? t('home.gatewaySettings') : t(group.titleKey);
    const items = group.tabs.filter(item => !item.ownerOnly || isOwner).filter(({ key, labelKey }) =>
      !search || [label, key, ...['en', 'zh-CN'].flatMap(lng =>
        [t(labelKey, { lng }), t('system.lookup.' + key, { lng, defaultValue: '' })])].some(term => normalized(term).includes(search)));
    return { category, Icon, label, items };
  });
  const count = sections.reduce((total, section) => total + section.items.length, 0);
  const close = () => { setQuery(''); setPanel(null); };
  useEffect(() => {
    close();
    document.getElementById('content')?.scrollTo(0, 0);
  }, [active]);

  useEffect(() => {
    const selected = toggle.current?.parentElement?.querySelector<HTMLElement>('nav [aria-pressed=true]');
    if (selected && selected.parentElement && selected.parentElement.scrollWidth > selected.parentElement.clientWidth) {
      const nav = selected.parentElement;
      nav.scrollLeft = selected.offsetLeft - nav.offsetLeft - (nav.clientWidth - selected.offsetWidth) / 2;
    }
  }, [selectedCategory, panel]);
  useEffect(() => {
    if (panel === 'search') input.current?.focus({ preventScroll: true });
  }, [panel]);

  return (
    <div className='wivre-setting-index' data-searching={!!search} data-open={open} data-browse={open && panel !== 'search'} onKeyDown={event => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
        if (query) { setQuery(''); input.current?.focus(); }
        else { setPanel(null); toggle.current?.focus(); }
      }
    }}>
      <div className='wivre-setting-quick' data-testid='mobile-settings-quick'>
        <button ref={toggle} type='button' className='wivre-index-toggle' data-testid='settings-directory'
          aria-label={t('system.find')} title={t('system.find')} aria-controls={listId} aria-expanded={panel === 'search'}
          onClick={() => panel === 'search' ? close() : setPanel('search')}>
          {panel === 'search' ? <X aria-hidden /> : <Search aria-hidden />}
        </button>
        <nav aria-label={t('system.directory')}>
          {sections.map(({ category, label, items }) => items.length === 0 && !search ? null : (
            <button key={category} type='button' data-testid={'mobile-settings-section-' + category}
              aria-pressed={(panel ?? selectedCategory) === category}
              aria-expanded={panel === category} aria-controls={listId}
              onClick={() => { setQuery(''); setPanel(panel === category ? null : category); }}>
              {t('system.short.' + category, { defaultValue: label })}
            </button>
          ))}
        </nav>
      </div>
      <div id={listId} className='wivre-index-content'>
        <strong>{t('system.title')}</strong>
        <div className='wivre-setting-search' role='search'>
          <Search aria-hidden />
          <Input ref={input} data-testid='settings-find' value={query} aria-label={t('system.find')}
            placeholder={t('system.shortSearch')} onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && count === 1) {
                event.preventDefault();
                document.getElementById(listId)?.querySelector('a')?.click();
              }
            }} />
          {query && <button type='button' aria-label={t('system.clearSearch')} onClick={() => {
            setQuery(''); input.current?.focus();
          }}><X aria-hidden /></button>}
        </div>
        <nav aria-label={t('system.title')} data-testid='system-categories'>
          <div data-testid={search ? 'settings-results' : undefined}>
            {search && <p role='status'>{t('system.matches', { count })}</p>}
            {sections.map(({ category, Icon, label, items }) => !items.length ? null : (
              <section key={category} data-selected={(panel ?? selectedCategory) === category}>
                <h2><Icon aria-hidden />{label}</h2>
                {items.map(item => {
                  const current = item.key === active;
                  const props = {
                    'data-value': item.key,
                    'aria-current': current ? 'page' as const : undefined,
                    activeOptions: { exact: true, includeSearch: true },
                    activeProps: { 'aria-current': current ? 'page' as const : undefined, className: current ? 'is-selected' : '' },
                    search: { tab: item.key as SystemTabKey },
                    onClick: () => {
                      close();
                      if (open && toggle.current?.offsetWidth) toggle.current.focus();
                      document.getElementById('content')?.scrollTo(0, 0);
                    },
                  };
                  const content = <><span>{t(item.labelKey)}</span>{current && <Check aria-hidden />}</>;
                  if (category === 'personal') return <Link key={item.key} to={('/settings/' + item.key) as never}
                    data-value={item.key} onClick={close} aria-current={current ? 'page' : undefined}>{content}</Link>;
                  return category === 'general'
                    ? <Link key={item.key} to='/system' {...props}>{content}</Link>
                    : <Link key={item.key} to='/system/$section' params={{ section: category }} {...props}>{content}</Link>;
                })}
              </section>
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
}
