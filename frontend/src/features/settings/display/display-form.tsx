import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MenuCustomizeDialog } from '@/components/layout/menu-customize-dialog';
import { Button } from '@/components/ui/button';
import { useSidebarPrefsStore } from '@/stores/sidebarPrefsStore';
import { useRawNavModules } from '@/sidebar';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';

export function DisplayForm() {
  const [open,setOpen]=useState(false);
  const {t}=useTranslation();
  const {filterNavGroups}=useRoutePermissions();
  const {isHidden,reset}=useSidebarPrefsStore();
  const modules=useRawNavModules();
  return <div className='space-y-5'>
    <div className='flex flex-wrap gap-2'>
      <Button onClick={()=>setOpen(true)}>{t('wivre.customize')}</Button>
      <Button variant='outline' onClick={reset}>{t('sidebar.menuCustomize.reset')}</Button>
    </div>
    {modules.map(module=>{
      const links=filterNavGroups(module.groups).flatMap(group=>group.items).filter(item=>!!item.url && !item.isDisabled && !isHidden(String(item.url)));
      if(!links.length)return null;
      return <section key={module.id}>
        <h4 className='mb-2 font-medium'>{module.title}</h4>
        <div className='flex flex-wrap gap-2'>{links.map(link=><span key={link.url} className='rounded-full bg-muted px-3 py-1.5 text-sm'>{link.title}</span>)}</div>
      </section>;
    })}
    <MenuCustomizeDialog open={open} onOpenChange={setOpen}/>
  </div>;
}
