import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, RotateCw, Settings } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from '@tanstack/react-router';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

export function WorkspaceMenu() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [point, setPoint] = useState<{x:number; y:number} | null>(null);
  const previous = useRef<HTMLElement | null>(null);
  useEffect(() => {
    function open(event: MouseEvent) {
      const target = event.target;
      if (event.defaultPrevented || !(target instanceof Element) || !target.closest('.wivre-shell')) return;
      if (event.shiftKey || target.closest('a,input,textarea,select,[contenteditable],img,video,[role=textbox]') ||
          window.getSelection()?.toString() || matchMedia('(pointer:coarse)').matches) return;
      event.preventDefault();
      previous.current = document.activeElement as HTMLElement;
      setPoint({x:event.clientX,y:event.clientY});
    }
    document.addEventListener('contextmenu', open);
    return () => document.removeEventListener('contextmenu', open);
  }, []);
  return <DropdownMenu open={!!point} modal={false} onOpenChange={open => { if (!open) setPoint(null); }}>
    <DropdownMenuTrigger tabIndex={-1} aria-hidden className='pointer-events-none fixed size-px opacity-0'
      style={{left:point?.x, top:point?.y}} />
    <DropdownMenuContent data-testid='workspace-menu' align='start' collisionPadding={8}
      onCloseAutoFocus={event => { event.preventDefault(); previous.current?.focus({preventScroll:true}); }}
      className='min-w-48 rounded-2xl bg-popover/95 p-1.5 shadow-xl backdrop-blur-xl [&_[role=menuitem]]:min-h-10 [&_[role=menuitem]]:cursor-pointer [&_[role=menuitem]]:rounded-xl'>
      <DropdownMenuItem disabled={history.length < 2} onSelect={() => history.back()}><ArrowLeft/>{t('wivre.goBack')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => location.reload()}><RotateCw/>{t('wivre.reload')}</DropdownMenuItem>
      <DropdownMenuItem onSelect={() => void navigate({to:'/settings/profile',hash:'directory',search:{oidc_link:undefined}})}><Settings/>{t('wivre.settingsHub')}</DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>;
}
