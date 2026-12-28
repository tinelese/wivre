import { useMemo } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { UsersRound, Settings2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useProjectStore } from '@/stores/projectStore';
import { usePermissions } from '@/hooks/usePermissions';
import { Main } from '@/components/layout/main';
import { PageHeader } from '@/components/layout/page-header';
import { TeamDirectory, useTeamDirectory } from '@/components/layout/team-directory';
import { Button } from '@/components/ui/button';
import { ProjectsDialogs } from './components/projects-action-dialog';
import { createColumns } from './components/projects-columns';
import { ProjectsPrimaryButtons } from './components/projects-primary-buttons';
import ProjectsProvider, { useProjectsContext } from './context/projects-context';
import { useMyProjects, useProjects } from './data/projects';

function ProjectsContent() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, hasSystemScope, projectPermissions } = usePermissions();
  const { setProfilesProject } = useProjectsContext();
  const { data: mine } = useMyProjects();
  const setProject = useProjectStore(state => state.setSelectedProjectId);
  const controls = useTeamDirectory('projects');
  const { query, status, paging } = controls;
  const columns = useMemo(() => createColumns(t), [t]);
  const { data, isLoading, isError, refetch } = useProjects({
    ...paging.paginationArgs,
    where: {
      ...(query && { or: [{ nameContainsFold: query }, { descriptionContainsFold: query }] }),
      ...(status !== 'all' && { status }),
    },
  });

  return (
    <TeamDirectory
      controls={controls}
      data={data?.edges.map(edge => edge.node) ?? []}
      columns={columns}
      loading={isLoading}
      failed={isError}
      retry={refetch}
      pageInfo={data?.pageInfo}
      total={data?.totalCount}
      actions={project => {
        const membership = user?.projects?.find(item => item.projectID === project.id);
        const scopes = membership?.effectiveScopes ?? membership?.scopes ?? [];
        const readable = hasSystemScope('read_users') || membership?.isOwner || scopes.includes('read_users');
        const canEnter = readable && project.status === 'active' && mine?.some(item => item.id === project.id);
        return (
          <>
            {canEnter && (
              <Button variant='outline' data-testid='project-members' onClick={() => {
                setProject(project.id);
                void navigate({ to: '/project/users' });
              }}>
                <UsersRound />{t('sidebar.items.projectUsers')}
              </Button>
            )}
            {projectPermissions.canWrite && (
              <Button variant='outline' onClick={() => setProfilesProject(project)}>
                <Settings2 />{t('projects.profiles.title')}
              </Button>
            )}
          </>
        );
      }}
    />
  );
}

export default function ProjectsPage() {
  const { t } = useTranslation();
  return (
    <ProjectsProvider>
      <PageHeader mobileActions title={t('projects.title')} description={t('projects.description')} actions={<ProjectsPrimaryButtons />} />
      <Main fixed><ProjectsContent /></Main>
      <ProjectsDialogs />
    </ProjectsProvider>
  );
}
