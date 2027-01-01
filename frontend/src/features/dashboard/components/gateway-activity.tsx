import { formatDecimal } from '@/utils/format-number';
import { lazy, Suspense, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowUpRight, Check, ChevronRight, Copy, PlugZap, RefreshCw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { useRequests } from '@/features/requests/data/requests';
import type { Request } from '@/features/requests/data/schema';
import { formatDuration } from '@/utils/format-duration';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { getBasePath } from '@/lib/app-path';
import { useSelectedProjectId } from '@/stores/projectStore';

const steps = [
  ['/channels','channel'], ['/models','model'], ['/project/api-keys','key'], ['/project/playground','test'],
] as const;

function ConfigSnippet({ text, label }: { text: string; label: string }) {
  const { handleCopy, isCopied } = useCopyToClipboard({ text });
  return (
    <div className='flex min-w-0 items-start gap-2 rounded-xl border bg-muted/40 p-2 pl-3'>
      <code dir='ltr' className='min-w-0 flex-1 select-all self-center text-xs leading-relaxed break-all whitespace-pre-wrap'>{text}</code>
      <Button size='icon' className='size-10 shrink-0' variant='ghost' aria-label={label} title={label} onClick={handleCopy}>
        {isCopied ? <Check /> : <Copy />}
      </Button>
    </div>
  );
}

export function ClientPresets({ inline = false }: { inline?: boolean }) {
  const { t } = useTranslation();
  const root = location.origin + getBasePath();
  const base = root + '/v1';
  const codex = [
    'model_provider = "wivre"', '', '[model_providers.wivre]', 'name = "Wivre"',
    'base_url = ' + JSON.stringify(base), 'env_key = "WIVRE_API_KEY"', 'wire_api = "responses"',
  ].join('\n');
  const claude = [
    "export ANTHROPIC_BASE_URL='" + root.replaceAll("'", "'\\''") + "'",
    'export ANTHROPIC_AUTH_TOKEN="${WIVRE_API_KEY:?Set WIVRE_API_KEY}"',
  ].join('\n');
  const sdk = ['import os', 'from openai import OpenAI', 'client = OpenAI(base_url=' + JSON.stringify(base) + ', api_key=os.environ["WIVRE_API_KEY"])', 'print(client.models.list())'].join('\n');
  const curl = "curl -fsS '" + base.replaceAll("'", "'\\''") + '/models\' -H "Authorization: Bearer ${WIVRE_API_KEY:?Set WIVRE_API_KEY}"';
  return (
        <Tabs defaultValue='api' className='wivre-presets min-w-0' data-testid={inline ? 'inline-presets' : 'client-presets'}>
          <TabsList className='h-auto min-h-12 flex-wrap w-full max-w-full [&>button]:px-1 [&>button]:text-xs sm:[&>button]:text-sm'>
            <TabsTrigger value='api'>API</TabsTrigger>
            <TabsTrigger value='codex'>Codex</TabsTrigger>
            <TabsTrigger value='claude'>Claude Code</TabsTrigger>
            <TabsTrigger value='sdk'>OpenAI SDK</TabsTrigger>
            <TabsTrigger value='curl'>cURL</TabsTrigger>
            <TabsTrigger value='cursor'>Cursor</TabsTrigger>
          </TabsList>
          <TabsContent value='sdk'><ConfigSnippet text={sdk} label={t('wivre.copyConfig')} /></TabsContent>
          <TabsContent value='curl'><ConfigSnippet text={curl} label={t('wivre.copyConfig')} /></TabsContent>
          <TabsContent value='cursor' className='space-y-2'><p className='text-sm text-muted-foreground'>{t('wivre.cursor')}</p><ConfigSnippet text={base} label={t('wivre.copy')} /></TabsContent>
          <TabsContent value='api'><ConfigSnippet text={base} label={t('wivre.copy')} /></TabsContent>
          <TabsContent value='codex' className='min-w-0 space-y-2'>
            <p className='text-sm text-muted-foreground'>{t('wivre.codex')}</p>
            <ConfigSnippet text={codex} label={t('wivre.copyConfig')} />
          </TabsContent>
          <TabsContent value='claude' className='min-w-0 space-y-2'>
            <p className='text-sm text-muted-foreground'>{t('wivre.claude')}</p>
            <ConfigSnippet text={claude} label={t('wivre.copyConfig')} />
          </TabsContent>
        </Tabs>
  );
}

export function ConnectClient({ primary = false }: { primary?: boolean }) {
  const { t } = useTranslation();
  const { checkRouteAccess } = useRoutePermissions();
  const links = steps.filter(([path]) => checkRouteAccess(path).hasAccess);
  if (!links.length) return null;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant={primary ? 'default' : 'outline'} className='h-auto min-h-10 max-w-full rounded-xl whitespace-normal'>
          <PlugZap />
          <span className='min-w-0 wrap-anywhere'>{t('wivre.connect')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('wivre.connect')}</DialogTitle>
          <DialogDescription>{t('wivre.description')}</DialogDescription>
        </DialogHeader>
        <ClientPresets />
        <ol className='divide-y'>
          {links.map(([path,label],index) => (
            <li key={path}>
              <Link to={path} className='flex min-h-14 items-center gap-3 rounded-lg px-2 hover:bg-accent'>
                <span className='grid size-7 place-items-center rounded-full bg-secondary text-sm tabular-nums'>{index+1}</span>
                <span className='flex-1 text-sm font-medium'>{t('wivre.'+label)}</span><ChevronRight className='size-4'/>
              </Link>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}

const RecentDrawer = lazy(() => import('@/features/requests/components/request-body-drawer')
  .then(module => ({ default: module.RequestBodyDrawer })));

export function RecentRequests() {
  const projectId = useSelectedProjectId();
  return projectId ? <ProjectRequests key={projectId} projectId={projectId} /> : null;
}

// The recent list already includes the first usage record. Avoid a
// separate report or a body request on the first paint of the dashboard.
function RecentMetrics({ request }: { request: Request }) {
  const { t, i18n } = useTranslation();
  const usage = request.usageLogs?.edges?.[0]?.node;
  const total = usage?.totalTokens;
  const prompt = usage?.promptTokens;
  const cached = usage?.promptCachedTokens;
  const first = request.stream ? request.metricsFirstTokenLatencyMs : null;
  const elapsed = request.metricsLatencyMs;
  if (first == null && elapsed == null && total == null) return null;
  const hit = prompt && prompt > 0 && cached != null && cached >= 0 && cached <= prompt
    ? formatDecimal(cached / prompt * 100, i18n.language) : null;
  return (
    <span className='wivre-recent-metrics' data-testid='recent-metrics'>
      {first != null && <span>{t('requests.duration.firstToken', { duration: formatDuration(first) })}</span>}
      {elapsed != null && <span>{t('requests.duration.total', { duration: formatDuration(elapsed) })}</span>}
      {total != null && <span>{t('home.recentTokens', { count: total, value: total.toLocaleString(i18n.language) })}</span>}
      {hit != null && <span>{t('home.recentCache', { value: hit })}</span>}
    </span>
  );
}

function ProjectRequests({ projectId }: { projectId: string }) {
  const { t, i18n } = useTranslation();
  const [preview, setPreview] = useState<{ id:string; index:number } | null>(null);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const { checkRouteAccess } = useRoutePermissions();
  const enabled = !!projectId && checkRouteAccess('/project/requests').hasAccess;
  const [failedOnly, setFailedOnly] = useState(false);
  const query = useRequests({
    first: 4, orderBy: { field: 'CREATED_AT', direction: 'DESC' },
    where: failedOnly ? { status: 'failed' } : undefined,
  }, { projectId, enabled });
  if (!enabled) return null;
  const rows = query.data?.edges ?? [];
  return (
    <section className='wivre-recent'>
      <div className='wivre-recent-title'>
        <h2>{t('wivre.recent')}</h2>
        <button type='button' className='wivre-failed-only' data-testid='recent-failures' aria-pressed={failedOnly} onClick={() => setFailedOnly(!failedOnly)}>
          {t('home.onlyFailures')}
        </button>
        <Button variant='ghost' size='icon' aria-label={t('wivre.refresh')} disabled={query.isFetching} onClick={()=>void query.refetch()}>
          <RefreshCw className={query.isFetching ? 'animate-spin' : ''}/>
        </Button>
        <Link className='flex min-h-10 items-center gap-1 text-sm hover:underline' data-testid='recent-more'
          to='/project/requests' search={failedOnly ? { status: ['failed'] } : {}}>
          {t(failedOnly ? 'home.failedList' : 'dashboard.viewAll')}<ChevronRight className='size-4'/></Link>
      </div>
      {query.isError ? <p role='alert'>{t('wivre.loadFailed')}</p> : !rows.length ? (
        <p className='py-4 text-sm text-muted-foreground'>{query.isLoading ? '…' : t(failedOnly ? 'home.noFailures' : 'wivre.empty')}</p>
      ) : (
        <ul className='divide-y' aria-busy={query.isFetching}>
          {rows.map(({node},index)=>(
            <li key={node.id} className='flex min-w-0 items-center gap-1'>
              <button type='button' data-testid='recent-preview' aria-haspopup='dialog'
                onClick={event => { trigger.current = event.currentTarget; setPreview({ id:node.id, index }); }}
                className='wivre-recent-row min-h-16 min-w-0 flex-1 cursor-pointer rounded-lg hover:bg-accent'>
                <span className='min-w-0'>
                  <strong className='block truncate text-sm font-medium'>{node.modelID}</strong>
                  <time className='text-xs text-muted-foreground' dateTime={new Date(node.createdAt).toISOString()}>{new Date(node.createdAt).toLocaleString(i18n.language)}</time>
                </span>
                <RecentMetrics request={node} />
                <span className='wivre-request-state' data-status={node.status}>{t('requests.status.' + node.status)}</span>
              </button>
              <Link to='/project/requests/$requestId' params={{requestId:node.id}} aria-label={t('requests.drawer.viewDetail') + ' ' + node.modelID}
                title={t('requests.drawer.viewDetail')} className='grid size-12 shrink-0 place-items-center rounded-xl hover:bg-accent'>
                <ArrowUpRight className='size-4 text-muted-foreground'/>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {preview && <Suspense fallback={<span role='status'>{t('common.loading')}</span>}>
        <RecentDrawer open initialRequestId={preview.id} initialIndex={preview.index}
          initialRequests={rows.map(({ node }) => node)} projectId={projectId} pageInfo={query.data?.pageInfo}
          queryWhere={failedOnly ? {status:'failed'} : undefined}
          onOpenChange={open => {
            if (!open) {
              setPreview(null);
              requestAnimationFrame(() => trigger.current?.focus({ preventScroll:true }));
            }
          }} />
      </Suspense>}
    </section>
  );
}
