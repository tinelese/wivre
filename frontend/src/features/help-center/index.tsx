import { ArrowUpRight, Database, KeyRound, Network, Puzzle, ScrollText, Users } from 'lucide-react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { ConnectClient } from '@/features/dashboard/components/gateway-activity';

const topics = [
  ['channels', '/channels', Network],
  ['key', '/project/api-keys', KeyRound],
  ['request', '/project/requests', ScrollText],
  ['plugins', '/plugins', Puzzle],
  ['storage', '/system/operations', Database],
  ['users', '/users', Users],
] as const;

export function HelpCenter() {
  const { t } = useTranslation();
  const { checkRouteAccess } = useRoutePermissions();
  return (
    <div className='mx-auto w-full min-w-0 max-w-6xl space-y-6 px-4 py-5 sm:px-6 lg:p-8' data-testid='wivre-help'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <h1 className='text-2xl font-semibold tracking-tight'>{t('wivre.help')}</h1>
        <ConnectClient />
      </div>
      <div className='grid gap-4 md:grid-cols-2'>
        {topics.map(([name, path, Icon]) => {
          const canOpen = checkRouteAccess(path).hasAccess;
          const heading = t('wivre.help.' + name);
          return (
            <article key={name} className='flex min-w-0 flex-col gap-3 rounded-3xl border bg-card/80 p-5'>
              <h2 className='flex items-center gap-2 text-base font-semibold'><Icon className='size-5 shrink-0 text-primary' />{heading}</h2>
              <p className='flex-1 text-sm leading-relaxed text-muted-foreground'>{t('wivre.help.' + name + '.body')}</p>
              {canOpen && (name === 'storage' ? (
                <Link to='/system/$section' params={{ section: 'operations' }} search={{ tab: 'storage' }} className='flex min-h-12 items-center gap-2 font-medium text-primary hover:underline'>
                  {t('wivre.help.open', { name: heading })} <ArrowUpRight className='size-4' />
                </Link>
              ) : (
                <Link to={path} className='flex min-h-12 items-center gap-2 font-medium text-primary hover:underline'>
                  {t('wivre.help.open', { name: heading })} <ArrowUpRight className='size-4' />
                </Link>
              ))}
            </article>
          );
        })}
      </div>
    </div>
  );
}
