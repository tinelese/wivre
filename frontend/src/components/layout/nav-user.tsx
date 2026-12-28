import { MobileHeaderControls } from './mobile-header-controls';
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { BadgeCheck, CircleHelp, LogOut, SlidersHorizontal } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SidebarMenu, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';
import { MenuCustomizeDialog } from '@/components/layout/menu-customize-dialog';
import { useSignOut } from '@/features/auth/data/auth';

export function NavUser({
  user,
}: {
  user: {
    name: string;
    email: string;
    avatar: string;
  };
}) {
  const { isMobile } = useSidebar();
  const signOut = useSignOut();
  const { t } = useTranslation();
  const [customizeOpen, setCustomizeOpen] = useState(false);

  // Check if avatar is a URL or initials
  const isAvatarUrl = user.avatar.startsWith('http') || user.avatar.startsWith('/') || user.avatar.startsWith('data:');
  const avatarFallback = isAvatarUrl ? user.name.charAt(0).toUpperCase() : user.avatar;

  return (
    <>
      <SidebarMenu>
        <SidebarMenuItem>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type='button' className='wivre-account' data-testid='account-trigger'
                aria-label={[avatarFallback, user.name, t('sidebar.userMenu.account')].join(' ')} title={user.name}>
                <Avatar aria-hidden='true' className='size-8'>
                  {isAvatarUrl && <AvatarImage src={user.avatar} alt='' />}
                  <AvatarFallback>{avatarFallback}</AvatarFallback>
                </Avatar>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              className='w-(--radix-dropdown-menu-trigger-width) min-w-56 rounded-lg'
              side={isMobile ? 'top' : 'bottom'}
              align='end'
              sideOffset={4}
            >
              <DropdownMenuLabel className='p-0 font-normal'>
                <div className='flex items-center gap-2 px-1 py-1.5 text-left text-sm'>
                  <Avatar className='h-8 w-8 rounded-lg'>
                    {isAvatarUrl && <AvatarImage src={user.avatar} alt={user.name} />}
                    <AvatarFallback className='rounded-lg'>{avatarFallback}</AvatarFallback>
                  </Avatar>
                  <div className='grid flex-1 text-left text-sm leading-tight'>
                    <span className='truncate font-semibold'>{user.name}</span>
                    <span className='truncate text-xs'>{user.email}</span>
                  </div>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              {!isMobile && <MobileHeaderControls />}
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem asChild>
                  <Link to='/settings/profile' search={{ oidc_link: undefined }}>
                    <BadgeCheck />
                    {t('sidebar.userMenu.account')}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link to='/help-center'>
                    <CircleHelp />
                    {t('wivre.help')}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setTimeout(() => setCustomizeOpen(true), 0)}>
                  <SlidersHorizontal />
                  {t('sidebar.userMenu.customizeMenu')}
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={signOut}>
                <LogOut />
                {t('sidebar.userMenu.logOut')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarMenuItem>
      </SidebarMenu>
      {customizeOpen && <MenuCustomizeDialog open={customizeOpen} onOpenChange={setCustomizeOpen} />}
    </>
  );
}
