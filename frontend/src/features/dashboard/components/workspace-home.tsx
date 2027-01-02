import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Activity, ArrowUpRight, CircleAlert, ChartNoAxesCombined, Check, ChevronRight, CircleCheck, Copy, FlaskConical, FolderKanban, KeyRound, Network, ShieldCheck, UserPlus, Users, Waypoints } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ManagementActions } from '@/components/layout/management-toolbar';
import { PageHeader } from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { VolcanicFlow } from '@/components/volcanic-flow';
import { useChannelTypes } from '@/features/channels/data/channels';
import { useMyProjects } from '@/features/projects/data/projects';
import { useIsMobile } from '@/hooks/use-mobile';
import { usePermissions } from '@/hooks/usePermissions';
import { useRoutePermissions } from '@/hooks/useRoutePermissions';
import { useProjectStore, useSelectedProjectId } from '@/stores/projectStore';
import { formatNumber, formatDecimal, formatRate } from '@/utils/format-number';
import { useTopProjects, type DashboardStats } from '../data/dashboard';
import { terminalSuccessRate } from '../data/terminal-success-rate';
import { getBasePath } from '@/lib/app-path';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { ClientPresets, ConnectClient, RecentRequests } from './gateway-activity';
import { DeviceLANLink } from './device-lan-link';
import './workspace-home.css';

function ChannelAction() {
  const { t } = useTranslation();
  const { data } = useChannelTypes(['enabled', 'disabled']);
  const { channelPermissions } = usePermissions();
  const count = data?.reduce((sum, row) => sum + row.count, 0);
  const add = count === 0 && channelPermissions.canWrite;
  return (
    <Link to='/channels' hash={add ? 'new-channel' : undefined} className='wivre-home-action' data-testid='home-channel'>
      <Network aria-hidden='true' />
      <span>{add ? t('wivre.channelsEmpty') : t('home.providers')}</span>
      {count ? <small className='wivre-channel-count'>{formatNumber(count)}</small> : null}
      <ChevronRight aria-hidden='true' />
    </Link>
  );
}

function PersonalActions() {
  const { t } = useTranslation();
  const { checkRouteAccess } = useRoutePermissions();
  const { apiKeyPermissions } = usePermissions();
  const project = useSelectedProjectId();
  return (
    <div className='wivre-home-links' data-testid='personal-actions'>
      {checkRouteAccess('/channels').hasAccess && <ChannelAction />}
      {checkRouteAccess('/models').hasAccess && (
        <Link to='/models' className='wivre-home-action'>
          <Waypoints aria-hidden='true' /><span>{t('wivre.model')}</span><ChevronRight aria-hidden='true' />
        </Link>
      )}
      {project && checkRouteAccess('/project/api-keys').hasAccess && (
        <Link to='/project/api-keys' hash={apiKeyPermissions.canCreate ? 'new-key' : undefined} className='wivre-home-action' data-testid='home-key'>
          <KeyRound aria-hidden='true' /><span>{t(apiKeyPermissions.canCreate ? 'wivre.key' : 'sidebar.items.apiKeys')}</span><ChevronRight aria-hidden='true' />
        </Link>
      )}
      {project && checkRouteAccess('/project/playground').hasAccess && (
        <Link to='/project/playground' className='wivre-home-action'>
          <FlaskConical aria-hidden='true' /><span>{t('home.try')}</span><ChevronRight aria-hidden='true' />
        </Link>
      )}
    </div>
  );
}

function TeamActions() {
  const { t } = useTranslation();
  const { checkRouteAccess } = useRoutePermissions();
  const projectId = useSelectedProjectId();
  const { data, isPending, isError } = useMyProjects();
  const setProject = useProjectStore(state => state.setSelectedProjectId);
  const current = data?.find(project => project.id === projectId);
  return (
    <section className='wivre-team-scope' data-testid='team-actions'>
      <div>
        <h2>{t('home.visibleProjects')}</h2>
        {checkRouteAccess('/projects').hasAccess && (
          <Link to='/projects'>{t('home.projects')}<ArrowUpRight aria-hidden /></Link>
        )}
      </div>
      {isPending ? <p role='status'>{t('common.loading')}</p> : isError ? <p role='alert'>{t('wivre.loadFailed')}</p> :
        data?.length ? (
          <ul aria-label={t('home.visibleProjects')}>
            {data.map(project => (
              <li key={project.id}>
                <button type='button' aria-pressed={project.id === projectId} onClick={() => setProject(project.id)}>
                  <FolderKanban aria-hidden />
                  <span>{project.name}{project.description && <small>{project.description}</small>}</span>
                  <small>{t('projects.status.' + project.status)}</small>
                  {project.id === projectId && <Check aria-hidden />}
                </button>
              </li>
            ))}
          </ul>
        ) : <p>{t('home.projectCount', { value: 0 })}</p>}
      <div className='wivre-access-links'>
        {current && checkRouteAccess('/project/users').hasAccess && (
          <Link to='/project/users'><Users aria-hidden />{t('sidebar.items.projectUsers')}</Link>
        )}
        {current && checkRouteAccess('/project/roles').hasAccess && (
          <Link to='/project/roles'><ShieldCheck aria-hidden />{t('sidebar.items.projectRoles')}</Link>
        )}
        {checkRouteAccess('/users').hasAccess && (
          <Link to='/users'>{t('home.accounts')}<ArrowUpRight aria-hidden /></Link>
        )}
      </div>
    </section>
  );
}

function Endpoint() {
  const { t } = useTranslation();
  const base = location.origin + getBasePath() + '/v1';
  const { handleCopy, isCopied } = useCopyToClipboard({ text: base });
  return (
    <div className='wivre-endpoint'>
      <span>{t('home.endpoint')}</span>
      <div>
        <code dir='ltr' title={base}>{base}</code>
        <Button size='icon' variant='ghost' aria-label={t('wivre.copy')} title={t('wivre.copy')} onClick={handleCopy}>
          {isCopied ? <Check aria-hidden='true' /> : <Copy aria-hidden='true' />}
        </Button>
      </div>
    </div>
  );
}

// Only the success ratio excludes requests that have no final status. The
// request totals and the gateway's reporting period come directly from the API.
function GatewaySummary({ stats }: { stats: DashboardStats }) {
  const { t, i18n } = useTranslation();
  const { checkRouteAccess } = useRoutePermissions();
  const projectId = useSelectedProjectId();
  const { requestVolume, completedRequests, failedRequests, totalRequests } = stats;
  const rate = terminalSuccessRate(completedRequests, failedRequests);
  const period = requestVolume.requestsLastWeek;
  const growth = period ? 100 * (requestVolume.requestsThisWeek - period) / period : null;
  return (
    <section className='wivre-summary' aria-label={t('home.gatewayActivity')}>
      <div className='wivre-volume'>
        <VolcanicFlow />
        <h2><Activity aria-hidden='true' />{t('dashboard.stats.todayRequests')}</h2>
        <strong data-testid='dashboard-today'>{formatNumber(requestVolume.requestsToday)}</strong>
        <p>
          <span>{t('dashboard.stats.thisWeek')} {formatNumber(requestVolume.requestsThisWeek)}</span>
          <span>{t('home.month', { value: formatNumber(requestVolume.requestsThisMonth) })}</span>
          {growth !== null && <span>{t('home.change', { value: (growth > 0 ? '+' : '') + formatDecimal(growth, i18n.language) })}</span>}
        </p>
      </div>
      <div className='wivre-tallies'>
        <div>
          <span>{t('dashboard.stats.terminalSuccess')}</span>
          <strong data-testid='dashboard-success'>{rate === null ? '—' : formatRate(rate, i18n.language)}</strong>
          <div className='wivre-completion-track' aria-hidden='true' data-available={rate !== null}>
            {rate !== null && <div style={{ width: rate + '%' }} />}
          </div>
        </div>
        <div>
          <span>{t('dashboard.stats.allTimeRequests')}</span>
          <strong data-testid='dashboard-total'>{formatNumber(totalRequests)}</strong>
        </div>
        <div className={failedRequests > 0 ? 'wivre-failures' : undefined}>
          <span>{t('dashboard.stats.allTimeFailed')}</span>
          <strong data-testid='dashboard-failed'>{formatNumber(failedRequests)}</strong>
        </div>
        <small className='wivre-success-basis'>
          {t('dashboard.stats.completedCount', { value: formatNumber(completedRequests) })} · {t('dashboard.stats.terminalNote')}
        </small>
      </div>
      <div className='wivre-home-period'>
        {projectId && checkRouteAccess('/project/requests').hasAccess && (
          <Link to='/project/requests' search={{ status: ['failed'] }} data-testid='home-failed-link'>
            <CircleAlert aria-hidden />{t('dashboard.stats.projectFailures')}<ArrowUpRight aria-hidden />
          </Link>
        )}
        {checkRouteAccess('/analytics').hasAccess && (
          <Link to='/analytics' data-testid='home-usage'><ChartNoAxesCombined aria-hidden='true' />{t('wivre.gatewayUsage')}<ArrowUpRight aria-hidden='true' /></Link>
        )}
      </div>
    </section>
  );
}

function PersonalWorkspace({ stats }: { stats: DashboardStats }) {
  const { t } = useTranslation();
  const fresh = stats.totalRequests === 0;
  return (
    <div className="wivre-desk" data-fresh={fresh}>
      {fresh ? (
        <section className="wivre-start">
          <div className="wivre-start-client">
            <VolcanicFlow />
            <h2>{t('wivre.connect')}</h2>
            <p className='text-sm text-muted-foreground'>{t('wivre.description')}</p>
            <ClientPresets inline />
          </div>
          <div className="wivre-start-path">
            <h2>{t('home.firstRequest')}</h2>
            <PersonalActions />
          </div>
        </section>
      ) : (
        <>
          <GatewaySummary stats={stats} />
          <RecentRequests />
          <section className="wivre-daily">
            <h2>{t('home.yourTools')}</h2><PersonalActions /><Endpoint />
          </section>
        </>
      )}
    </div>
  );
}

function TeamWorkspace({ stats }: { stats: DashboardStats }) {
  const { t } = useTranslation();
  const { data: projects } = useMyProjects();
  const { isOwner } = useRoutePermissions();
  // Default to activity on return visits. Background refreshes must not
  // switch views while someone is choosing a project.
  const [showTraffic, setTraffic] = useState(stats.totalRequests > 0);
  return (
    <div className="wivre-team-board">
      <div role="group" className="wivre-lenses" aria-label={t('home.team')}>
        <button type="button" aria-pressed={!showTraffic} onClick={() => setTraffic(false)}>
          <FolderKanban aria-hidden="true" />{t('home.teamAccess')}
          <strong data-testid="team-project-count">{projects ? formatNumber(projects.length) : '—'}</strong>
        </button>
        <button type="button" aria-pressed={showTraffic} onClick={() => setTraffic(true)}>
          <Activity aria-hidden="true" />{t('wivre.requests')}
        </button>
      </div>
      {!showTraffic && <div className="wivre-team-directory"><TeamActions /><TeamProjects /></div>}
      <div className="wivre-team-feed" data-focus={showTraffic}>
        <GatewaySummary stats={stats} />
        <RecentRequests />
        {isOwner && <div className="wivre-team-endpoint"><Endpoint /><ConnectClient /></div>}
      </div>
    </div>
  );
}

export function WorkspaceHome({ team, stats }: { team: boolean; stats: DashboardStats }) {
  const { t } = useTranslation();
  const { isOwner } = useRoutePermissions();
  const mobile = useIsMobile();
  const introduction = t(team ? 'home.teamIntro' : stats.totalRequests === 0 ? 'home.start' : 'home.personalIntro');
  return (
    <section className='wivre-home' data-active={stats.totalRequests > 0} data-testid={team ? 'team-overview' : 'personal-overview'}>
      <PageHeader
        alignActions='start'
        className='wivre-home-title'
        title={t(team ? 'home.team' : 'home.personal')}
        description={mobile && stats.totalRequests > 0 ? undefined : introduction}
        actions={
          <ManagementActions testId='home-actions'>
            {isOwner && <DeviceLANLink />}
            {team && isOwner ? (
              <Button asChild>
                <Link to='/users' hash='new-member' data-testid='home-member'>
                  <UserPlus aria-hidden='true' />{t('workspaceMode.newMember')}
                </Link>
              </Button>
            ) : (team || stats.totalRequests > 0) && <ConnectClient primary />}
          </ManagementActions>
        }
      />
      <div className='wivre-home-content'>
        {team ? <TeamWorkspace stats={stats} /> : <PersonalWorkspace stats={stats} />}
      </div>
    </section>
  );
}

// TopRequestsProjects counts usage-log records, which can differ from request volume.
export function TeamProjects() {
  const { t } = useTranslation();
  const { data, isPending, isError } = useTopProjects();
  const { isProjectOwner } = usePermissions();
  const selected = useSelectedProjectId();
  const { data: projects } = useMyProjects();
  const current = projects?.find(item => item.id === selected);
  const max = data?.[0]?.requestCount || 1;
  return (
    <section className='wivre-project-usage' data-testid='team-project-usage'>
      <h2>{t('home.projectUsage')}</h2>
      <p className='text-sm text-muted-foreground'>{t('home.records')}</p>
      {isPending ? <p aria-busy='true'>…</p> : isError ? <p role='alert'>{t('wivre.loadFailed')}</p> :
        data?.length ? (
          <ol>
            {data.slice(0, 5).map(project => (
              <li key={project.projectId}>
                <div className='flex items-center gap-3'>
                  <span className='min-w-0 flex-1 truncate' title={project.projectName}>{project.projectName}</span>
                  <strong className='tabular-nums'>{formatNumber(project.requestCount)}</strong>
                </div>
                <div className='mt-1 h-1 rounded-full bg-muted'>
                  <div className='h-full rounded-full bg-primary' style={{ width: 100 * project.requestCount / max + '%' }} />
                </div>
              </li>
            ))}
          </ol>
        ) : <div className='flex items-start gap-2 py-5 text-sm text-muted-foreground'>
          <CircleCheck className='mt-0.5 size-4 shrink-0' aria-hidden='true' />{t('home.noUsage')}
        </div>}
      {isProjectOwner && current && (
        <Link to='/project/usage-stats' data-testid='member-usage-link' className='wivre-home-action mt-4'>
          <ChartNoAxesCombined /><span>{t('wivre.memberUsage')}<small>{current.name}</small></span><ChevronRight />
        </Link>
      )}
    </section>
  );
}
