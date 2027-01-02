import { ChevronLeft, ChevronRight, ChevronsLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { RequestConnection } from '../data/schema';

interface DataTablePaginationProps {
  pageInfo?: RequestConnection['pageInfo'];
  pageNumber: number;
  pageSize: number;
  dataLength: number;
  onNextPage: () => void;
  onPreviousPage: () => void;
  onFirstPage: () => void;
  onPageSizeChange: (size: number) => void;
}

export function DataTablePagination({
  pageInfo, pageNumber, pageSize, dataLength, onNextPage, onPreviousPage, onFirstPage, onPageSizeChange,
}: DataTablePaginationProps) {
  const { t } = useTranslation();
  const sizes = [10, 20, 30, 40, 50, 100];
  if (!sizes.includes(pageSize)) sizes.push(pageSize);

  return (
    <nav className='request-log-pager' aria-label={t('requests.title')}>
      <div className='request-log-page-size'>
        <span>{t('pagination.rowsPerPage')}</span>
        <Select value={String(pageSize)} onValueChange={(value) => onPageSizeChange(Number(value))}>
          <SelectTrigger aria-label={t('pagination.rowsPerPage')}><SelectValue /></SelectTrigger>
          <SelectContent side='top'>
            {sizes.map((size) => <SelectItem key={size} value={String(size)}>{size}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className='request-log-page-count' aria-live='polite'>
        <span>{t('requests.list.page', { page: pageNumber })}</span>
        {pageInfo && <span data-testid='page-result-count'>{t('pagination.shown', { rows: dataLength })}</span>}
      </div>
      <div className='request-log-page-buttons'>
        <Button
          variant='outline' size='icon' aria-label={t('pagination.firstPage')} title={t('pagination.firstPage')}
          disabled={pageNumber <= 1 && !pageInfo?.hasPreviousPage} onClick={onFirstPage}
        >
          <ChevronsLeft aria-hidden />
        </Button>
        <Button
          variant='outline' size='icon' aria-label={t('pagination.previousPage')} title={t('pagination.previousPage')}
          disabled={!pageInfo?.hasPreviousPage} onClick={onPreviousPage}
        >
          <ChevronLeft aria-hidden />
        </Button>
        <Button
          variant='outline' size='icon' aria-label={t('pagination.nextPage')} title={t('pagination.nextPage')}
          disabled={!pageInfo?.hasNextPage} onClick={onNextPage}
        >
          <ChevronRight aria-hidden />
        </Button>
      </div>
    </nav>
  );
}
