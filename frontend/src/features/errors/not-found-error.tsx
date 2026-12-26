import { useState } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { ChartColumn, CircleHelp, House, KeyRound, Network, Play, Puzzle, Settings, Shield, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { StatusPage } from './status-page';

const pages = [
  ['home', '/', House, 'dashboard home overview main 概览 仪表盘'],
  ['channels', '/channels', Network, 'channels models ai configuration chat 渠道 模型'],
  ['request', '/project/requests', ChartColumn, 'requests api analytics monitoring usage 日志 请求'],
  ['users', '/users', Users, 'users people accounts management 用户 成员'],
  ['key', '/project/api-keys', KeyRound, 'api keys authentication tokens access 密钥 令牌'],
  ['roles', '/roles', Shield, 'roles permissions security rbac 权限 角色'],
  ['playground', '/project/playground', Play, 'playground test experiment try demo 工作台 测试'],
  ['settings', '/settings', Settings, 'settings configuration preferences system 设置 偏好'],
  ['plugins', '/plugins', Puzzle, 'plugins extensions market 插件 市场'],
  ['help', '/help-center', CircleHelp, 'help documentation support guide docs 帮助 文档'],
] as const;

export default function NotFoundError() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const segments = pathname.toLowerCase().split('/').filter(Boolean);
  const matches = pages.map(([name, path, Icon, keywords]) => {
    const label = t('wivre.find.' + name);
    const text = (label + ' ' + path + ' ' + keywords).toLowerCase();
    return { label, path, Icon, text, score: segments.filter((part) => text.includes(part)).length };
  }).filter(({ text }) => text.includes(term)).sort((a, b) => b.score - a.score);

  return (
    <StatusPage code={404}>
      <div className='space-y-3 border-t pt-5 text-start'>
        <Input type='search' aria-label={t('wivre.find.search')} placeholder={t('wivre.find.search')} value={search}
          onChange={(e) => setSearch(e.target.value)} className='min-h-12 rounded-2xl' />
        <div className='grid gap-2 sm:grid-cols-2'>
          {matches.slice(0, term ? pages.length : 6).map(({ label, path, Icon }) => (
            <Link key={path} to={path} className='flex min-h-12 items-center gap-2 rounded-2xl border px-3 text-sm font-medium hover:bg-accent focus-visible:ring-2'>
              <Icon className='size-4 shrink-0 text-primary' /> {label}
            </Link>
          ))}
        </div>
        {!matches.length && <p role='status' className='text-sm text-muted-foreground'>{t('wivre.find.empty')}</p>}
        <Link to='/help-center' className='inline-flex min-h-12 items-center gap-2 text-sm text-primary hover:underline'>
          <CircleHelp className='size-4' /> {t('wivre.help')}
        </Link>
      </div>
    </StatusPage>
  );
}
