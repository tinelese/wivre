import { useMemo } from 'react';
import { UserRoundPen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSelectedProjectId } from '@/stores/projectStore';
import { usePermissions } from '@/hooks/usePermissions';
import { Main } from '@/components/layout/main';
import { PageHeader } from '@/components/layout/page-header';
import { TeamDirectory, useTeamDirectory } from '@/components/layout/team-directory';
import { Button } from '@/components/ui/button';
import { createColumns } from './components/users-columns';
import { UsersDialogs } from './components/users-dialogs';
import { UsersPrimaryButtons } from './components/users-primary-buttons';
import UsersProvider, { useUsers as useMemberDialog } from './context/users-context';
import { useUsers } from './data/users';

function Members() {
  const { t } = useTranslation();
  const { userPermissions, rolePermissions } = usePermissions();
  const { setOpen, setCurrentRow } = useMemberDialog();
  const controls = useTeamDirectory('members');
  const { status, query, paging } = controls;
  const columns = useMemo(() => createColumns(t, rolePermissions.canRead), [t, rolePermissions.canRead]);
  // The projectUsers edge is an array. Search the full project before slicing it.
  const { data, isLoading, isError, refetch } = useUsers();
  const matches = useMemo(() => {
    const terms = query.toLocaleLowerCase().split(/\s+/);
    return (data?.edges ?? []).map(edge => edge.node).filter(member => {
      if (status !== 'all' && status !== member.status) return false;
      const fields = [member.firstName, member.lastName, member.email].join(' ').toLocaleLowerCase();
      return terms.every(term => fields.includes(term));
    });
  }, [data, query, status]);
  const last = Math.max(0, Math.ceil(matches.length / paging.pageSize) - 1);
  const page = Math.min(controls.page, last);
  const offset = page * paging.pageSize;
  return (
    <TeamDirectory
      controls={{ ...controls, page }}
      columns={columns}
      data={matches.slice(offset, offset + paging.pageSize)}
      total={matches.length}
      loading={isLoading}
      failed={isError}
      retry={refetch}
      actions={member => userPermissions.canEdit && (
        <Button variant='outline' data-testid='member-permissions' onClick={() => { setCurrentRow(member); setOpen('edit'); }}>
          <UserRoundPen />{t('users.editMembership')}
        </Button>
      )}
    />
  );
}

export default function ProjectMembers() {
  const { t } = useTranslation();
  const project = useSelectedProjectId();
  return (
    <UsersProvider key={project}>
      <PageHeader mobileActions title={t('sidebar.items.projectUsers')} description={t('projectUsers.description')} actions={<UsersPrimaryButtons />} />
      <Main fixed><Members /></Main>
      <UsersDialogs />
    </UsersProvider>
  );
}
