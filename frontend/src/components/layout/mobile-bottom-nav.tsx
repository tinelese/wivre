import { GlassEdge } from './glass-edge';
import { DestinationLink, useDestinations, usePlacement } from './destinations';
import { useTranslation } from 'react-i18next';
import { useIsMobile } from '@/hooks/use-mobile';
import { FeatureNavigator } from './feature-navigator';
import type { SidebarData } from './types';

export function MobileBottomNav({ sidebarData }: {sidebarData:SidebarData}) {
  const isMobile = useIsMobile();
  const {t} = useTranslation();
  const primary = usePlacement(useDestinations(sidebarData),'mobile').selected.slice(0,3);
  if (!isMobile) return null;

  return (
    <nav
      aria-label={t('sidebar.mobileNavigation')}
      style={{ gridTemplateColumns: 'repeat(' + (primary.length + 1) + ', minmax(0,1fr))' }}
      className='wivre-glass relative z-40 grid rounded-[1.6rem] border border-white/10 p-1.5 shadow-[0_12px_40px_-14px_rgba(0,0,0,.55)] md:hidden'
    >
      <GlassEdge />
      {primary.map(item=><DestinationLink key={item.id} item={item} className='mobile-pin'/>)}
      <FeatureNavigator mobile />
    </nav>
  );
}
