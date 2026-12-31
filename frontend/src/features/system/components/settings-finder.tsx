import { useLayoutEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { groups, useSettingsDirectory } from '@/features/settings/directory';

// Cross-section routes mount different editors. Keep the first-level list
// in place when a route replaces its parent, without persisting a search.
let lastDirectoryTop = 0;

export function SettingsFinder({ active }: { active: string }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const directory = useLocation({select: location => location.hash === 'directory'});
  const [showList, setShowList] = useState(false);
  const browse = directory || showList;
  const items = useSettingsDirectory(query);
  const list = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const close = () => { setShowList(false); setQuery(''); };
  useLayoutEffect(() => {
    const tree = list.current;
    if (!tree) return;
    const search = input.current;
    if (tree.clientHeight) tree.scrollTop = lastDirectoryTop;
    return () => {
      if (tree.clientHeight && !search?.value) lastDirectoryTop = tree.scrollTop;
    };
  }, []);
  useLayoutEffect(() => {
    close();
    const tree = list.current;
    const root = tree?.closest<HTMLElement>('.wivre-settings');
    const pane = root?.querySelector<HTMLElement>('.wivre-settings-pane');
    const separate = pane && getComputedStyle(pane).overflowY === 'auto';
    if (separate) pane.scrollTo(0, 0);
    else root?.scrollTo(0, 0);
  }, [active, directory]);

  return <div className='settings-directory' data-open={browse} onKeyDown={event => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
    if (query) { setQuery(''); input.current?.focus(); }
    else { close(); toggle.current?.focus(); }
  }}>
    <div data-testid='mobile-settings-quick' className='settings-mobile'>
      {directory ? <h1 className='pt-4 text-2xl'>{t('wivre.settingsHub')}</h1> : <button type='button' ref={toggle} aria-controls={id} aria-expanded={browse} data-testid='settings-directory'
        onClick={() => { if (browse) close(); else setShowList(true); list.current?.closest('.wivre-settings')?.scrollTo(0, 0); }}>
        <ChevronLeft aria-hidden />{t(browse ? 'wivre.setting.return' : 'wivre.settingsHub')}
      </button>}
    </div>
    <div id={id} ref={list} className='settings-tree'>
      <div className='settings-search' role='search'>
        <Search aria-hidden />
        <Input type='text' ref={input} data-testid='settings-find' placeholder={t('system.shortSearch')}
          aria-label={t('system.find')} value={query} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && items.length === 1) {
              event.preventDefault();
              list.current?.querySelector('a')?.click();
            }
          }}/>
        {query && <button type='button' aria-label={t('system.clearSearch')} onClick={() => { setQuery(''); input.current?.focus(); }}><X /></button>}
      </div>
      <nav aria-label={t('wivre.settingsHub')} data-testid='system-categories'>
        <div data-testid={query ? 'settings-results' : undefined}>
          {query && <p role='status'>{t('system.matches', {count:items.length})}</p>}
          {groups.map(group => {
            const links = items.filter(item => item.group === group);
            if (!links.length) return null;
            return <section key={group} data-group={group}>
              <h2>{t('wivre.setting.' + group)}</h2>
              {links.map(({key, secondary, icon: Icon, title, target, url, params, search}) => {
                const current = active === key || active === secondary;
                return <Link key={key} resetScroll={false} to={url as never} params={params as never} search={search as never}
                  activeOptions={{ exact:true, includeSearch:true, includeHash:true }} data-selected={current}
                  activeProps={{'aria-current':current ? 'page' : undefined}}
                  aria-current={current ? 'page' : undefined} data-value={target} onClick={close}>
                  <Icon aria-hidden/><span>{title}</span><ChevronRight aria-hidden/>
                </Link>;
              })}
            </section>;
          })}
        </div>
      </nav>
    </div>
  </div>;
}
