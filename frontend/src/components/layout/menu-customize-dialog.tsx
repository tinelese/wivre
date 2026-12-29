import { useState } from 'react';
import { ChevronUp, ChevronDown, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useExperience } from '@/stores/experience';
import { Switch } from '@/components/ui/switch';
import { useSidebarData } from '@/sidebar';
import { useIsMobile } from '@/hooks/use-mobile';
import { Input } from '@/components/ui/input';
import { usePlacement, useDestinations, sections, type Area } from './destinations';

export function NavigationChoices() {
  const { t } = useTranslation();
  const entries = useDestinations(useSidebarData(true));
  const mobile = useIsMobile();
  const prefs = useExperience();
  const [area,setArea] = useState<Area>(mobile ? 'mobile' : 'sidebar');
  const [query,setQuery] = useState('');
  const { selected,toggle,move,reset } = usePlacement(entries,area);
  const matches = entries.filter(item => [item.title,item.id,...(item.keywords??[])].some(term=>term.toLowerCase().includes(query.trim().toLowerCase())));
  return <div className='nav-editor'>
    <div className='setting-subpages' role='group' aria-label={t('wivre.customize')}>
      {(['sidebar','toolbar','mobile'] as const).map(value=><button type='button' key={value} data-testid={'area-'+value}
        aria-pressed={area===value} onClick={()=>{setArea(value);setQuery('');}}>{t('wivre.nav.'+value)}</button>)}
    </div>
    <div className='nav-chosen'>
      <div className='flex items-center justify-between'>
        <strong>{t('wivre.nav.selected',{count:selected.length})}{area==='mobile' && ' / 3'}</strong>
        <button type='button' className='min-h-11 text-primary' onClick={reset}>{t('sidebar.menuCustomize.reset')}</button>
      </div>
      <ol>{selected.map(({id,title,icon:Icon},i)=><li key={id}>
        <Icon aria-hidden/><span>{title}</span>
        <button type='button' disabled={!i} aria-label={t('wivre.nav.up')+' '+title} onClick={()=>move(id,-1)}><ChevronUp/></button>
        <button type='button' disabled={i===selected.length-1} aria-label={t('wivre.nav.down')+' '+title} onClick={()=>move(id,1)}><ChevronDown/></button>
        <button type='button' aria-label={t('wivre.nav.remove')+' '+title} onClick={()=>toggle(id)}><X/></button>
      </li>)}</ol>
      {area === 'toolbar' && <fieldset className='nav-indicators mt-4 divide-y border-t pt-2'>
      <legend className='sr-only'>{t('wivre.topbar')}</legend>
      {(['showName','showQuota','showPlugins'] as const).map(key =>
        <label key={key} className='flex min-h-12 cursor-pointer items-center justify-between gap-3'>
          {t('wivre.' + key)}
          <Switch data-testid={'toolbar-' + key} checked={prefs[key]} onCheckedChange={value => prefs.update({ [key]: value })} />
        </label>
      )}
    </fieldset>}
    </div>
    <fieldset data-testid='navigation-choices'>
      <legend>{t('sidebar.allFeatures')} · {entries.length}</legend>
      <Input aria-label={t('sidebar.featureSearch')} placeholder={t('sidebar.featureSearch')} type='search' value={query} onChange={e=>setQuery(e.target.value)}/>
      <div className='nav-catalogue' key={area+':'+query}>
      {sections.map(section=>{
        const items=matches.filter(item=>item.section===section);
        if(!items.length) return null;
        return <div key={section}>
          <h3>{t('wivre.navigation.'+section)}</h3>
          {items.map(({id,title,icon:Icon})=>{
            const checked=selected.some(item=>item.id===id);
            return <label key={id}>
              <Icon aria-hidden/><span>{title}</span>
              <input type='checkbox' value={id} checked={checked} disabled={!checked && area==='mobile' && selected.length>=3}
                onChange={()=>toggle(id)}/>
            </label>;
          })}
        </div>;
      })}
      {!matches.length && <p role='status'>{t('sidebar.featureNoResults')}</p>}
      </div>
    </fieldset>
  </div>;
}
