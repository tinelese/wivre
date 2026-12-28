import { useMemo } from 'react';
import { FolderPlus, UserRoundPen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePermissions } from '@/hooks/usePermissions';
import { Main } from '@/components/layout/main';
import { PageHeader } from '@/components/layout/page-header';
import { TeamDirectory, useTeamDirectory } from '@/components/layout/team-directory';
import { Button } from '@/components/ui/button';
import { createColumns } from './components/users-columns';
import { UsersDialogs } from './components/users-dialogs';
import { UsersPrimaryButtons } from './components/users-primary-buttons';
import UsersProvider, { useUsers as useUserDialog } from './context/users-context';
import { useUsers } from './data/users';

function UsersContent() {
  const { t } = useTranslation();
  const { hasSystemScope } = usePermissions();
  const { setOpen, setCurrentRow } = useUserDialog();
  const canReadRoles = hasSystemScope('read_roles');
  const canEdit = hasSystemScope('write_users');
  const controls = useTeamDirectory('users');
  const { query, status, paging } = controls;
  const columns = useMemo(() => createColumns(t, canReadRoles), [t, canReadRoles]);
  const { data, isLoading, isError, refetch } = useUsers({
    ...paging.paginationArgs,
    where: {
      ...(query && { and: query.split(/\s+/).map(term => ({
        or: [{ firstNameContainsFold: term }, { lastNameContainsFold: term }, { emailContainsFold: term }],
      })) }),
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
      actions={user => canEdit && (
        <>
          <Button variant='outline' data-testid='join-project' onClick={() => { setCurrentRow(user); setOpen('addToProject'); }}>
            <FolderPlus />{t('users.actions.addToProject')}
          </Button>
          <Button variant='outline' onClick={() => { setCurrentRow(user); setOpen('edit'); }}>
            <UserRoundPen />{t('common.actions.edit')}
          </Button>
        </>
      )}
    />
  );
}

export default function UsersManagement() {
  const { t } = useTranslation();
  return (
    <UsersProvider>
      <PageHeader mobileActions title={t('users.title')} description={t('users.description')} actions={<UsersPrimaryButtons />} />
      <Main fixed><UsersContent /></Main>
      <UsersDialogs />
    </UsersProvider>
  );
}
