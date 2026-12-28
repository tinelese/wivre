import { type ReactNode } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input } from '@/components/ui/input';
import { StatusChoices, type StatusChoice } from './status-choices';

interface CatalogToolbarProps {
  kind: string;
  query: string;
  label: string;
  onQuery: (value: string) => void;
  status?: string;
  onStatus?: (value: string) => void;
  choices?: StatusChoice[];
  children?: ReactNode;
}

export function CatalogToolbar({ kind, query, label, onQuery, status, onStatus, choices, children }: CatalogToolbarProps) {
  const { t } = useTranslation();
  return (
    <div className='wivre-list-bar wivre-catalog-tools'>
      <div className='wivre-quick-row'>
        {status && onStatus && (
          <StatusChoices
            label={t('common.columns.status')}
            testId={kind + '-status'}
            current={status}
            onChange={onStatus}
            choices={choices ?? [
              { id: 'all', label: t('common.all') },
              { id: 'enabled', label: t('wivre.enabled'), tone: 'good' },
              { id: 'disabled', label: t('wivre.disabled'), tone: 'idle' },
            ]}
          />
        )}
        <div className='wivre-search-tools'>
          <label className='wivre-list-search'>
            <Search aria-hidden='true' />
            <Input type='search' aria-label={label} placeholder={label} value={query}
              data-testid={kind + '-search'} onChange={event => onQuery(event.target.value)} />
          </label>
          {children}
        </div>
      </div>
    </div>
  );
}
