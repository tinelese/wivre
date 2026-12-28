import { useLayoutEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { flexRender, type Table } from '@tanstack/react-table';
import { useTranslation } from 'react-i18next';
import { Database, FolderKanban, LayoutList, ShieldCheck, Table2, UserRound } from 'lucide-react';
import { useIsMobile, useMediaMatch } from '@/hooks/use-mobile';
import { Button } from '@/components/ui/button';

// Render only the visible, permission-filtered cell components. In particular,
// raw API keys and other values from row.original must never enter the card.
const fields = {
  apikeys: ['key', 'type', 'activeProfile'],
  users: ['email', 'isOwner', 'roles', 'scopes'],
  projects: ['description'],
  prompts: ['description', 'order', 'role', 'actionType', 'conditions'],
  rules: ['description', 'pattern', 'action', 'scopes'],
  storage: ['description', 'type', 'primary'],
  roles: ['scopes'],
  models: ['modelID', 'developer', 'type'],
} as const;

const fieldLabels: Partial<Record<keyof typeof fields, Record<string, string>>> = {
  prompts: { order: 'prompts.columns.order', role: 'prompts.columns.role', actionType: 'prompts.columns.actionType', conditions: 'prompts.columns.conditions' },
  rules: { pattern: 'promptProtectionRules.columns.pattern', action: 'promptProtectionRules.columns.action', scopes: 'promptProtectionRules.columns.scopes' },
  storage: { type: 'dataStorages.columns.type', primary: 'dataStorages.columns.primary' },
};

interface Props<T> {
  table: Table<T>;
  kind: keyof typeof fields;
  loading?: boolean;
  children: ReactNode;
  desktopCards?: boolean;
  directoryActions?: (item: T) => ReactNode;
}

export function RecordView({ kind, desktopCards, cards, children }: {
  kind: string;
  desktopCards?: boolean;
  cards: ReactNode;
  children: ReactNode;
}) {
  const compact = useMediaMatch('(max-width: 1023px)');
  const [full, setFull] = useState(false);
  const { t } = useTranslation();
  if (!compact && !desktopCards) return children;
  return (
    <>
      <div className='wivre-view-switch' role='group' aria-label={t('home.layout')}>
        <Button variant='ghost' aria-pressed={!full} onClick={() => setFull(false)}>
          <LayoutList aria-hidden='true' />{t('wivre.cards')}
        </Button>
        <Button variant='ghost' data-testid={kind + '-table-switch'} aria-pressed={full} onClick={() => setFull(true)}>
          <Table2 aria-hidden='true' />{t('wivre.table')}
        </Button>
      </div>
      {full ? children : cards}
    </>
  );
}

export function RecordList<T>({ table, kind, loading, children, desktopCards, directoryActions }: Props<T>) {
  const { t } = useTranslation();
  const rows = table.getRowModel().rows;
  return (
    <RecordView kind={kind} desktopCards={desktopCards} cards={
        <div className='wivre-record-list' data-testid={kind + '-cards'}>
          {loading ? <p role='status'>{t('common.loading')}</p> :
            rows.length === 0 ? <p>{t('common.noData')}</p> : rows.map(row => {
              const cells = new Map(row.getVisibleCells().map(cell => [cell.column.id, cell]));
              const value = (id: string) => {
                const cell = cells.get(id);
                return cell ? flexRender(cell.column.columnDef.cell, cell.getContext()) : null;
              };
              return (
                <article key={row.id} data-selected={row.getIsSelected()}>
                  <div className='wivre-record-head'>
                    {value('select')}
                    {desktopCards && !cells.has('select') && ['users', 'projects', 'storage', 'roles'].includes(kind) && (
                      <span aria-hidden='true' className='wivre-directory-icon'>
                        {kind === 'users' ? <UserRound /> : kind === 'storage' ? <Database /> : kind === 'roles' ? <ShieldCheck /> : <FolderKanban />}
                      </span>
                    )}
                    {kind === 'models' && value('icon')}
                    <div className='min-w-0 flex-1 font-semibold'>
                      {kind === 'users' ? <div className='flex flex-wrap gap-x-1'>{value('firstName')}{value('lastName')}</div> : value('name')}
                    </div>
                    {value('actions')}
                  </div>
                  {fields[kind].map(id => {
                    if (!cells.has(id)) return null;
                    const label = fieldLabels[kind]?.[id];
                    return (
                      <div key={id} className='wivre-record-field' data-field={id}>
                        {label ? <div className='wivre-record-pair'><span>{t(label)}</span>{value(id)}</div> : value(id)}
                      </div>
                    );
                  })}
                  {kind === 'models' && (
                    <div className='wivre-route-counts'>
                      <div>{t('models.columns.associationRules')}{value('associationRules')}</div>
                      <div>{t('models.columns.associatedChannels')}{value('associatedChannels')}</div>
                    </div>
                  )}
                  {cells.has('status') && (
                    <div className='wivre-record-status'><span>{t('common.columns.status')}</span>{value('status')}</div>
                  )}
                  {directoryActions && <div className='wivre-directory-actions'>{directoryActions(row.original)}</div>}
                </article>
              );
            })}
        </div>
    }>
      {children}
    </RecordView>
  );
}

// Multi-select replaces the page actions on a phone and always stays in flow.
export function SelectionBar({ children }: { children: ReactNode }) {
  const mobile = useIsMobile();
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setSlot(mobile ? document.getElementById('wivre-selection') : null);
  }, [mobile]);
  if (slot) return createPortal(<div className='wivre-selection-bar'>{children}</div>, slot);
  return <div className='fixed bottom-6 left-1/2 z-50 max-w-[95vw] -translate-x-1/2 overflow-x-auto'>{children}</div>;
}
